-- Install with checkout closed; activation is a separate operator decision.
create table public.keep_production_artwork (
 purchase_id uuid not null references public.keep_purchases(id),
 revision timestamptz not null,
 keep_id uuid not null,
 artworks jsonb not null check(jsonb_typeof(artworks)='array' and jsonb_array_length(artworks) between 1 and 2),
 created_at timestamptz not null default now(),
 primary key(purchase_id,revision)
);
alter table public.keep_production_artwork enable row level security;
revoke all on public.keep_production_artwork from public,anon,authenticated,service_role;
grant select on public.keep_production_artwork to authenticated;
create policy keep_artwork_operator_read on public.keep_production_artwork for select to authenticated using(public.keep_is_admin());
grant select,insert on public.keep_production_artwork to service_role;
alter table public.keep_fulfillment add column approved_revision timestamptz;
create table keep_private.launch_controls (singleton boolean primary key default true check(singleton), require_paid_creation boolean not null default false);
insert into keep_private.launch_controls values(true,false);
create table keep_private.legacy_keeps (keep_id uuid primary key);
insert into keep_private.legacy_keeps select k.id from public.keeps k where not exists(select 1 from public.keep_purchases p where p.keep_id=k.id);
revoke all on keep_private.launch_controls,keep_private.legacy_keeps from public,anon,authenticated;
create function public.keep_creation_access() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('requirePayment',require_paid_creation,'internalTest',public.keep_is_admin()) from keep_private.launch_controls where singleton;
$$;
revoke all on function public.keep_creation_access() from public,anon;
grant execute on function public.keep_creation_access() to authenticated;

-- No mutable or orphaned artwork may pass through the old approval endpoint.
create function public.keep_production_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='keep_purchases' then
  if new.status='approved' and old.status is distinct from new.status and not exists (
    select 1 from public.keep_fulfillment f join public.keep_production_artwork a on a.purchase_id=f.purchase_id and a.revision=f.approved_revision
    where f.purchase_id=new.id and f.engraving_approved and a.keep_id=new.keep_id
  ) then raise exception 'An approved artwork snapshot is required'; end if;
 else
  if new.approved_revision is distinct from old.approved_revision and auth.uid() is not null then raise exception 'Approval is recorded by the production service'; end if;
  if new.engraving_approved and (not old.engraving_approved or new.approved_revision is distinct from old.approved_revision) and not exists (
    select 1 from public.keep_production_artwork a where a.purchase_id=new.purchase_id and a.revision=new.approved_revision
  ) then raise exception 'An approved artwork snapshot is required'; end if;
 end if;
 return new;
end $$;
create trigger keep_production_purchase_guard before update of status on public.keep_purchases for each row execute function public.keep_production_guard();
create trigger keep_production_fulfillment_guard before update on public.keep_fulfillment for each row execute function public.keep_production_guard();

create function public.keep_release_creation_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare paid public.keep_purchases%rowtype;
begin
 if tg_op='UPDATE' then
  if new.published_at is not distinct from old.published_at and new.published_project is not distinct from old.published_project and new.status is not distinct from old.status then return new; end if;
 end if;
 select * into paid from public.keep_purchases p where p.keep_id=new.id and p.owner_id=new.owner_id limit 1 for update;
 if found then
  if tg_op='UPDATE' and paid.status in ('approved','in_production','shipped') then raise exception 'Production-approved Keeps are locked; contact Keep support'; end if;
  if new.status='ready' and paid.status<>'reserved' then raise exception 'Verified payment required'; end if;
 elsif (select require_paid_creation from keep_private.launch_controls where singleton) and not public.keep_is_admin()
     and not exists(select 1 from keep_private.legacy_keeps where keep_id=new.id) and auth.uid() is not null then
  raise exception 'Purchase a Keep before creating';
 end if;
 return new;
end $$;
create trigger keep_release_creation_guard before insert or update on public.keeps for each row execute function public.keep_release_creation_guard();

create function public.keep_approve_production(p_purchase uuid,p_owner uuid,p_revision timestamptz,p_artworks jsonb,p_shipping jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare p public.keep_purchases%rowtype; k public.keeps%rowtype; f public.keep_fulfillment%rowtype;
begin
 select * into p from public.keep_purchases where id=p_purchase and owner_id=p_owner for update;
 if not found or p.paid_at is null or coalesce(p.stripe_checkout_session_id,'') not like 'cs_live_%' then raise exception 'Verified live payment required'; end if;
 select * into k from public.keeps where id=p.keep_id and owner_id=p_owner for update;
 select * into f from public.keep_fulfillment where purchase_id=p.id for update;
 if f.purchase_id is null or k.id is null then raise exception 'Order or Keep missing'; end if;
 if p.status in ('approved','in_production','shipped') and f.approved_revision=p_revision then return; end if;
 if p.status<>'reserved' or f.issue_flag or k.status<>'ready' or k.published_at is distinct from p_revision or k.published_project is null then raise exception 'Order changed; review the current Keep'; end if;
 if coalesce(k.published_project#>>'{keepOrder,tier}','')<>p.package_tier or f.package_tier<>p.package_tier or f.card_count<>p.included_card_count or f.extra_logo_cards<>p.extra_logo_cards or f.extra_engraved_cards<>p.extra_engraved_cards or exists(select 1 from public.keep_tier_upgrades a where a.purchase_id=p.id and a.state='pending') then raise exception 'Resolve the package or pending upgrade first'; end if;
 if nullif(btrim(f.shipping_name),'') is null or nullif(btrim(f.shipping_address1),'') is null or nullif(btrim(f.shipping_city),'') is null or nullif(btrim(f.shipping_region),'') is null or nullif(btrim(f.shipping_postal_code),'') is null or upper(coalesce(f.shipping_country,'')) not in ('US','USA','UNITED STATES','UNITED STATES OF AMERICA') then raise exception 'Complete shipping address required'; end if;
 if p_shipping is distinct from jsonb_build_object('name',f.shipping_name,'address1',f.shipping_address1,'address2',f.shipping_address2,'city',f.shipping_city,'region',f.shipping_region,'postalCode',f.shipping_postal_code,'country',f.shipping_country) then raise exception 'Shipping changed; review it again'; end if;
 if exists(select 1 from jsonb_array_elements(p_artworks) a where coalesce(a#>>'{artwork,svg}','') not like '<svg%' or (a->>'quantity')::integer<1) then raise exception 'Invalid production artwork'; end if;
 if (select coalesce(sum((a->>'quantity')::integer),0) from jsonb_array_elements(p_artworks) a)<>f.card_count then raise exception 'Artwork quantities do not match the paid order'; end if;
 insert into public.keep_production_artwork(purchase_id,revision,keep_id,artworks) values(p.id,p_revision,k.id,p_artworks) on conflict(purchase_id,revision) do nothing;
 if not exists(select 1 from public.keep_production_artwork a where a.purchase_id=p.id and a.revision=p_revision and a.artworks=p_artworks) then raise exception 'Artwork changed; publish again'; end if;
 update public.keep_fulfillment set engraving_approved=true,approved_revision=p_revision,updated_at=now() where purchase_id=p.id;
 update public.keep_purchases set status='approved',approved_at=now(),updated_at=now() where id=p.id;
end $$;
revoke all on function public.keep_approve_production(uuid,uuid,timestamptz,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.keep_approve_production(uuid,uuid,timestamptz,jsonb,jsonb) to service_role;

create function public.keep_return_production(p_purchase uuid) returns void language plpgsql security definer set search_path='' as $$
declare p public.keep_purchases%rowtype; f public.keep_fulfillment%rowtype;
begin
 select * into p from public.keep_purchases where id=p_purchase for update;
 select * into f from public.keep_fulfillment where purchase_id=p_purchase for update;
 if p.id is null or f.purchase_id is null or p.status<>'approved' or f.artwork_reviewed_at is not null or f.engraved or f.nfc_written or f.packed or f.shipped then raise exception 'Production has started; cannot return this Keep to editing'; end if;
 update public.keep_purchases set status='reserved',approved_at=null,updated_at=now() where id=p.id;
 update public.keep_fulfillment set engraving_approved=false,approved_revision=null,updated_at=now() where purchase_id=p.id;
end $$;
revoke all on function public.keep_return_production(uuid) from public,anon,authenticated;
grant execute on function public.keep_return_production(uuid) to service_role;

-- Transactional outbox: no new email for creative micro-milestones.
alter table keep_private.email_outbox drop constraint email_outbox_kind_check;
alter table keep_private.email_outbox add check(kind in ('support_received','support_alert','support_customer_reply','support_staff_reply','purchase','creation_started','words_ready','voice_saved','film_ready','shipped','order_paid','order_ready','order_attention','resume_24','resume_48','resume_72'));
update keep_private.email_outbox set state='skipped',recipient=null,customer_email=null,detail=null,subject=null where kind in ('creation_started','words_ready','voice_saved') and state in ('pending','retry');
create or replace function keep_private.email_creative_events() returns trigger language plpgsql security definer set search_path='' as $$
declare p public.keep_purchases%rowtype;
begin
 if new.status='ready' and new.published_at is not null and new.published_project is not null then
  select * into p from public.keep_purchases where keep_id=new.id and owner_id=new.owner_id and paid_at is not null and stripe_checkout_session_id like 'cs_live_%' and status='reserved';
  if found then
   perform keep_private.email_enqueue('keep:'||new.id||':ready','film_ready',p.purchaser_email,null,new.id::text);
  end if;
 end if;
 return new;
end $$;
create or replace function keep_private.email_order_events() returns trigger language plpgsql security definer set search_path='' as $$
declare tracking text;
begin
 if new.stripe_checkout_session_id not like 'cs_live_%' or new.stripe_checkout_session_id is null then return new; end if;
 if new.paid_at is not null and new.status in ('paid','reserved','approved','in_production','shipped') then
  if tg_op='INSERT' or old.paid_at is null then
   perform keep_private.email_enqueue('order:'||new.stripe_checkout_session_id||':paid','purchase',new.purchaser_email,null,new.id::text);
   perform keep_private.email_enqueue('order:'||new.id||':staff-paid','order_paid',null,null,new.id::text,new.package_tier);
  end if;
 end if;
 if tg_op='UPDATE' then
  if new.status='approved' and old.status is distinct from new.status then
   perform keep_private.email_enqueue('order:'||new.id||':ready:'||new.approved_at,'order_ready',null,null,new.id::text,new.package_tier);
  end if;
  if new.status in ('refunded','cancelled') and old.status is distinct from new.status then
   perform keep_private.email_enqueue('order:'||new.id||':'||new.status,'order_attention',null,null,new.id::text,new.status);
  end if;
  if new.shipped_at is not null and new.status='shipped' and old.shipped_at is null then
   select nullif(concat_ws(' · ',nullif(shipping_carrier,''),nullif(tracking_number,'')),'') into tracking from public.keep_fulfillment where purchase_id=new.id;
   perform keep_private.email_enqueue('order:'||new.id||':shipped','shipped',new.purchaser_email,null,new.id::text,tracking);
  end if;
 end if;
 return new;
end $$;
create function keep_private.queue_inactivity_reminders() returns void language plpgsql security definer set search_path='' as $$
declare r record; hours integer; kind text;
begin
 -- Cancel stale reminders after renewed activity, completion or refund.
 update keep_private.email_outbox q set state='skipped',recipient=null,customer_email=null,detail=null,subject=null
 where q.kind in ('resume_24','resume_48','resume_72') and q.state in ('pending','retry') and not exists (
  select 1 from public.keep_purchases p left join public.keeps k on k.id=p.keep_id
  where p.id::text=q.reference and p.status in ('paid','reserved') and k.published_at is null
  and greatest(p.paid_at,coalesce(k.updated_at,p.paid_at))<=q.created_at-((substring(q.kind from 8)::int)||' hours')::interval
 );
 for r in select p.id,p.purchaser_email,greatest(p.paid_at,coalesce(k.updated_at,p.paid_at)) activity
 from public.keep_purchases p left join public.keeps k on k.id=p.keep_id
 where p.stripe_checkout_session_id like 'cs_live_%' and p.status in ('paid','reserved') and p.paid_at is not null and k.published_at is null
 loop
  hours:=case when now()-r.activity>=interval '72 hours' then 72 when now()-r.activity>=interval '48 hours' then 48 when now()-r.activity>=interval '24 hours' then 24 else 0 end;
  if hours>0 and not exists(select 1 from keep_private.email_outbox q where q.reference=r.id::text and q.kind like 'resume_%' and q.created_at>now()-interval '23 hours') then
   kind:='resume_'||hours;
   perform keep_private.email_enqueue('order:'||r.id||':'||kind,kind,r.purchaser_email,null,r.id::text);
  end if;
 end loop;
end $$;
revoke all on function keep_private.queue_inactivity_reminders() from public,anon,authenticated;
select cron.schedule('keep-creation-reminders','*/15 * * * *','select keep_private.queue_inactivity_reminders()');

create function public.keep_reserve_paid_keep(p_purchase uuid,p_owner uuid,p_keep uuid,p_draft jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare p public.keep_purchases%rowtype; k public.keeps%rowtype;
begin
 select * into p from public.keep_purchases where id=p_purchase for update;
 if p.id is null or p.paid_at is null or (p.owner_id is not null and p.owner_id<>p_owner) then raise exception 'Purchase unavailable'; end if;
 if p.owner_id=p_owner and p.keep_id is not null and p.status in ('reserved','approved','in_production','shipped') then return p.keep_id; end if;
 if p.status<>'paid' or p.keep_id is not null then raise exception 'Purchase unavailable'; end if;
 select * into k from public.keeps where id=p_keep for update;
 if found then
  if k.owner_id<>p_owner or k.status<>'draft' or exists(select 1 from public.keep_purchases where keep_id=p_keep) then raise exception 'Keep unavailable'; end if;
 else
  insert into public.keeps(id,owner_id,recipient_name,status,draft_project) values(p_keep,p_owner,'','draft',p_draft);
 end if;
 update public.keep_purchases set owner_id=p_owner,keep_id=p_keep,status='reserved',updated_at=now() where id=p.id;
 return p_keep;
end $$;
revoke all on function public.keep_reserve_paid_keep(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.keep_reserve_paid_keep(uuid,uuid,uuid,jsonb) to service_role;

create function keep_private.email_order_hold() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.issue_flag and not old.issue_flag and exists(select 1 from public.keep_purchases where id=new.purchase_id and stripe_checkout_session_id like 'cs_live_%') then
  perform keep_private.email_enqueue('order:'||new.purchase_id||':hold:'||now(),'order_attention',null,null,new.purchase_id::text,'hold');
 end if;
 return new;
end $$;
create trigger keep_email_hold after update of issue_flag on public.keep_fulfillment for each row execute function keep_private.email_order_hold();
revoke all on function keep_private.email_order_hold(),public.keep_production_guard(),public.keep_release_creation_guard() from public,anon,authenticated;

create function public.keep_production_delete_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.keep_purchases where keep_id=old.id and status in ('reserved','approved','in_production','shipped')) then raise exception 'Purchased Keeps cannot be deleted while an order is active. Contact support.'; end if;
 return old;
end $$;
create trigger keep_production_delete_guard before delete on public.keeps for each row execute function public.keep_production_delete_guard();
revoke all on function public.keep_production_delete_guard() from public,anon,authenticated;
