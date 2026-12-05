-- Native Resend Inbox coordinates for verified thread replies.
alter table public.keep_inbox_messages add column provider_inbox_id uuid;
alter table public.keep_inbox_messages add column provider_thread_id uuid;
create index keep_inbox_thread_idx on public.keep_inbox_messages (provider_inbox_id,provider_thread_id,received_at);
