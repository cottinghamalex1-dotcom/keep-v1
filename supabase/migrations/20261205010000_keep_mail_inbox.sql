-- A separate business mailbox mirror. Do not trigger customer-support automations.
create table public.keep_inbox_messages (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null unique,
  sender text not null,
  reply_address text,
  recipients text[] not null default '{}',
  subject text not null default '',
  body text not null default '',
  internet_message_id text,
  received_at timestamptz not null,
  read_at timestamptz,
  archived_at timestamptz,
  category text not null default 'General' check (category in ('General','Suppliers','Customer support','Partnerships')),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array')
);
create index keep_inbox_received_idx on public.keep_inbox_messages (received_at desc,id);
create index keep_inbox_unread_idx on public.keep_inbox_messages (received_at) where read_at is null and archived_at is null;

create table public.keep_inbox_replies (
  id uuid primary key,
  message_id uuid not null references public.keep_inbox_messages(id),
  author_id uuid not null,
  recipient text not null,
  body text not null,
  status text not null default 'sending' check (status in ('sending','sent','failed','unknown')),
  provider_id text,
  created_at timestamptz not null default now()
);
create index keep_inbox_replies_message_idx on public.keep_inbox_replies (message_id,created_at);

alter table public.keep_inbox_messages enable row level security;
alter table public.keep_inbox_replies enable row level security;
revoke all on public.keep_inbox_messages, public.keep_inbox_replies from public, anon, authenticated;
grant select on public.keep_inbox_messages, public.keep_inbox_replies to authenticated;
grant update (read_at,archived_at,category) on public.keep_inbox_messages to authenticated;
grant all on public.keep_inbox_messages, public.keep_inbox_replies to service_role;
create policy keep_inbox_admin_read on public.keep_inbox_messages for select to authenticated using ((select public.keep_is_admin()));
create policy keep_inbox_admin_update on public.keep_inbox_messages for update to authenticated using ((select public.keep_is_admin())) with check ((select public.keep_is_admin()));
create policy keep_inbox_reply_admin_read on public.keep_inbox_replies for select to authenticated using ((select public.keep_is_admin()));

insert into storage.buckets (id,name,public,file_size_limit) values ('keep-inbox-attachments','keep-inbox-attachments',false,20971520);

-- Fetch only brief summaries, server-side search, and a global unread count.
create function public.keep_inbox_list(p_filter text default 'inbox', p_category text default '', p_search text default '', p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'unread', (select count(*) from public.keep_inbox_messages where archived_at is null and read_at is null),
    'rows', coalesce((select jsonb_agg(to_jsonb(m) order by m.received_at desc,m.id) from (
      select id,sender,subject,left(body,180) as preview,received_at,read_at,archived_at,category,jsonb_array_length(attachments) as attachment_count
      from public.keep_inbox_messages
      where ((p_filter='archived' and archived_at is not null)
        or (p_filter='inbox' and archived_at is null)
        or (p_filter='unread' and archived_at is null and read_at is null))
      and (p_category='' or category=p_category)
      and (p_search='' or strpos(lower(sender || ' ' || subject || ' ' || body),lower(p_search))>0)
      order by received_at desc,id limit 51 offset greatest(p_offset,0)
    ) m),'[]'::jsonb)
  );
$$;
revoke all on function public.keep_inbox_list(text,text,text,integer) from public,anon;
grant execute on function public.keep_inbox_list(text,text,text,integer) to authenticated,service_role;
