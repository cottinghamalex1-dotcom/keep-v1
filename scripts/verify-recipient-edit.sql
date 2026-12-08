-- Roll back all fixture changes (including every queued message). Uses an
-- existing verified owner only as a foreign key; sends no emails or payments.
do $$
declare owner uuid; owner_address text; p uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); card uuid;
 recipient_address text:='recipient-edit-test@example.invalid'; original jsonb:='{"keepOrder":{"tier":"basic","pricingVersion":"2026-12-02"},"voiceDuration":30,"openingMessage":"Hi","recipientName":"Recipient","occasion":"Test","messageParagraphs":["Original"],"musicMood":"Warm","captionStyle":"Minimal","visualStyle":"Natural"}';
 edited jsonb; secret text; req_id uuid; response jsonb; first_expiry timestamptz;
begin
 select u.id,u.email into owner,owner_address from auth.users u join keep_private.admin_allowlist a on a.email=lower(u.email) where u.email_confirmed_at is not null limit 1;
 if owner is null then raise exception 'No verified test operator'; end if;
 begin
  insert into public.keep_purchases(id,shopify_order_id,shopify_line_item_id,unit_index,shopify_variant_id,purchaser_email,paid_at,status,stripe_checkout_session_id,package_tier,included_card_count,pricing_version)
  values(p,'edit-test:'||p,'base',0,'stripe:edit-test','recipient-edit-creator@example.invalid',now(),'paid','cs_test_edit_'||replace(p::text,'-',''),'basic',1,'2026-12-02');
  perform public.keep_reserve_paid_keep(p,owner,k,'{"stage":"editor","active":true}');
  update public.keeps set status='ready',published_at=clock_timestamp(),published_project=original where id=k returning recipient_token into card;
  update public.keep_purchases set status='shipped',shipped_at=clock_timestamp() where id=p;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner,'role','authenticated')::text,true);
  if public.keep_recipient_edit_status(k)->>'status'<>'needs_recipient' then raise exception 'Shipped gift is not locked'; end if;
  begin
   update public.keeps set published_project=original||'{"messageParagraphs":["Unauthorized"]}' where id=k;
   raise exception 'Unauthorized publish' using errcode='ZX001';
  exception when sqlstate 'ZX001' then raise; when others then null; end;
  begin
   update public.keeps set draft_project='{"stage":"editor","unauthorized":true}' where id=k;
   raise exception 'Unauthorized draft edit' using errcode='ZX001';
  exception when sqlstate 'ZX001' then raise; when others then null; end;
  begin
   perform public.keep_recipient_edit_enroll(k,owner_address);
   raise exception 'Creator email accepted' using errcode='ZX001';
  exception when sqlstate 'ZX001' then raise; when others then null; end;
  perform public.keep_recipient_edit_enroll(k,recipient_address);
  select detail into secret from keep_private.email_outbox where kind='recipient_edit_verify' and reference=k::text;
  if secret is null or public.keep_recipient_edit_decide(secret,'verify')->>'status'<>'verified' then raise exception 'Verification failed'; end if;
  if public.keep_recipient_edit_status(k)->>'status'<>'locked' then raise exception 'Email setup unlocked gift'; end if;
  if public.keep_request_recipient_edit(k,'Replace one photo')->>'status'<>'pending' then raise exception 'Request not pending'; end if;
  perform public.keep_request_recipient_edit(k,'Duplicate request');
  select id into req_id from keep_private.recipient_edit_requests where keep_id=k;
  if (select count(*) from keep_private.recipient_edit_requests where keep_id=k)<>1 then raise exception 'Duplicate pending request'; end if;
  select detail into secret from keep_private.email_outbox where kind='recipient_edit_request' and reference=req_id::text and recipient=recipient_address;
  if secret is null or public.keep_recipient_edit_decide(secret,'review')->>'status'<>'review' then raise exception 'Review missing'; end if;
  if public.keep_recipient_edit_status(k)->>'status'<>'pending' then raise exception 'Review granted approval'; end if;
  if public.keep_recipient_edit_decide(secret,'decline')->>'status'<>'declined' then raise exception 'Decline failed'; end if;
  if public.keep_recipient_edit_status(k)->>'status'<>'locked' then raise exception 'Decline unlocked gift'; end if;
  update keep_private.recipient_edit_requests set created_at=clock_timestamp()-interval '11 minutes' where id=req_id;
  perform public.keep_request_recipient_edit(k,'Correct a word');
  select id into req_id from keep_private.recipient_edit_requests where keep_id=k order by created_at desc limit 1;
  select detail into secret from keep_private.email_outbox where kind='recipient_edit_request' and reference=req_id::text;
  response:=public.keep_recipient_edit_decide(secret,'approve');
  if response->>'status'<>'approved' then raise exception 'Approval failed'; end if;
  select edit_until into first_expiry from keep_private.recipient_edit_requests where id=req_id;
  if first_expiry < clock_timestamp()+interval '23 hours 59 minutes' or first_expiry>clock_timestamp()+interval '24 hours' then raise exception 'Window is not 24 hours'; end if;
  if public.keep_recipient_edit_decide(secret,'approve')->>'status'<>'invalid' then raise exception 'Token reuse allowed'; end if;
  if public.keep_recipient_edit_status(k)->>'status'<>'unlocked' then raise exception 'Approved gift stayed locked'; end if;
  begin
   update public.keeps set published_project=original||'{"messageParagraphs":["Unauthorized"]}' where id=k;
   raise exception 'Direct manifest bypass' using errcode='ZX001';
  exception when sqlstate 'ZX001' then raise; when others then null; end;
  update public.keeps set draft_project='{"stage":"editor","active":true,"approved":true}' where id=k;
  edited:=original||'{"messageParagraphs":["New version"]}';
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  response:=public.keep_publish_recipient_edit(k,owner,edited);
  if response->>'recipient_token'<>card::text then raise exception 'Card token changed'; end if;
  if (select published_project from public.keeps where id=k) is distinct from edited then raise exception 'Updated manifest not saved'; end if;
  if (select count(*) from keep_private.email_outbox where kind='recipient_edit_updated' and reference=req_id::text and recipient=recipient_address)<>1 then raise exception 'Update email missing'; end if;
  update keep_private.recipient_edit_requests set edit_until=clock_timestamp()-interval '1 second' where id=req_id;
  begin
   perform public.keep_publish_recipient_edit(k,owner,original);
   raise exception 'Expired publication allowed' using errcode='ZX001';
  exception when sqlstate 'ZX001' then raise; when others then null; end;
  if (select published_project from public.keeps where id=k) is distinct from edited then raise exception 'Expired edit changed published gift'; end if;
  raise exception 'recipient_edit_test_passed' using errcode='ZX002';
 exception when sqlstate 'ZX002' then raise notice 'All rollback-only recipient edit checks passed';
 end;
end $$;
select 'recipient-edit checks passed; fixture rolled back' as result;
