-- Bootstrap the separate sample list for fresh databases, without changing live stored consent.
create schema if not exists keep_sample_private;
revoke all on schema keep_sample_private from public, anon, authenticated;
grant usage on schema keep_sample_private to anon, authenticated;
create table if not exists keep_sample_private.leads (
  email text not null check (length(email) between 3 and 254 and email = lower(btrim(email))
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  marketing_opt_in boolean not null,
  source text not null check (source in ('homepage_inline','site_popup')),
  consent_version text not null check (consent_version = 'keep_sample_v1'),
  created_at timestamptz not null default now(),
  primary key (email, marketing_opt_in)
);
alter table keep_sample_private.leads enable row level security;
revoke select on keep_sample_private.leads from public, anon, authenticated;
grant select (email, marketing_opt_in, source, created_at) on keep_sample_private.leads to authenticated;
create policy sample_admin_read on keep_sample_private.leads for select to authenticated
  using ((select auth.uid()) is not null and (select public.keep_is_admin()));

create or replace function public.keep_admin_sample_leads_list(p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_limit integer := least(100, greatest(1, coalesce(p_limit, 50)));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
begin
  if auth.uid() is null or not coalesce(public.keep_is_admin(), false) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  return (
    with people as (
      select l.email, min(l.created_at) as signed_up_at,
        (array_agg(l.source order by l.created_at asc, l.source asc))[1] as source,
        bool_or(l.marketing_opt_in) as marketing_opt_in_recorded
      from keep_sample_private.leads l group by l.email
    ), page as (
      select * from people order by signed_up_at desc, email asc limit v_limit offset v_offset
    )
    select jsonb_build_object(
      'total', (select count(*) from people),
      'rows', coalesce((select jsonb_agg(to_jsonb(page) order by signed_up_at desc, email asc) from page), '[]'::jsonb)
    )
  );
end
$$;
revoke all on function public.keep_admin_sample_leads_list(integer,integer) from public, anon, authenticated;
grant execute on function public.keep_admin_sample_leads_list(integer,integer) to authenticated;
