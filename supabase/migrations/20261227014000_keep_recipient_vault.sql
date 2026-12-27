-- Additive: an account-scoped recipient collection, independent of creator
-- ownership, physical cards, and temporary viewing grants.
create table public.keep_recipient_vault (
 keep_id uuid primary key references public.keeps(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 saved_at timestamptz not null default clock_timestamp()
);
create index keep_recipient_vault_recipient_saved_idx on public.keep_recipient_vault(recipient_id,saved_at desc,keep_id);
alter table public.keep_recipient_vault enable row level security;
revoke all on table public.keep_recipient_vault from public,anon,authenticated;
revoke all on table public.keep_recipient_vault from service_role;
create schema keep_vault_private;
revoke all on schema keep_vault_private from public,anon,authenticated;
grant usage on schema keep_vault_private to service_role;

-- Called ONLY by the vault edge function, after verifying a current
-- card-origin viewing grant and the authenticated recipient's JWT.
-- Serialize on the Keep so simultaneous claims cannot transfer ownership.
create function keep_vault_private.claim(p_keep uuid,p_recipient uuid)
returns text language plpgsql security definer set search_path='' as $$
declare k public.keeps%rowtype; address text; expected text; claimed uuid;
begin
 select * into k from public.keeps where id=p_keep and status='ready' and published_at is not null for update;
 if not found or p_recipient is null or k.owner_id=p_recipient then return 'unavailable'; end if;
 select lower(email) into address from auth.users where id=p_recipient and email_confirmed_at is not null;
 if address is null then return 'verify_email'; end if;
 -- An existing verified recipient or assigned physical card takes precedence.
 -- Never change any recipient edit authorization or card assignment.
 expected:=keep_private.edit_contact(p_keep);
 if expected is not null and lower(expected)<>address then return 'unavailable'; end if;
 if exists(select 1 from public.keep_cards where keep_id=p_keep and recipient_id is not null
           and recipient_id<>k.owner_id and recipient_id<>p_recipient) then return 'unavailable'; end if;
 select recipient_id into claimed from public.keep_recipient_vault where keep_id=p_keep;
 if found then return case when claimed=p_recipient then 'saved' else 'unavailable' end; end if;
 insert into public.keep_recipient_vault(keep_id,recipient_id) values(p_keep,p_recipient);
 return 'saved';
end $$;
-- Narrow service-only wrappers; authorization is checked by the edge
-- function, which obtains the recipient ID from auth.getUser, not request JSON.
create function keep_vault_private.list_items(p_recipient uuid,p_offset integer)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(items) order by items.saved_at desc,items.keep_id),'[]'::jsonb)
 from (
  select v.keep_id,v.saved_at,k.owner_id,k.published_project,k.cover_photo_id
  from public.keep_recipient_vault v
  left join public.keeps k on k.id=v.keep_id and k.status='ready' and k.published_at is not null
  where v.recipient_id=p_recipient order by v.saved_at desc,v.keep_id
  offset greatest(p_offset,0) limit 24
 ) items
$$;
create function keep_vault_private.can_open(p_keep uuid,p_recipient uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.keep_recipient_vault v join public.keeps k on k.id=v.keep_id
 where v.recipient_id=p_recipient and v.keep_id=p_keep and k.status='ready' and k.published_at is not null)
$$;
revoke all on all functions in schema keep_vault_private from public,anon,authenticated;
grant execute on function keep_vault_private.claim(uuid,uuid),keep_vault_private.list_items(uuid,integer),keep_vault_private.can_open(uuid,uuid) to service_role;
create function public.keep_vault_claim(p_keep uuid,p_recipient uuid)
returns text language sql security invoker set search_path='' as $$
 select keep_vault_private.claim(p_keep,p_recipient)
$$;
create function public.keep_vault_list(p_recipient uuid,p_offset integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 select keep_vault_private.list_items(p_recipient,p_offset)
$$;
create function public.keep_vault_can_open(p_keep uuid,p_recipient uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select keep_vault_private.can_open(p_keep,p_recipient)
$$;
revoke all on function public.keep_vault_claim(uuid,uuid),public.keep_vault_list(uuid,integer),public.keep_vault_can_open(uuid,uuid) from public,anon,authenticated;
grant execute on function public.keep_vault_claim(uuid,uuid),public.keep_vault_list(uuid,integer),public.keep_vault_can_open(uuid,uuid) to service_role;
