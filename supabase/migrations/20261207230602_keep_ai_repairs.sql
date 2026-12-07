-- Private, bounded history for creator-initiated automated repairs.
-- The events describe client quality probes and attempts, not trusted payment
-- or fulfillment state. No photos, recording URLs or transcript text is stored.
create table public.keep_ai_repairs (
  id uuid primary key,
  keep_id uuid not null references public.keeps(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  category text not null check(category in ('all','captions','voice','music','memories','playback')),
  stage text not null check(stage in ('editor','card')),
  status text not null default 'running' check(status in ('running','checked','repaired','escalated','interrupted')),
  events jsonb not null default '[]'::jsonb check(jsonb_typeof(events)='array' and jsonb_array_length(events)<=100),
  ticket_id uuid references public.keep_support_tickets(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index keep_ai_repairs_keep_idx on public.keep_ai_repairs(keep_id,created_at desc);
create index keep_ai_repairs_owner_idx on public.keep_ai_repairs(owner_id,created_at desc);
create index keep_ai_repairs_recent_idx on public.keep_ai_repairs(created_at desc);
create index keep_ai_repairs_ticket_idx on public.keep_ai_repairs(ticket_id);
alter table public.keep_ai_repairs enable row level security;
revoke all on public.keep_ai_repairs from public,anon,authenticated;
grant select on public.keep_ai_repairs to authenticated;
create policy "repair history visible to owner or staff" on public.keep_ai_repairs
  for select to authenticated using (owner_id=(select auth.uid()) or (select public.keep_is_admin()));

create function keep_private.ai_repair(p_action text,p_id uuid,p_keep_id uuid default null,p_category text default null,p_stage text default null,p_value text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user uuid:=auth.uid();
  r public.keep_ai_repairs%rowtype;
  tid uuid;
  evt jsonb;
  issue_codes constant text := '(balance|caption-style|caption-sync|caption-rebuild|framing|group-voice|levels|media-unverified|missing|music-read|no-scenes|omitted|resolution|sample-photo|silent-voice|style|trim-required|unreadable|video-trim|voice-clipping|voice-clock|voice-missing|voice-quiet|voice-read|voice-uneven)';
begin
  if v_user is null or p_id is null then raise exception 'Sign in to your Keep account' using errcode='42501'; end if;

  if p_action='start' then
    if p_keep_id is null or not exists(select 1 from public.keeps k where k.id=p_keep_id and k.owner_id=v_user)
      then raise exception 'Open a saved Keep in your own account' using errcode='42501'; end if;
    if p_category is null or p_category not in ('all','captions','voice','music','memories','playback')
      or p_stage is null or p_stage not in ('editor','card') then raise exception 'Choose a valid repair category'; end if;
    perform pg_advisory_xact_lock(hashtextextended(v_user::text,91701));
    select * into r from public.keep_ai_repairs where id=p_id and owner_id=v_user;
    if found then
      if r.keep_id<>p_keep_id or r.category<>p_category then raise exception 'Repair request mismatch'; end if;
      return to_jsonb(r);
    end if;
    update public.keep_ai_repairs set status='interrupted',updated_at=now()
      where owner_id=v_user and status='running' and updated_at<now()-interval '15 minutes';
    if exists(select 1 from public.keep_ai_repairs where owner_id=v_user and keep_id=p_keep_id and status='running')
      then raise exception 'A repair is already running for this Keep. Please wait a moment.'; end if;
    if (select count(*) from public.keep_ai_repairs where owner_id=v_user and created_at>now()-interval '1 hour')>=5
      then raise exception 'Please wait before starting another repair'; end if;
    insert into public.keep_ai_repairs(id,keep_id,owner_id,category,stage,events)
      values(p_id,p_keep_id,v_user,p_category,p_stage,jsonb_build_array(jsonb_build_object('at',now(),'code','started')))
      returning * into r;
    return to_jsonb(r);
  end if;

  select * into r from public.keep_ai_repairs where id=p_id and owner_id=v_user for update;
  if not found or not exists(select 1 from public.keeps k where k.id=r.keep_id and k.owner_id=v_user)
    then raise exception 'Repair unavailable' using errcode='42501'; end if;
  if r.status<>'running' then
    if p_action='finish' and r.status=p_value then return to_jsonb(r); end if;
    raise exception 'This repair is no longer active';
  end if;
  if p_action='event' then
    if p_value is null or (p_value not in ('scan','recheck','saving','saved','error') and
        p_value !~ ('^(detected|repairing|applied|failed|unresolved):'||issue_codes||'$'))
      then raise exception 'Invalid repair event'; end if;
    if jsonb_array_length(r.events)>=98 then raise exception 'Repair event limit reached'; end if;
    evt:=jsonb_build_object('at',now(),'code',p_value);
    update public.keep_ai_repairs set events=events||jsonb_build_array(evt),updated_at=now() where id=p_id returning * into r;
    return to_jsonb(r);
  elsif p_action='finish' then
    if p_value is null or p_value not in ('checked','repaired','escalated') then raise exception 'Invalid repair result'; end if;
    if p_value='repaired' and not (r.events @> '[{"code":"saved"}]'::jsonb and r.events @> '[{"code":"recheck"}]'::jsonb)
      then raise exception 'Repair must be checked and backed up first'; end if;
    if p_value='checked' and not (r.events @> '[{"code":"scan"}]'::jsonb) then raise exception 'Repair must be checked first'; end if;
    if p_value='escalated' then
      -- Existing Support triggers handle the normal customer receipt and operator
      -- alert. Successful attempts do not create tickets or send email.
      insert into public.keep_support_tickets(owner_id,keep_id,source,subject,description)
        values(v_user,r.keep_id,'app','Keep AI repair needs attention',
          'Automated repair could not verify a complete fix. Category: '||r.category||'. Repair ID: '||r.id::text||'. The diagnostic history is available in Admin Support → AI repair activity.')
        returning id into tid;
    end if;
    update public.keep_ai_repairs set status=p_value,ticket_id=tid,
      events=events||jsonb_build_array(jsonb_build_object('at',now(),'code',p_value)),updated_at=now()
      where id=p_id returning * into r;
    return to_jsonb(r);
  end if;
  raise exception 'Invalid repair action';
end $$;
revoke all on function keep_private.ai_repair(text,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function keep_private.ai_repair(text,uuid,uuid,text,text,text) to authenticated;
create function public.keep_ai_repair(p_action text,p_id uuid,p_keep_id uuid default null,p_category text default null,p_stage text default null,p_value text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select keep_private.ai_repair(p_action,p_id,p_keep_id,p_category,p_stage,p_value)
$$;
revoke all on function public.keep_ai_repair(text,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.keep_ai_repair(text,uuid,uuid,text,text,text) to authenticated;
