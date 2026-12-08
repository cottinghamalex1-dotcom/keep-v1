-- A shipped gift is immutable until its recipient grants an edit window.
-- No existing gift is changed and no emails are sent by this migration.
create table keep_private.recipient_edit_contacts (
 keep_id uuid primary key references public.keeps(id) on delete cascade,
 email text not null, token_hash text, expires_at timestamptz,
 verified_at timestamptz, requested_at timestamptz not null default now()
);
create table keep_private.recipient_edit_requests (
 id uuid primary key default gen_random_uuid(),
 keep_id uuid not null references public.keeps(id) on delete cascade,
 recipient_email text not null, reason text not null,
 token_hash text not null unique, created_at timestamptz not null default now(),
 decision text check (decision in ('approved','declined')),
 decided_at timestamptz, edit_until timestamptz
);
create index recipient_edit_requests_keep on keep_private.recipient_edit_requests(keep_id,created_at desc);
alter table keep_private.recipient_edit_contacts enable row level security;
alter table keep_private.recipient_edit_requests enable row level security;
revoke all on keep_private.recipient_edit_contacts,keep_private.recipient_edit_requests from public,anon,authenticated;

alter table keep_private.email_outbox drop constraint email_outbox_kind_check;
alter table keep_private.email_outbox add constraint email_outbox_kind_check check(kind in (
 'support_received','support_alert','support_customer_reply','support_staff_reply','purchase','creation_started','words_ready','voice_saved','film_ready','shipped','order_paid','order_ready','order_attention','resume_24','resume_48','resume_72','production_started',
 'recipient_edit_verify','recipient_edit_request','recipient_edit_approved','recipient_edit_declined','recipient_edit_updated'));

create function keep_private.edit_status(p_keep uuid) returns text
language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from public.keep_purchases where keep_id=p_keep and status='shipped' and paid_at is not null) then 'shipped'
 when exists(select 1 from public.keep_purchases where keep_id=p_keep and status in ('approved','in_production')) then 'production'
 else 'editable' end
$$;

create function keep_private.edit_contact(p_keep uuid) returns text
language sql stable security definer set search_path='' as $$
 select coalesce(
  (select u.email from public.keep_cards c join auth.users u on u.id=c.recipient_id
   join public.keeps k on k.id=c.keep_id where c.keep_id=p_keep and c.status in ('activated','gifted','claimed') and c.recipient_id<>k.owner_id and u.email_confirmed_at is not null
   order by c.created_at limit 1),
  (select email from keep_private.recipient_edit_contacts where keep_id=p_keep and verified_at is not null))
$$;

create function keep_private.edit_window(p_keep uuid) returns timestamptz
language sql volatile security definer set search_path='' as $$
 select max(edit_until) from keep_private.recipient_edit_requests
 where keep_id=p_keep and decision='approved' and edit_until>clock_timestamp()
$$;

create function public.keep_recipient_edit_status(p_keep uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r keep_private.recipient_edit_requests%rowtype; s text; until_at timestamptz;
begin
 if auth.uid() is null or not exists(select 1 from public.keeps where id=p_keep and owner_id=auth.uid()) then raise exception 'Keep not found' using errcode='42501'; end if;
 s:=keep_private.edit_status(p_keep);
 if s<>'shipped' then return jsonb_build_object('status',s); end if;
 until_at:=keep_private.edit_window(p_keep);
 if until_at is not null then return jsonb_build_object('status','unlocked','expiresAt',until_at); end if;
 select * into r from keep_private.recipient_edit_requests where keep_id=p_keep order by created_at desc limit 1;
 if r.id is not null and r.decision is null and r.created_at>clock_timestamp()-interval '24 hours' then
  return jsonb_build_object('status','pending','expiresAt',r.created_at+interval '24 hours');
 end if;
 return jsonb_build_object('status',case when keep_private.edit_contact(p_keep) is null then 'needs_recipient' else 'locked' end);
end $$;

create function public.keep_request_recipient_edit(p_keep uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare k public.keeps%rowtype; r keep_private.recipient_edit_requests%rowtype; address text; token text; owner_email text;
begin
 select * into k from public.keeps where id=p_keep and owner_id=auth.uid() for update;
 if auth.uid() is null or not found then raise exception 'Keep not found' using errcode='42501'; end if;
 if keep_private.edit_status(p_keep)<>'shipped' then raise exception 'Editing requests become available after shipment'; end if;
 if keep_private.edit_window(p_keep) is not null then return public.keep_recipient_edit_status(p_keep); end if;
 select * into r from keep_private.recipient_edit_requests where keep_id=p_keep order by created_at desc limit 1;
 if r.id is not null and (r.decision is null and r.created_at>clock_timestamp()-interval '24 hours') then return public.keep_recipient_edit_status(p_keep); end if;
 if r.id is not null and r.created_at>clock_timestamp()-interval '10 minutes' then raise exception 'Please wait before requesting another edit'; end if;
 address:=keep_private.edit_contact(p_keep);
 select email into owner_email from auth.users where id=k.owner_id;
 if address is null or lower(address)=lower(owner_email) then raise exception 'The recipient must first verify their own email from their Keep card'; end if;
 if p_reason is null or length(btrim(p_reason)) not between 1 and 500 then raise exception 'Describe the change in 1–500 characters'; end if;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into keep_private.recipient_edit_requests(keep_id,recipient_email,reason,token_hash)
 values(p_keep,address,btrim(p_reason),encode(extensions.digest(token,'sha256'),'hex')) returning * into r;
 perform keep_private.email_enqueue('recipient-edit:'||r.id||':request','recipient_edit_request',address,null,r.id::text,token,r.reason);
 return public.keep_recipient_edit_status(p_keep);
end $$;

-- Only the card-origin viewing grant, verified at the Edge Function, can
-- enroll an email. The creator cannot change an established recipient address.
create function public.keep_recipient_edit_enroll(p_keep uuid,p_email text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare k public.keeps%rowtype; c keep_private.recipient_edit_contacts%rowtype; token text; address text:=lower(btrim(p_email)); owner_email text;
begin
 select * into k from public.keeps where id=p_keep for update;
 if not found or keep_private.edit_status(p_keep)<>'shipped' then return jsonb_build_object('status','unavailable'); end if;
 if keep_private.edit_contact(p_keep) is not null then return jsonb_build_object('status','verified'); end if;
 if p_email is null then return jsonb_build_object('status','needs_email'); end if;
 select email into owner_email from auth.users where id=k.owner_id;
 if address is null or length(address)>254 or address !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' or address=lower(owner_email) then raise exception 'Enter the recipient’s own email address'; end if;
 select * into c from keep_private.recipient_edit_contacts where keep_id=p_keep;
 if c.keep_id is not null and c.requested_at>clock_timestamp()-interval '2 minutes' then return jsonb_build_object('status','sent'); end if;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into keep_private.recipient_edit_contacts(keep_id,email,token_hash,expires_at,requested_at)
 values(p_keep,address,encode(extensions.digest(token,'sha256'),'hex'),clock_timestamp()+interval '24 hours',clock_timestamp())
 on conflict(keep_id) do update set email=excluded.email,token_hash=excluded.token_hash,expires_at=excluded.expires_at,requested_at=excluded.requested_at
 where keep_private.recipient_edit_contacts.verified_at is null;
 perform keep_private.email_enqueue('recipient-verify:'||gen_random_uuid(),'recipient_edit_verify',address,null,p_keep::text,token);
 return jsonb_build_object('status','sent');
end $$;

-- Link GETs never approve anything. A deliberate POST of the single-use
-- secret is required. The server clock starts the exact 24-hour window.
create function public.keep_recipient_edit_decide(p_token text,p_action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare hash text; r keep_private.recipient_edit_requests%rowtype; c keep_private.recipient_edit_contacts%rowtype; k public.keeps%rowtype; owner_email text;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','invalid'); end if;
 hash:=encode(extensions.digest(p_token,'sha256'),'hex');
 if p_action='verify' then
  select * into c from keep_private.recipient_edit_contacts where token_hash=hash and verified_at is null and expires_at>clock_timestamp();
  if not found then return jsonb_build_object('status','invalid'); end if;
  select * into k from public.keeps where id=c.keep_id for update;
  select * into c from keep_private.recipient_edit_contacts where token_hash=hash and verified_at is null and expires_at>clock_timestamp() for update;
  if not found or keep_private.edit_status(k.id)<>'shipped' or keep_private.edit_contact(k.id) is not null then return jsonb_build_object('status','invalid'); end if;
  select email into owner_email from auth.users where id=k.owner_id;
  if lower(owner_email)=lower(c.email) then return jsonb_build_object('status','invalid'); end if;
  update keep_private.recipient_edit_contacts set verified_at=clock_timestamp(),token_hash=null,expires_at=null where keep_id=c.keep_id;
  return jsonb_build_object('status','verified');
 end if;
 select * into r from keep_private.recipient_edit_requests where token_hash=hash;
 if not found then return jsonb_build_object('status','invalid'); end if;
 select * into k from public.keeps where id=r.keep_id for update;
 select * into r from keep_private.recipient_edit_requests where id=r.id for update;
 if r.decision is not null or r.created_at<=clock_timestamp()-interval '24 hours' or keep_private.edit_status(r.keep_id)<>'shipped' or lower(r.recipient_email) is distinct from lower(keep_private.edit_contact(r.keep_id)) then return jsonb_build_object('status','invalid'); end if;
 if p_action='review' then return jsonb_build_object('status','review','reason',r.reason,'recipient',k.recipient_name); end if;
 if p_action not in ('approve','decline') then return jsonb_build_object('status','invalid'); end if;
 update keep_private.recipient_edit_requests set decision=case when p_action='approve' then 'approved' else 'declined' end,
 decided_at=clock_timestamp(),edit_until=case when p_action='approve' then clock_timestamp()+interval '24 hours' end where id=r.id returning * into r;
 select email into owner_email from auth.users where id=k.owner_id and email_confirmed_at is not null;
 perform keep_private.email_enqueue('recipient-edit:'||r.id||':creator','recipient_edit_'||r.decision,owner_email,null,r.id::text,r.edit_until::text);
 if r.decision='approved' then perform keep_private.email_enqueue('recipient-edit:'||r.id||':recipient','recipient_edit_approved',r.recipient_email,null,r.id::text,r.edit_until::text,'recipient'); end if;
 return jsonb_build_object('status',r.decision,'expiresAt',r.edit_until);
end $$;

revoke all on function keep_private.edit_status(uuid),keep_private.edit_contact(uuid),keep_private.edit_window(uuid) from public,anon,authenticated;
revoke all on function public.keep_recipient_edit_status(uuid),public.keep_request_recipient_edit(uuid,text),public.keep_recipient_edit_enroll(uuid,text),public.keep_recipient_edit_decide(text,text) from public,anon,authenticated;
grant execute on function public.keep_recipient_edit_status(uuid),public.keep_request_recipient_edit(uuid,text) to authenticated;
grant execute on function public.keep_recipient_edit_enroll(uuid,text),public.keep_recipient_edit_decide(text,text) to service_role;

-- Keep the existing production/payment guard. Only the validated publication
-- Edge Function may replace the shipped manifest, and only during the grant.
create or replace function public.keep_release_creation_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare paid public.keep_purchases%rowtype; locked_status text; publication_changed boolean; window_at timestamptz;
begin
 if tg_op='UPDATE' then
  select * into paid from public.keep_purchases where keep_id=old.id and owner_id=old.owner_id limit 1 for update;
  locked_status:=case when paid.status='shipped' then 'shipped' when paid.status in ('approved','in_production') then 'production' else 'editable' end;
  publication_changed:=new.published_at is distinct from old.published_at or new.published_project is distinct from old.published_project or new.status is distinct from old.status;
  if locked_status in ('production','shipped') then
   if new.owner_id is distinct from old.owner_id or new.recipient_token is distinct from old.recipient_token or new.status is distinct from old.status or new.id is distinct from old.id then raise exception 'The physical Keep connection is locked'; end if;
   if locked_status='shipped' then window_at:=keep_private.edit_window(old.id); end if;
   if (publication_changed or new.cover_photo_id is distinct from old.cover_photo_id or new.experience is distinct from old.experience or new.draft_project is distinct from old.draft_project
       or new.recipient_name is distinct from old.recipient_name or new.occasion is distinct from old.occasion or new.message_paragraphs is distinct from old.message_paragraphs
       or new.music_mood is distinct from old.music_mood or new.caption_style is distinct from old.caption_style or new.visual_style is distinct from old.visual_style) and window_at is null then
     raise exception 'This Keep is locked. Request recipient approval to edit after shipment';
   end if;
   if publication_changed then
     if auth.role() is distinct from 'service_role' or current_setting('keep.recipient_edit_publish',true) is distinct from old.id::text then raise exception 'Publish through the Keep editor'; end if;
     if new.published_project is null or new.published_at is null then raise exception 'The published Keep must remain available'; end if;
   end if;
   return new;
  end if;
  if not publication_changed then return new; end if;
 end if;
 select * into paid from public.keep_purchases p where p.keep_id=new.id and p.owner_id=new.owner_id limit 1 for update;
 if found then
  if new.status='ready' and paid.status<>'reserved' then raise exception 'Verified payment required'; end if;
 elsif (select require_paid_creation from keep_private.launch_controls where singleton) and not public.keep_is_admin()
     and not exists(select 1 from keep_private.legacy_keeps where keep_id=new.id) and auth.uid() is not null then
  raise exception 'Purchase a Keep before creating';
 end if;
 return new;
end $$;

-- Keep immutable uploaded media safe from direct Storage API overwrites.
-- Revisions always use new paths; normal draft storage and new uploads remain allowed.
create function public.keep_can_mutate_publication(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.keep_purchases p
  where p.owner_id=auth.uid() and p.keep_id::text=split_part(p_name,'/',3) and p.status in ('approved','in_production','shipped')
  and split_part(p_name,'/',2)='publications')
$$;
revoke all on function public.keep_can_mutate_publication(text) from public,anon,authenticated;
grant execute on function public.keep_can_mutate_publication(text) to authenticated;
create policy keep_protect_delivered_media_update on storage.objects as restrictive for update to authenticated
 using(bucket_id<>'keep-media' or public.keep_can_mutate_publication(name))
 with check(bucket_id<>'keep-media' or public.keep_can_mutate_publication(name));
create policy keep_protect_delivered_media_delete on storage.objects as restrictive for delete to authenticated
 using(bucket_id<>'keep-media' or public.keep_can_mutate_publication(name));

create function keep_private.email_recipient_edit_update() returns trigger
language plpgsql security definer set search_path='' as $$
declare r keep_private.recipient_edit_requests%rowtype;
begin
 if new.published_project is not distinct from old.published_project and new.cover_photo_id is not distinct from old.cover_photo_id then return new; end if;
 if keep_private.edit_status(new.id)<>'shipped' then return new; end if;
 select * into r from keep_private.recipient_edit_requests where keep_id=new.id and decision='approved' order by decided_at desc limit 1;
 if found then perform keep_private.email_enqueue('recipient-edit:'||r.id||':updated:'||gen_random_uuid(),'recipient_edit_updated',r.recipient_email,null,r.id::text); end if;
 return new;
end $$;
revoke all on function keep_private.email_recipient_edit_update() from public,anon,authenticated;
create trigger keep_recipient_edit_updated after update of published_project,cover_photo_id on public.keeps for each row execute function keep_private.email_recipient_edit_update();

-- Edge publication has already validated the manifest and signed every media
-- object. This separate service-only RPC stops legacy endpoints and direct DB
-- writes from bypassing that validation, even during an approved window.
create function public.keep_publish_recipient_edit(p_keep uuid,p_owner uuid,p_project jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare k public.keeps%rowtype;
begin
 select * into k from public.keeps where id=p_keep and owner_id=p_owner for update;
 if not found or keep_private.edit_status(p_keep)<>'shipped' or keep_private.edit_window(p_keep) is null then
   raise exception 'Recipient edit approval expired or is required';
 end if;
 perform set_config('keep.recipient_edit_publish',p_keep::text,true);
 update public.keeps set published_project=p_project,published_at=clock_timestamp(),
  recipient_name=p_project->>'recipientName',occasion=p_project->>'occasion',
  message_paragraphs=p_project->'messageParagraphs',music_mood=p_project->>'musicMood',
  caption_style=p_project->>'captionStyle',visual_style=p_project->>'visualStyle'
 where id=p_keep and owner_id=p_owner returning * into k;
 return jsonb_build_object('id',k.id,'recipient_token',k.recipient_token);
end $$;
revoke all on function public.keep_publish_recipient_edit(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.keep_publish_recipient_edit(uuid,uuid,jsonb) to service_role;
