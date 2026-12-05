-- Incoming email is service-only; never grant callers access to provider IDs,
-- raw messages or the receiving integration.
alter table public.keep_support_tickets drop constraint keep_support_tickets_source_check;
alter table public.keep_support_tickets add constraint keep_support_tickets_source_check check(source in ('app','website','email'));
alter table public.keep_support_tickets add column email_handoff_at timestamptz;
alter table keep_private.support_messages add column channel text not null default 'web' check(channel in ('web','email'));
alter table keep_private.support_messages add column email_verified boolean;
alter policy "support owner submits" on public.keep_support_tickets with check (
 owner_id=(select auth.uid()) and status='open' and priority='normal' and admin_notes='' and last_sender='customer'
 and source in ('app','website') and email_handoff_at is null
 and (purchase_id is null or exists(select 1 from public.keep_purchases p where p.id=keep_support_tickets.purchase_id and p.owner_id=(select auth.uid())))
 and (keep_id is null or exists(select 1 from public.keeps k where k.id=keep_support_tickets.keep_id and k.owner_id=(select auth.uid())))
);
create table keep_private.support_inbound_emails(
 email_id uuid primary key, message_id text, sender text not null,
 provider_thread_id uuid, ticket_id uuid references public.keep_support_tickets(id) on delete set null,
 received_at timestamptz not null default now()
);
create unique index support_inbound_message_id on keep_private.support_inbound_emails(sender,message_id) where message_id is not null;
create index support_inbound_provider_thread on keep_private.support_inbound_emails(provider_thread_id,sender);
alter table keep_private.support_inbound_emails enable row level security;
revoke all on keep_private.support_inbound_emails from public,anon,authenticated;

-- No bounce loop: an incoming email already reached the mailbox. It must not
-- generate a new acknowledgment or another alert email to the same inbox.
create or replace function keep_private.email_support_events() returns trigger language plpgsql security definer set search_path='' as $$
declare t public.keep_support_tickets%rowtype; customer text; k text;
begin
 if tg_table_name='keep_support_tickets' then
  t:=new;
  if t.source='email' then return new; end if;
 else
  if new.channel='email' then return new; end if;
  select * into t from public.keep_support_tickets where id=new.ticket_id;
 end if;
 if t.owner_id is null then customer:=nullif(t.contact_email,'');
 else select email into customer from auth.users where id=t.owner_id and email_confirmed_at is not null;
 end if;
 if tg_table_name='keep_support_tickets' then
  perform keep_private.email_enqueue('support:'||t.id||':receipt','support_received',customer,null,t.id::text);
  perform keep_private.email_enqueue('support:'||t.id||':alert','support_alert',null,customer,t.id::text,t.description,t.subject);
 else
  if new.sender='support' then k:='support_staff_reply'; else k:='support_customer_reply'; end if;
  perform keep_private.email_enqueue('support-message:'||new.id,k,customer,customer,t.id::text,new.body,t.subject);
 end if;
 return new;
end $$;

-- New messages after a verified email handoff are not exposed to a guest
-- browser that initially supplied the address but never proved ownership of it.
-- Signed-in ticket owners and staff still see their entire conversation.
create or replace function keep_private.support_thread(p_id uuid,p_guest_key uuid default null,p_body text default null,p_as_support boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.keep_support_tickets%rowtype; v_sender text; v_messages jsonb; v_guest boolean:=false;
begin
 perform pg_advisory_xact_lock(hashtext(p_id::text));
 select * into t from public.keep_support_tickets where id=p_id;
 if not found then raise exception 'Conversation unavailable' using errcode='42501'; end if;
 if p_as_support and auth.uid() is not null and public.keep_is_admin() then v_sender:='support';
 elsif not p_as_support and auth.uid() is not null and t.owner_id=auth.uid() then v_sender:='customer';
 elsif not p_as_support and t.owner_id is null and p_guest_key is not null and exists(select 1 from keep_private.support_guest_keys where ticket_id=p_id and guest_key=p_guest_key) then v_sender:='customer'; v_guest:=true;
 else raise exception 'Conversation unavailable' using errcode='42501'; end if;
 if p_body is not null then
  if v_guest and t.email_handoff_at is not null then raise exception 'This conversation is continuing by email. Please reply to your Keep support email.'; end if;
  if char_length(btrim(p_body)) not between 1 and 5000 then raise exception 'Please enter a message.'; end if;
  if (select count(*) from keep_private.support_messages where ticket_id=p_id and sender=v_sender and created_at>now()-interval '1 minute')>=12 then raise exception 'Please wait a moment before sending another message.'; end if;
  insert into keep_private.support_messages(ticket_id,sender,body) values(p_id,v_sender,btrim(p_body));
  update public.keep_support_tickets set last_message_at=now(),last_sender=v_sender,status=case when v_sender='customer' then 'open' else 'in_progress' end where id=p_id returning * into t;
 end if;
 select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at,m.id),'[]'::jsonb) into v_messages
 from keep_private.support_messages m where ticket_id=p_id and (not v_guest or t.email_handoff_at is null or m.created_at<t.email_handoff_at);
 return jsonb_build_object('ticket',to_jsonb(t),'messages',v_messages);
end $$;

create function public.keep_email_import_inbound(
 p_email_id uuid,p_message_id text,p_sender text,p_name text,p_subject text,p_body text,
 p_reference text,p_verified boolean,p_references text[],p_thread_id uuid
) returns uuid language plpgsql security definer set search_path='' as $$
declare tid uuid; matched uuid[]; v_email text:=lower(btrim(coalesce(p_sender,''))); v_mid text:=nullif(left(btrim(coalesce(p_message_id,'')),500),''); v_body text:=left(btrim(coalesce(p_body,'')),5000); v_subject text:=left(btrim(coalesce(p_subject,'')),160); existing boolean; v_stamp timestamptz;
begin
 if p_email_id is null or char_length(v_email)>254 or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' or v_body='' then raise exception 'Invalid inbound message'; end if;
 if v_email in ('support@mykeepcard.com','notifications@mykeepcard.com') then return null; end if;
 -- A provider retry or a second event referring to the same RFC message is safe.
 perform pg_advisory_xact_lock(hashtext('keep-inbound:'||v_email||':'||coalesce(v_mid,p_email_id::text)));
 select e.ticket_id into tid from keep_private.support_inbound_emails e where e.email_id=p_email_id or (v_mid is not null and e.sender=v_email and e.message_id=v_mid) limit 1;
 if found then return tid; end if;
 -- Only provider-authenticated sender identities may match an existing web or
 -- account-linked case. Never match based solely on subject or a guessed ID.
 if p_verified is true then
  if coalesce(p_reference,'') ~ '^[a-f0-9]{8}(-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})?$' then
   select array_agg(t.id) into matched from public.keep_support_tickets t left join auth.users u on u.id=t.owner_id and u.email_confirmed_at is not null
   where (t.id::text=p_reference or (length(p_reference)=8 and left(t.id::text,8)=p_reference))
     and lower(case when t.owner_id is null then t.contact_email else u.email end)=v_email;
   if cardinality(matched)=1 then tid:=matched[1]; end if;
  end if;
  if tid is null then
   select array_agg(distinct t.id) into matched from keep_private.support_inbound_emails e join public.keep_support_tickets t on t.id=e.ticket_id left join auth.users u on u.id=t.owner_id and u.email_confirmed_at is not null
   where e.sender=v_email and lower(case when t.owner_id is null then t.contact_email else u.email end)=v_email
     and (e.message_id=any(coalesce(p_references,'{}'::text[])) or (p_thread_id is not null and e.provider_thread_id=p_thread_id));
   if cardinality(matched)=1 then tid:=matched[1]; end if;
  end if;
 end if;
 -- Unverified sender or unmatched mail: a private, new email inquiry. No
 -- account/Keep association and no browser guest key, so no private content is exposed.
 if tid is null then
  if length(v_subject)<5 then v_subject:='Email: '||v_subject; end if;
  insert into public.keep_support_tickets(owner_id,subject,description,source,contact_name,contact_email,email_handoff_at)
  values(null,v_subject,case when length(v_body)<10 then v_body||' [email]' else v_body end,'email',left(coalesce(nullif(btrim(p_name),''),v_email),100),v_email,now()) returning id into tid;
 else
  perform pg_advisory_xact_lock(hashtext(tid::text));
  v_stamp:=clock_timestamp();
  update public.keep_support_tickets set email_handoff_at=coalesce(email_handoff_at,v_stamp),last_message_at=v_stamp,last_sender='customer',status='open' where id=tid;
  insert into keep_private.support_messages(ticket_id,sender,body,channel,email_verified,created_at) values(tid,'customer',v_body,'email',coalesce(p_verified,false),v_stamp);
 end if;
 insert into keep_private.support_inbound_emails(email_id,message_id,sender,provider_thread_id,ticket_id) values(p_email_id,v_mid,v_email,p_thread_id,tid);
 return tid;
end $$;
revoke all on function public.keep_email_import_inbound(uuid,text,text,text,text,text,text,boolean,text[],uuid) from public,anon,authenticated;
grant execute on function public.keep_email_import_inbound(uuid,text,text,text,text,text,text,boolean,text[],uuid) to service_role;
