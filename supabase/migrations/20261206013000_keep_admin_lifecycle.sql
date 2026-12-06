-- Read-only projection of the existing lifecycle. No workflow, triggers or
-- notification policies are changed, and no private viewing tokens or SVGs are returned.
create function public.keep_admin_lifecycle(p_kind text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not public.keep_is_admin() then
   raise exception 'Administrator access required' using errcode='42501';
 end if;
 if p_kind is null or p_kind not in ('order','keep','customer') or p_id is null then
   raise exception 'Invalid lifecycle record';
 end if;
 with orders as (
   select p.* from public.keep_purchases p
   where (p_kind='order' and p.id=p_id)
      or (p_kind='keep' and p.keep_id=p_id)
      or (p_kind='customer' and (p.owner_id=p_id or (p.owner_id is null and exists(
        select 1 from auth.users u where u.id=p_id and u.email_confirmed_at is not null
         and lower(u.email)=lower(p.purchaser_email)))))
 ), records as (
   select p.created_at as sort_at, p.id as sort_id,
     jsonb_build_object(
       'purchase',jsonb_build_object('id',p.id,'status',p.status,'paid_at',p.paid_at,
         'approved_at',p.approved_at,'package_tier',p.package_tier),
       'fulfillment',case when f.purchase_id is not null then jsonb_build_object(
         'order_reference',f.order_reference,'engraving_approved',f.engraving_approved,
         'approved_revision',f.approved_revision,'artwork_reviewed_at',f.artwork_reviewed_at,'artwork_revision',f.artwork_revision,
         'engraved',f.engraved,'card_quality_checked',f.card_quality_checked,'nfc_written',f.nfc_written,
         'nfc_tested',f.nfc_tested,'packed',f.packed,'shipped',f.shipped,'issue_flag',f.issue_flag,
         'shipping_carrier',f.shipping_carrier,'tracking_number',f.tracking_number,
         'approved_svg_saved',exists(select 1 from public.keep_production_artwork a where a.purchase_id=p.id and a.revision=f.approved_revision and a.keep_id=p.keep_id)
       ) end,
       'keep',case when k.id is not null then jsonb_build_object('id',k.id,'recipient_name',k.recipient_name,
         'status',k.status,'published_at',k.published_at,'has_viewing_token',nullif(k.recipient_token::text,'') is not null,
         'stage',k.draft_project->>'stage','saved_at',k.updated_at) end,
       'emails',jsonb_build_object(
         'paid',(select e.state from keep_private.email_outbox e where e.reference=p.id::text and e.kind='order_paid' order by e.created_at desc,e.id desc limit 1),
         'invitation',(select e.state from keep_private.email_outbox e where e.reference=p.id::text and e.kind='purchase' order by e.created_at desc,e.id desc limit 1),
         'ready',(select e.state from keep_private.email_outbox e where e.reference=p.id::text and e.kind='order_ready' and p.approved_at is not null and e.created_at>=p.approved_at order by e.created_at desc,e.id desc limit 1),
         'shipped',(select e.state from keep_private.email_outbox e where e.reference=p.id::text and e.kind='shipped' order by e.created_at desc,e.id desc limit 1)
       )
     ) as record
   from orders p left join public.keep_fulfillment f on f.purchase_id=p.id
   left join public.keeps k on k.id=p.keep_id
   union all
   select k.updated_at,k.id,jsonb_build_object('purchase',null,'fulfillment',null,'emails',null,
     'keep',jsonb_build_object('id',k.id,'recipient_name',k.recipient_name,'status',k.status,
       'published_at',k.published_at,'has_viewing_token',nullif(k.recipient_token::text,'') is not null,
       'stage',k.draft_project->>'stage','saved_at',k.updated_at))
   from public.keeps k where ((p_kind='keep' and k.id=p_id) or (p_kind='customer' and k.owner_id=p_id))
     and not exists(select 1 from public.keep_purchases p where p.keep_id=k.id)
 )
 select coalesce(jsonb_agg(record order by sort_at desc,sort_id),'[]'::jsonb) into result from records;
 return result;
end $$;
revoke all on function public.keep_admin_lifecycle(text,uuid) from public,anon,authenticated;
grant execute on function public.keep_admin_lifecycle(text,uuid) to authenticated;
