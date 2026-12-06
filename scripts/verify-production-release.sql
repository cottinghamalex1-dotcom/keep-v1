-- Rollback-only production-schema smoke test, using NO real payment, no private
-- media, and an existing verified operator's ID only for a synthetic FK.
do $$
declare owner uuid; p uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); reserved uuid;
 rev timestamptz:=clock_timestamp(); ac jsonb:='[{"quantity":1,"design":{"variant":"basic"},"artwork":{"svg":"<svg/>"}}]';
 upgrade public.keep_tier_upgrades%rowtype; before_draft jsonb; reminder_purchase uuid:=gen_random_uuid(); reminder_keep uuid:=gen_random_uuid();
 address jsonb:='{"name":"Release test","address1":"1 Test Lane","address2":null,"city":"Test","region":"MI","postalCode":"49000","country":"US"}';
begin
 select u.id into owner from auth.users u join keep_private.admin_allowlist a on a.email=lower(u.email) where u.email_confirmed_at is not null limit 1;
 if owner is null then raise exception 'No test operator'; end if;
 begin
 insert into public.keep_purchases(id,shopify_order_id,shopify_line_item_id,unit_index,shopify_variant_id,purchaser_email,paid_at,status,stripe_checkout_session_id,stripe_payment_intent_id,package_tier,included_card_count,stripe_shipping_details,pricing_version)
 values(p,'release-test:'||p,'base',0,'stripe:release-test','release-test@example.invalid',now(),'paid','cs_live_release_test_'||replace(p::text,'-',''),'pi_release_test_'||replace(p::text,'-',''),'basic',1,'{"name":"Release test","address":{"line1":"1 Test Lane","city":"Test","state":"MI","postal_code":"49000","country":"US"}}','2026-12-02');
 if not exists(select 1 from public.keep_fulfillment where purchase_id=p and card_count=1 and shipping_region='MI') then raise exception 'Fulfillment did not create'; end if;
 if (select count(*) from keep_private.email_outbox where reference=p::text and kind in ('purchase','order_paid'))<>2 then raise exception 'Payment email count wrong'; end if;
 if not exists(select 1 from keep_private.email_outbox where reference=p::text and kind='order_paid' and recipient is not null) then raise exception 'Operator recipient missing'; end if;
 reserved:=public.keep_reserve_paid_keep(p,owner,k,'{"stage":"recipient","active":true}'::jsonb);
 if reserved<>k or public.keep_reserve_paid_keep(p,owner,gen_random_uuid(),'{}')<>k then raise exception 'Reservation not idempotent'; end if;
 update public.keeps set status='ready',published_at=rev,published_project='{"keepOrder":{"tier":"basic","pricingVersion":"2026-12-02"},"voiceDuration":30,"openingMessage":"Hi"}' where id=k;
 if not exists(select 1 from keep_private.email_outbox where reference=k::text and kind='film_ready') then raise exception 'Film ready email missing'; end if;
 begin
  update public.keep_purchases set status='approved' where id=p;
  raise exception 'Direct approval unexpectedly succeeded' using errcode='ZX001';
 exception when sqlstate 'ZX001' then raise; when others then null; end;
 perform public.keep_approve_production(p,owner,rev,ac,address);
 if not exists(select 1 from public.keep_production_artwork where purchase_id=p and revision=rev and artworks=ac) then raise exception 'SVG not saved'; end if;
 if not exists(select 1 from public.keep_fulfillment where purchase_id=p and engraving_approved and approved_revision=rev) then raise exception 'Approval not saved'; end if;
 if not exists(select 1 from keep_private.email_outbox where reference=p::text and kind='order_ready' and recipient is not null) then raise exception 'Production notification missing'; end if;
 perform public.keep_approve_production(p,owner,rev,ac,address);
 if (select count(*) from public.keep_production_artwork where purchase_id=p)<>1 then raise exception 'Duplicate SVG'; end if;
 begin
  update public.keeps set published_at=clock_timestamp() where id=k;
  raise exception 'Production revision was editable' using errcode='ZX001';
 exception when sqlstate 'ZX001' then raise; when others then null; end;
 perform public.keep_return_production(p);
 if not exists(select 1 from public.keep_purchases where id=p and status='reserved') or not exists(select 1 from public.keep_production_artwork where purchase_id=p) then raise exception 'Return failed to preserve artwork history'; end if;
 if exists(select 1 from keep_private.email_outbox where reference in (p::text,k::text) and kind in ('creation_started','words_ready','voice_saved')) then raise exception 'Unexpected micro milestone'; end if;
 -- Upgrade cancellation leaves original paid package and draft untouched.
 select draft_project into before_draft from public.keeps where id=k;
 select * into upgrade from public.keep_tier_upgrade_begin(p,owner,'signature');
 update public.keep_tier_upgrades set state='expired' where id=upgrade.id;
 if not exists(select 1 from public.keep_purchases where id=p and package_tier='basic') or (select draft_project from public.keeps where id=k) is distinct from before_draft then raise exception 'Canceled upgrade changed original work'; end if;
 select * into upgrade from public.keep_tier_upgrade_begin(p,owner,'signature');
 begin
  perform public.keep_approve_production(p,owner,rev,ac,address);
  raise exception 'Pending upgrade allowed approval' using errcode='ZX001';
 exception when sqlstate 'ZX001' then raise; when others then null; end;
 perform public.keep_tier_upgrade_settle(upgrade.id,'cs_live_release_upgrade','pi_release_upgrade',3000,0);
 if not exists(select 1 from public.keep_purchases where id=p and package_tier='signature' and voice_count=2)
 or not exists(select 1 from public.keep_fulfillment where purchase_id=p and package_tier='signature' and included_card_engraved)
 or (select draft_project from public.keeps where id=k) is distinct from before_draft then raise exception 'Upgrade did not unlock entitled package and preserve work'; end if;
 -- Reminder scheduler produces a maximum of one notification at each eligible threshold.
 insert into public.keep_purchases(id,shopify_order_id,shopify_line_item_id,unit_index,shopify_variant_id,purchaser_email,paid_at,status,stripe_checkout_session_id,package_tier,included_card_count,pricing_version)
 values(reminder_purchase,'release-reminder:'||reminder_purchase,'base',0,'stripe:release-test','release-reminder@example.invalid',now()-interval '25 hours','paid','cs_live_release_reminder_'||replace(reminder_purchase::text,'-',''),'basic',1,'2026-12-02');
 perform keep_private.queue_inactivity_reminders();
 perform keep_private.queue_inactivity_reminders();
 if (select count(*) from keep_private.email_outbox where reference=reminder_purchase::text and kind='resume_24')<>1 then raise exception '24-hour reminder was not deduplicated'; end if;
 update public.keep_purchases set paid_at=now()-interval '49 hours' where id=reminder_purchase;
 update keep_private.email_outbox set created_at=now()-interval '24 hours' where reference=reminder_purchase::text and kind='resume_24';
 perform keep_private.queue_inactivity_reminders();
 if not exists(select 1 from keep_private.email_outbox where reference=reminder_purchase::text and kind='resume_48') then raise exception '48-hour reminder missing'; end if;
 update public.keep_purchases set paid_at=now()-interval '73 hours' where id=reminder_purchase;
 update keep_private.email_outbox set created_at=now()-interval '24 hours' where reference=reminder_purchase::text and kind='resume_48';
 perform keep_private.queue_inactivity_reminders();
 if not exists(select 1 from keep_private.email_outbox where reference=reminder_purchase::text and kind='resume_72') then raise exception '72-hour reminder missing'; end if;
 perform public.keep_reserve_paid_keep(reminder_purchase,owner,reminder_keep,'{"stage":"recipient"}'::jsonb);
 perform keep_private.queue_inactivity_reminders();
 if exists(select 1 from keep_private.email_outbox where reference=reminder_purchase::text and kind like 'resume_%' and state in ('pending','retry')) then raise exception 'A reminder remained queued after customer resumed'; end if;
 -- All fixture modifications, including the outbox, rollback at this exception.
 raise exception 'keep_release_test_passed' using errcode='ZX002';
 exception when sqlstate 'ZX002' then
  raise notice 'All rollback-only production lifecycle checks passed';
 end;
end $$;
select count(*) as real_orders from public.keep_purchases;
