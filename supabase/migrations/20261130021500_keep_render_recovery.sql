-- Additive, preserves all existing films, provider IDs and editable projects.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
alter table public.keep_render_jobs
  add column if not exists provider_status text,
  add column if not exists attempt_started_at timestamptz,
  add column if not exists last_progress_at timestamptz,
  add column if not exists last_checked_at timestamptz,
  add column if not exists next_check_at timestamptz,
  add column if not exists recovery_attempts integer not null default 0,
  add column if not exists lease_id uuid,
  add column if not exists lease_until timestamptz;
update public.keep_render_jobs
set attempt_started_at=created_at, last_progress_at=updated_at,
    next_check_at=case when status='rendering' and provider_render_id is not null then now() else null end
where attempt_started_at is null;
alter table public.keep_render_jobs
  alter column attempt_started_at set default now(),
  alter column next_check_at set default now();
create index if not exists keep_render_jobs_due_idx on public.keep_render_jobs(next_check_at)
where status in ('queued','rendering') and next_check_at is not null;
-- A random dedicated scheduler credential in Vault, with only its digest
-- readable by the service-role-only RPC. Client roles cannot call the RPC or
-- access the secret table. No service-role key is stored in a cron command.
create schema if not exists keep_internal;
revoke all on schema keep_internal from public, anon, authenticated;
grant usage on schema keep_internal to service_role;
create table if not exists keep_internal.render_worker_key (
  singleton boolean primary key default true check(singleton),
  token_hash bytea not null
);
revoke all on keep_internal.render_worker_key from public, anon, authenticated;
grant select on keep_internal.render_worker_key to service_role;
do $$
declare worker_token text;
begin
  select decrypted_secret into worker_token from vault.decrypted_secrets where name='keep_render_worker_token';
  if worker_token is null then
    worker_token := encode(extensions.gen_random_bytes(32),'hex');
    perform vault.create_secret(worker_token,'keep_render_worker_token','Internal Keep render scheduler only');
  end if;
  insert into keep_internal.render_worker_key(singleton,token_hash)
  values(true,extensions.digest(worker_token,'sha256'))
  on conflict(singleton) do update set token_hash=excluded.token_hash;
end $$;
create or replace function public.keep_render_worker_authorized(p_token text)
returns boolean language sql stable security invoker set search_path='' as $$
  select coalesce((select token_hash=extensions.digest(p_token,'sha256')
    from keep_internal.render_worker_key where singleton),false)
$$;
revoke all on function public.keep_render_worker_authorized(text) from public, anon, authenticated;
grant execute on function public.keep_render_worker_authorized(text) to service_role;
