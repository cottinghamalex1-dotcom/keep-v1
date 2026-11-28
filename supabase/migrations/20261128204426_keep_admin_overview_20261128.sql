-- Additive, read-only operator directory. Customer RLS and creator workflows are unchanged.
-- The definer lives outside the Data API schema and checks the verified admin allowlist.
create function keep_private.admin_overview(p_section text, p_offset integer default 0, p_search text default '')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  source_sql text;
  result jsonb;
  search_text text := '%' || left(coalesce(p_search, ''), 160) || '%';
  row_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if auth.uid() is null or not public.keep_is_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  source_sql := case p_section
    when 'customers' then $q$
      select u.id::text as id, u.email, coalesce(p.display_name, '') as name,
        (u.email_confirmed_at is not null) as verified, u.created_at as joined_at,
        u.last_sign_in_at, (select count(*) from public.keeps k where k.owner_id = u.id) as keeps
      from auth.users u left join public.keep_profiles p on p.user_id = u.id
      order by u.created_at desc, u.id
    $q$
    when 'keeps' then $q$
      select k.id::text as id, k.owner_id::text as owner_id, k.recipient_name,
        k.occasion, k.status, k.published_at, k.updated_at,
        case when k.published_at is not null and k.status = 'ready' then k.recipient_token else null end as viewing_token,
        (select count(*) from public.keep_remote_invites i where i.keep_id = k.id) as contributors
      from public.keeps k order by k.updated_at desc, k.id
    $q$
    when 'drafts' then $q$
      select d.id::text as id, d.owner_id::text as owner_id,
        d.project->>'recipientName' as recipient_name, d.project->>'stage' as stage, d.updated_at
      from public.keep_drafts d order by d.updated_at desc, d.id
    $q$
    when 'contributors' then $q$
      select i.id::text as id, i.keep_id::text as keep_id, i.contributor_name, i.recipient_name,
        i.creative_story->>'status' as story_status, i.script_review_required, i.script_approved_at,
        (select count(*) from public.keep_remote_recordings r where r.invite_id = i.id) as recordings,
        (select count(*) from public.keep_remote_media m where m.invite_id = i.id) as media,
        i.expires_at, i.updated_at
      from public.keep_remote_invites i order by i.updated_at desc, i.id
    $q$
    when 'cards' then $q$
      select c.id::text as id, c.card_code, c.keep_id::text as keep_id,
        c.recipient_label, c.status, c.creator_id::text as creator_id,
        c.recipient_id::text as recipient_id, c.updated_at
      from public.keep_cards c order by c.updated_at desc, c.id
    $q$
    when 'renders' then $q$
      select r.id::text as id, r.keep_id::text as keep_id, r.status, r.provider,
        r.expected_duration_seconds, r.created_at, r.updated_at,
        (r.error_message is not null and length(r.error_message) > 0) as has_error
      from public.keep_render_jobs r order by r.updated_at desc, r.id
    $q$
    when 'media' then $q$
      select m.id::text as id, m.keep_id::text as keep_id, m.owner_id::text as owner_id,
        m.kind, m.mime_type, m.duration_seconds, m.created_at
      from public.keep_media m order by m.created_at desc, m.id
    $q$
    when 'interviews' then $q$
      select a.keep_id::text as keep_id, a.owner_id::text as owner_id,
        count(*) as answers, sum(a.duration_seconds) as total_seconds, max(a.created_at) as updated_at
      from public.interview_answers a group by a.keep_id, a.owner_id order by max(a.created_at) desc, a.keep_id
    $q$
    when 'activity' then $q$
      select coalesce(f.keep_id, d.keep_id)::text as keep_id, f.first_experienced_at, d.delivered_at, d.email_state,
        d.email_sent_at, d.purchase_id::text as purchase_id
      from public.keep_first_experiences f full join public.keep_delivery_events d on d.keep_id = f.keep_id
      order by coalesce(f.first_experienced_at, d.delivered_at) desc, coalesce(f.keep_id,d.keep_id), d.purchase_id
    $q$
    else null
  end;
  if source_sql is null then raise exception 'Unknown directory' using errcode = '22023'; end if;
  -- The only interpolated SQL is a fixed, server-authored SELECT from the case above.
  execute 'with matches as (select to_jsonb(q) as row, row_number() over () as ordinal from (' || source_sql ||
    ') q where to_jsonb(q)::text ilike $1), page as (select row, ordinal from matches order by ordinal limit 50 offset $2)
    select jsonb_build_object(''total'', (select count(*) from matches), ''rows'', coalesce((select jsonb_agg(row order by ordinal) from page), ''[]''::jsonb))'
    into result using search_text, row_offset;
  return result;
end;
$$;
revoke all on function keep_private.admin_overview(text,integer,text) from public, anon, authenticated;
grant usage on schema keep_private to authenticated;
grant execute on function keep_private.admin_overview(text,integer,text) to authenticated;

create function public.keep_admin_overview(p_section text, p_offset integer default 0, p_search text default '')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select keep_private.admin_overview(p_section,p_offset,p_search) $$;
revoke all on function public.keep_admin_overview(text,integer,text) from public, anon, authenticated;
grant execute on function public.keep_admin_overview(text,integer,text) to authenticated;
