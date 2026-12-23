-- Trash is a reversible mailbox state: never delete received mail, replies, or attachments.
-- Preserve the existing archived_at value so restoration returns to the previous folder.
alter table public.keep_inbox_messages add column trashed_at timestamptz;
-- Existing administrator-only UPDATE policy (USING + WITH CHECK) still applies.
-- Grant only the added state field; do not grant DELETE or other new write permissions.
grant update (trashed_at) on public.keep_inbox_messages to authenticated;
create index keep_inbox_active_unread_idx on public.keep_inbox_messages (received_at)
  where read_at is null and archived_at is null and trashed_at is null;
create index keep_inbox_trash_idx on public.keep_inbox_messages (received_at desc,id)
  where trashed_at is not null;

create or replace function public.keep_inbox_list(p_filter text default 'inbox', p_category text default '', p_search text default '', p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'unread', (select count(*) from public.keep_inbox_messages where archived_at is null and read_at is null and trashed_at is null),
    'rows', coalesce((select jsonb_agg(to_jsonb(m) order by m.received_at desc,m.id) from (
      select id,sender,subject,left(body,180) as preview,received_at,read_at,archived_at,trashed_at,category,jsonb_array_length(attachments) as attachment_count
      from public.keep_inbox_messages
      where ((p_filter='trash' and trashed_at is not null)
        or (trashed_at is null and ((p_filter='archived' and archived_at is not null)
          or (p_filter='inbox' and archived_at is null)
          or (p_filter='unread' and archived_at is null and read_at is null))))
      and (p_category='' or category=p_category)
      and (p_search='' or strpos(lower(sender || ' ' || subject || ' ' || body),lower(p_search))>0)
      order by received_at desc,id limit 51 offset greatest(p_offset,0)
    ) m),'[]'::jsonb)
  );
$$;
revoke all on function public.keep_inbox_list(text,text,text,integer) from public,anon;
grant execute on function public.keep_inbox_list(text,text,text,integer) to authenticated,service_role;
