-- Private per-Keep preferences. Only the Edge Function may access them.
create table if not exists public.keep_notification_preferences (
  keep_id uuid primary key references public.keeps(id) on delete cascade,
  ready_emails text[] not null default '{}' check (cardinality(ready_emails) <= 10),
  ready_state text not null default 'pending' check (ready_state in ('pending','sending','sent','failed','unknown','unconfigured')),
  first_open_enabled_at timestamptz,
  first_open_state text not null default 'pending' check (first_open_state in ('pending','sending','sent','failed','unknown','unconfigured'))
);
alter table public.keep_notification_preferences enable row level security;
revoke all on public.keep_notification_preferences from public, anon, authenticated;
grant select, insert, update, delete on public.keep_notification_preferences to service_role;
