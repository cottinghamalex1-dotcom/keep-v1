create or replace function public.keep_admin_nfc_links(p_ids uuid[])
returns table(id uuid, recipient_token uuid, published_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(public.keep_is_admin(),false) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if coalesce(cardinality(p_ids),0) not between 1 and 100 then
    raise exception 'Specify between 1 and 100 Keep IDs' using errcode='22023';
  end if;
  return query
    select k.id,k.recipient_token,k.published_at from public.keeps k
    where k.id=any(p_ids) and k.status='ready' and k.published_at is not null;
end;
$$;
revoke all on function public.keep_admin_nfc_links(uuid[]) from public,anon,authenticated;
grant execute on function public.keep_admin_nfc_links(uuid[]) to authenticated;
