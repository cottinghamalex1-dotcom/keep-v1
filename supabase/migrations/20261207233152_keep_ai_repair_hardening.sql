-- Compatible upgrade: owner-scoped active repair leases, idempotent audit events,
-- measured correction evidence and deduplicated escalation.
alter table public.keep_ai_repairs drop constraint keep_ai_repairs_category_check,
  add constraint keep_ai_repairs_category_check check(category in ('all','captions','voice','music','memories','playback','backup'));
alter table public.keep_ai_repairs drop constraint keep_ai_repairs_stage_check,
  add constraint keep_ai_repairs_stage_check check(stage in ('editor','card','restore'));
create or replace function keep_private.ai_repair(p_action text,p_id uuid,p_keep_id uuid default null,p_category text default null,p_stage text default null,p_value text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user uuid:=auth.uid();
  r public.keep_ai_repairs%rowtype;
  tid uuid;
  evt jsonb;
  issue_codes constant text := '(backup|balance|caption-style|caption-sync|caption-rebuild|framing|group-voice|levels|media-unverified|missing|music-read|no-scenes|omitted|resolution|sample-photo|silent-voice|style|trim-required|unreadable|video-trim|video-metadata|voice-clipping|voice-clock|voice-missing|voice-quiet|voice-read|voice-uneven)';
begin
  if v_user is null or p_id is null then raise exception 'Sign in to your Keep account' using errcode='42501'; end if;

  if p_action='start' then
    if p_keep_id is null or not exists(select 1 from public.keeps k where k.id=p_keep_id and k.owner_id=v_user)
      then raise exception 'Open a saved Keep in your own account' using errcode='42501'; end if;
    if p_category is null or p_category not in ('all','captions','voice','music','memories','playback','backup')
      or p_stage is null or p_stage not in ('editor','card','restore') then raise exception 'Choose a valid repair category'; end if;
    perform pg_advisory_xact_lock(hashtextextended(v_user::text,91701));
    select * into r from public.keep_ai_repairs where id=p_id and owner_id=v_user;
    if found then
      if r.keep_id<>p_keep_id or r.category<>p_category or r.stage<>p_stage then raise exception 'Repair request mismatch'; end if;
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
  -- A suspended or abandoned client cannot revive an expired repair.
  if r.updated_at<now()-interval '15 minutes' then
    raise exception 'This repair session expired. Start a new repair.';
  end if;
  if p_action='event' then
    if p_value='heartbeat' then
      update public.keep_ai_repairs set updated_at=now() where id=p_id returning * into r;
      return to_jsonb(r);
    end if;
    if p_value is null or (p_value not in ('scan','recheck','saving','saved','error') and
        p_value !~ ('^(detected|repairing|applied|failed|unresolved|verified):'||issue_codes||'$'))
      then raise exception 'Invalid repair event'; end if;
    -- Identical retries of an audit event are safe even if the first
    -- response was dropped. Distinct events remain in chronological order.
    if r.events @> jsonb_build_array(jsonb_build_object('code',p_value)) then return to_jsonb(r); end if;
    if jsonb_array_length(r.events)>=98 then raise exception 'Repair event limit reached'; end if;
    if p_value like 'verified:%' and not (r.events @> jsonb_build_array(jsonb_build_object('code','applied:'||split_part(p_value,':',2)))) then
      raise exception 'A correction must be applied before verification';
    end if;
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
      -- Preserve the existing open case for the same Keep and issue category.
      -- The new repair ID is linked to that case in the private admin history.
      select t.id into tid from public.keep_ai_repairs prior
        join public.keep_support_tickets t on t.id=prior.ticket_id
        where prior.owner_id=v_user and prior.keep_id=r.keep_id and prior.category=r.category
          and t.owner_id=v_user and t.keep_id=r.keep_id and t.status in ('open','in_progress')
        order by prior.created_at desc limit 1;
      if tid is null then
      insert into public.keep_support_tickets(owner_id,keep_id,source,subject,description)
        values(v_user,r.keep_id,'app','Keep AI repair needs attention',
          'Automated repair could not verify a complete fix. Category: '||r.category||'. Repair ID: '||r.id::text||'. The diagnostic history is available in Admin Support → AI repair activity.')
        returning id into tid;
      end if;
    end if;
    update public.keep_ai_repairs set status=p_value,ticket_id=tid,
      events=events||jsonb_build_array(jsonb_build_object('at',now(),'code',p_value)),updated_at=now()
      where id=p_id returning * into r;
    return to_jsonb(r);
  end if;
  raise exception 'Invalid repair action';
end $$;
