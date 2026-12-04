-- Run only through a trusted database operator on a project with a verified admin.
-- All synthetic rows roll back within a subtransaction. No real order, postage or notification is created.
do $test$
declare
  admin_id uuid;
  k uuid;
  p uuid;
  token uuid;
  rev timestamptz;
  was_blocked boolean;
begin
  select u.id into admin_id from auth.users u join keep_private.admin_allowlist a on a.email=lower(u.email) where u.email_confirmed_at is not null limit 1;
  if admin_id is null then raise exception 'No verified administrator for test'; end if;
  begin
    insert into public.keeps(owner_id,recipient_name,status,published_at,published_project)
      values(admin_id,'Synthetic QA fixture','ready',now(),'{}'::jsonb) returning id,recipient_token,published_at into k,token,rev;
    insert into public.keep_purchases(shopify_order_id,shopify_line_item_id,unit_index,shopify_variant_id,purchaser_email,keep_id,owner_id,status,paid_at,package_tier)
      values('qa-'||gen_random_uuid(),'qa-fixture',0,'qa-fixture','qa@example.invalid',k,admin_id,'approved',now(),'signature') returning id into p;
    update public.keep_fulfillment set engraving_approved=true,shipping_name='QA Fixture',shipping_address1='10 Example Lane',shipping_city='Test',shipping_region='MI',shipping_postal_code='01234',shipping_country='US' where purchase_id=p;
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    if not public.keep_is_admin() then raise exception 'Admin context not established'; end if;
    was_blocked:=false;
    begin update public.keep_fulfillment set shipped=true where purchase_id=p; exception when raise_exception then was_blocked:=true; end;
    if not was_blocked then raise exception 'Early shipment was accepted'; end if;
    was_blocked:=false;
    begin update public.keep_fulfillment set engraving_approved=false where purchase_id=p; exception when raise_exception then was_blocked:=true; end;
    if not was_blocked then raise exception 'Admin could change creator approval'; end if;
    update public.keep_fulfillment set artwork_revision=rev,artwork_reviewed_at=now() where purchase_id=p;
    update public.keep_fulfillment set engraved=true where purchase_id=p;
    if (select status from public.keep_purchases where id=p) <> 'in_production' then raise exception 'Production status not synced'; end if;
    was_blocked:=false;
    begin update public.keep_fulfillment set nfc_written=true,card_url='https://open.mykeepcard.com/recipient?keep='||token::text where purchase_id=p; exception when raise_exception then was_blocked:=true; end;
    if not was_blocked then raise exception 'NFC could bypass engraving inspection'; end if;
    update public.keep_fulfillment set issue_flag=true where purchase_id=p;
    was_blocked:=false;
    begin update public.keep_fulfillment set card_quality_checked=true where purchase_id=p; exception when raise_exception then was_blocked:=true; end;
    if not was_blocked then raise exception 'Hold did not block progress'; end if;
    update public.keep_fulfillment set artwork_reviewed_at=null,artwork_revision=null,engraved=false,card_quality_checked=false,nfc_written=false,nfc_tested=false,packed=false where purchase_id=p;
    update public.keep_fulfillment set issue_flag=false where purchase_id=p;
    update public.keep_fulfillment set artwork_revision=rev,artwork_reviewed_at=now() where purchase_id=p;
    update public.keep_fulfillment set engraved=true where purchase_id=p;
    update public.keep_fulfillment set card_quality_checked=true where purchase_id=p;
    was_blocked:=false;
    begin update public.keep_fulfillment set nfc_written=true,card_url='https://example.invalid' where purchase_id=p; exception when raise_exception then was_blocked:=true; end;
    if not was_blocked then raise exception 'Invalid NFC link accepted'; end if;
    update public.keep_fulfillment set nfc_written=true,card_url='https://open.mykeepcard.com/recipient?keep='||token::text where purchase_id=p;
    update public.keep_fulfillment set nfc_tested=true where purchase_id=p;
    update public.keep_fulfillment set packed=true where purchase_id=p;
    was_blocked:=false;
    begin update public.keep_fulfillment set shipped=true where purchase_id=p; exception when raise_exception then was_blocked:=true; end;
    if not was_blocked then raise exception 'Missing shipping details accepted'; end if;
    update public.keep_fulfillment set parcel_weight_oz=3,parcel_length_in=6,parcel_width_in=4,parcel_height_in=1,shipping_carrier='USPS',tracking_number='QA-TRACKING' where purchase_id=p;
    update public.keep_fulfillment set shipped=true where purchase_id=p;
    if not exists(select 1 from public.keep_purchases where id=p and status='shipped' and shipped_at is not null) then raise exception 'Shipment status not synced'; end if;
    was_blocked:=false;
    begin update public.keep_fulfillment set shipped=false where purchase_id=p; exception when raise_exception then was_blocked:=true; end;
    if not was_blocked then raise exception 'Shipped order could be reopened'; end if;
    raise exception using errcode='PZ001',message='QA passed; roll back all fixture rows';
  exception when sqlstate 'PZ001' then
    raise notice 'All fulfillment guard tests passed; fixture rolled back.';
  end;
end $test$;
select 'Passed: sequential workflow, creator approval, hold/rework, NFC integrity, parcel/tracking requirements, shipment status, shipped lock; no fixture persisted' as result;
