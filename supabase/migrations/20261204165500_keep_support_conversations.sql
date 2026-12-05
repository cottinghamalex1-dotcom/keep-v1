-- Preserve existing cases; implement conversation history, guest access and private staff notes.
alter table public.keep_support_tickets alter column owner_id drop not null;
alter table public.keep_support_tickets
 add column keep_id uuid references public.keeps(id) on delete set null,
 add column source text not null default 'app' check(source in ('app','website')),
 add column contact_name text not null default '' check(char_length(contact_name)<=100),
 add column contact_email text not null default '' check(char_length(contact_email)<=254),
 add column last_message_at timestamptz not null default now(),
 add column last_sender text not null default 'customer' check(last_sender in ('customer','support'));
update public.keep_support_tickets set last_message_at=created_at;
create index keep_support_keep_idx on public.keep_support_tickets(keep_id);
create index keep_support_inbox_idx on public.keep_support_tickets(last_message_at desc);
create index keep_support_guest_rate_idx on public.keep_support_tickets(contact_email,created_at) where owner_id is null;
alter policy "support owner submits" on public.keep_support_tickets with check (
 owner_id=(select auth.uid()) and status='open' and priority='normal' and admin_notes='' and last_sender='customer'
 and (purchase_id is null or exists(select 1 from public.keep_purchases p where p.id=keep_support_tickets.purchase_id and p.owner_id=(select auth.uid())))
 and (keep_id is null or exists(select 1 from public.keeps k where k.id=keep_support_tickets.keep_id and k.owner_id=(select auth.uid())))
);
create table keep_private.support_messages (
 id uuid primary key default gen_random_uuid(), ticket_id uuid not null references public.keep_support_tickets(id) on delete cascade,
 sender text not null check(sender in ('customer','support')),body text not null check(char_length(body) between 1 and 5000), created_at timestamptz not null default now());
create index support_message_thread_idx on keep_private.support_messages(ticket_id,created_at,id);
alter table keep_private.support_messages enable row level security;
revoke all on keep_private.support_messages from public,anon,authenticated;
create table keep_private.support_guest_keys(ticket_id uuid primary key references public.keep_support_tickets(id) on delete cascade,guest_key uuid not null default gen_random_uuid());
alter table keep_private.support_guest_keys enable row level security;
revoke all on keep_private.support_guest_keys from public,anon,authenticated;
create table public.keep_support_internal_notes(ticket_id uuid primary key references public.keep_support_tickets(id) on delete cascade,body text not null default '' check(char_length(body)<=5000));
alter table public.keep_support_internal_notes enable row level security;
revoke all on public.keep_support_internal_notes from public,anon,authenticated;
grant select,insert,update on public.keep_support_internal_notes to authenticated;
create policy "support operators only" on public.keep_support_internal_notes for all to authenticated using ((select public.keep_is_admin())) with check ((select public.keep_is_admin()));
create function keep_private.support_guest_start(p_name text,p_email text,p_subject text,p_body text,p_source text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_key uuid; v_email text:=lower(btrim(coalesce(p_email,'')));
begin
 if char_length(btrim(coalesce(p_name,''))) not between 1 and 100 or char_length(v_email)>254
 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 or char_length(btrim(coalesce(p_subject,''))) not between 5 and 160
 or char_length(btrim(coalesce(p_body,''))) not between 10 and 5000
 or p_source is null or p_source not in ('website','app') then raise exception 'Please check your contact details and message.'; end if;
 perform pg_advisory_xact_lock(18478211);
 if (select count(*) from public.keep_support_tickets where owner_id is null and created_at>now()-interval '1 hour')>=60
 or (select count(*) from public.keep_support_tickets where owner_id is null and contact_email=v_email and created_at>now()-interval '1 hour')>=4
 then raise exception 'Too many requests. Please try again later.'; end if;
 insert into public.keep_support_tickets(owner_id,subject,description,source,contact_name,contact_email)
 values(null,btrim(p_subject),btrim(p_body),p_source,btrim(p_name),v_email) returning id into v_id;
 insert into keep_private.support_guest_keys(ticket_id) values(v_id) returning guest_key into v_key;
 return jsonb_build_object('id',v_id,'guest_key',v_key);
end $$;
create function keep_private.support_thread(p_id uuid,p_guest_key uuid default null,p_body text default null,p_as_support boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.keep_support_tickets%rowtype; v_sender text; v_messages jsonb;
begin
 select * into t from public.keep_support_tickets where id=p_id;
 if not found then raise exception 'Conversation unavailable' using errcode='42501'; end if;
 if p_as_support and auth.uid() is not null and public.keep_is_admin() then v_sender:='support';
 elsif not p_as_support and auth.uid() is not null and t.owner_id=auth.uid() then v_sender:='customer';
 elsif not p_as_support and t.owner_id is null and p_guest_key is not null and exists(select 1 from keep_private.support_guest_keys where ticket_id=p_id and guest_key=p_guest_key) then v_sender:='customer';
 else raise exception 'Conversation unavailable' using errcode='42501'; end if;
 if p_body is not null then
  if char_length(btrim(p_body)) not between 1 and 5000 then raise exception 'Please enter a message.'; end if;
  perform pg_advisory_xact_lock(hashtext(p_id::text));
  if (select count(*) from keep_private.support_messages where ticket_id=p_id and sender=v_sender and created_at>now()-interval '1 minute')>=12 then raise exception 'Please wait a moment before sending another message.'; end if;
  insert into keep_private.support_messages(ticket_id,sender,body) values(p_id,v_sender,btrim(p_body));
  update public.keep_support_tickets set last_message_at=now(),last_sender=v_sender,status=case when v_sender='customer' then 'open' else 'in_progress' end where id=p_id returning * into t;
 end if;
 select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at,m.id),'[]'::jsonb) into v_messages from keep_private.support_messages m where ticket_id=p_id;
 return jsonb_build_object('ticket',to_jsonb(t),'messages',v_messages);
end $$;
revoke all on function keep_private.support_guest_start(text,text,text,text,text) from public,anon,authenticated;
revoke all on function keep_private.support_thread(uuid,uuid,text,boolean) from public,anon,authenticated;
grant usage on schema keep_private to anon,authenticated;
grant execute on function keep_private.support_guest_start(text,text,text,text,text) to anon,authenticated;
grant execute on function keep_private.support_thread(uuid,uuid,text,boolean) to anon,authenticated;
create function public.keep_support_guest_start(p_name text,p_email text,p_subject text,p_body text,p_source text)
returns jsonb language sql security invoker set search_path='' as $$ select keep_private.support_guest_start(p_name,p_email,p_subject,p_body,p_source) $$;
create function public.keep_support_thread(p_id uuid,p_guest_key uuid default null,p_body text default null,p_as_support boolean default false)
returns jsonb language sql security invoker set search_path='' as $$ select keep_private.support_thread(p_id,p_guest_key,p_body,p_as_support) $$;
revoke all on function public.keep_support_guest_start(text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.keep_support_thread(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.keep_support_guest_start(text,text,text,text,text) to anon,authenticated;
grant execute on function public.keep_support_thread(uuid,uuid,text,boolean) to anon,authenticated;
