-- Replacement takes are staged separately from existing contributions.
-- Only the complete request is visible to the Keep owner; no original rows
-- or storage files are overwritten, and a new request invalidates the old token.
create table if not exists public.keep_voice_redo (
  id uuid primary key default gen_random_uuid(),
  keep_id uuid not null references public.keeps(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  contributor_id text not null,
  contributor_name text not null,
  recipient_name text not null,
  token_hash text not null unique,
  parts jsonb not null check (jsonb_typeof(parts) = 'array'),
  pending jsonb not null default '{}'::jsonb,
  recordings jsonb not null default '{}'::jsonb,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  completed_at timestamptz,
  unique(keep_id, contributor_id)
);
alter table public.keep_voice_redo enable row level security;
revoke all on public.keep_voice_redo from public, anon, authenticated;
grant all on public.keep_voice_redo to service_role;
create index if not exists keep_voice_redo_owner_idx on public.keep_voice_redo(owner_id, keep_id);
