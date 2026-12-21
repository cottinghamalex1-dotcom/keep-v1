-- Run only through sandbox SQL editor; procedure rolls all synthetic rows back.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('9d812701-8aab-43dc-b9de-d22342cba581','kitmetrics-owner@example.invalid',now()),
 ('9d812701-8aab-43dc-b9de-d22342cba582','kitmetrics-admin@example.invalid',now()),
 ('9d812701-8aab-43dc-b9de-d22342cba583','kitmetrics-other@example.invalid',now());
insert into keep_private.admin_allowlist(email) values ('kitmetrics-admin@example.invalid');
insert into keep_private.creation_metrics_coverage(singleton,enabled_at) values (true,now()-interval '1 hour');
insert into public.keeps(id,owner_id,recipient_name,created_at)
 values
 ('9d812701-8aab-43dc-b9de-d22342cba591','9d812701-8aab-43dc-b9de-d22342cba581','Synthetic',now()-interval '10 minutes'),
 ('9d812701-8aab-43dc-b9de-d22342cba592','9d812701-8aab-43dc-b9de-d22342cba581','Synthetic second',now()-interval '5 minutes');
insert into public.keep_purchases(id,owner_id,keep_id,shopify_order_id,shopify_line_item_id,unit_index,shopify_variant_id,purchaser_email,status,package_tier,paid_at,stripe_checkout_session_id,stripe_payment_intent_id)
 values
 ('9d812701-8aab-43dc-b9de-d22342cba5a1','9d812701-8aab-43dc-b9de-d22342cba581','9d812701-8aab-43dc-b9de-d22342cba591','kit-metrics-synthetic1','line1',0,'fixture','kitmetrics-owner@example.invalid','reserved','signature',now()-interval '20 minutes','cs_test_kitmetrics1','pi_kitmetrics_1'),
 ('9d812701-8aab-43dc-b9de-d22342cba5a2','9d812701-8aab-43dc-b9de-d22342cba581','9d812701-8aab-43dc-b9de-d22342cba592','kit-metrics-synthetic2','line1',0,'fixture','kitmetrics-owner@example.invalid','reserved','basic',now()-interval '20 minutes','cs_test_kitmetrics2','pi_kitmetrics_2');
insert into public.keep_support_tickets(purchase_id,keep_id,owner_id,subject,description) values
 ('9d812701-8aab-43dc-b9de-d22342cba5a1','9d812701-8aab-43dc-b9de-d22342cba591','9d812701-8aab-43dc-b9de-d22342cba581','Synthetic subject','Synthetic fixture only'),
 (null,null,'9d812701-8aab-43dc-b9de-d22342cba581','Synthetic subject','Not assigned to any order');

set local role anon;
do $$ begin
  begin perform public.keep_admin_creation_kit_metrics(); raise exception 'anonymous report exposed'; exception when insufficient_privilege then null; end;
  begin perform public.keep_record_own_creation_started('9d812701-8aab-43dc-b9de-d22342cba591'); raise exception 'anonymous write exposed'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','9d812701-8aab-43dc-b9de-d22342cba583',true);
do $$ begin
 if public.keep_record_own_creation_started('9d812701-8aab-43dc-b9de-d22342cba591') then raise exception 'other owner was able to mark start'; end if;
 begin perform public.keep_admin_creation_kit_metrics(); raise exception 'non-admin report exposed'; exception when insufficient_privilege then null; end;
 begin perform public.keep_record_kit_access('9d812701-8aab-43dc-b9de-d22342cba581','9d812701-8aab-43dc-b9de-d22342cba5a1','9d812701-8aab-43dc-b9de-d22342cba5b1',null); raise exception 'client wrote access event'; exception when insufficient_privilege then null; end;
 begin perform 1 from keep_private.creation_kit_access; raise exception 'private ledger direct access'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','9d812701-8aab-43dc-b9de-d22342cba581',true);
do $$ begin
 if not public.keep_record_own_creation_started('9d812701-8aab-43dc-b9de-d22342cba591') then raise exception 'owner start denied'; end if;
 if not public.keep_record_own_creation_started('9d812701-8aab-43dc-b9de-d22342cba591') then raise exception 'owner start retry denied'; end if;
end $$;
reset role;

set local role service_role;
do $$ begin
 if not public.keep_record_kit_access('9d812701-8aab-43dc-b9de-d22342cba581','9d812701-8aab-43dc-b9de-d22342cba5a1','9d812701-8aab-43dc-b9de-d22342cba5b1',null) then raise exception 'legitimate kit request denied'; end if;
 if not public.keep_record_kit_access('9d812701-8aab-43dc-b9de-d22342cba581','9d812701-8aab-43dc-b9de-d22342cba5a1','9d812701-8aab-43dc-b9de-d22342cba5b1',null) then raise exception 'legitimate replay denied'; end if;
 if public.keep_record_kit_access('9d812701-8aab-43dc-b9de-d22342cba581','9d812701-8aab-43dc-b9de-d22342cba5a1','9d812701-8aab-43dc-b9de-d22342cba5b1','reveal') then raise exception 'changed idempotency payload accepted'; end if;
 if not public.keep_record_kit_access('9d812701-8aab-43dc-b9de-d22342cba581','9d812701-8aab-43dc-b9de-d22342cba5a1','9d812701-8aab-43dc-b9de-d22342cba5b2','reveal') then raise exception 'legitimate section denied'; end if;
 if public.keep_record_kit_access('9d812701-8aab-43dc-b9de-d22342cba581','9d812701-8aab-43dc-b9de-d22342cba5a2','9d812701-8aab-43dc-b9de-d22342cba5b3',null) then raise exception 'Basic kit access accredited'; end if;
end $$;
reset role;

-- Keep the existing artwork gate intact; create a fully linked synthetic artifact.
select set_config('request.jwt.claim.sub','',true);
insert into public.keep_production_artwork(purchase_id,revision,keep_id,artworks)
 values('9d812701-8aab-43dc-b9de-d22342cba5a1',now(),'9d812701-8aab-43dc-b9de-d22342cba591','[{"artwork":{"svg":"<svg/>"},"quantity":1}]'::jsonb);
insert into public.keep_fulfillment(purchase_id,order_reference,package_tier,card_count,engraving_approved,approved_revision)
 values('9d812701-8aab-43dc-b9de-d22342cba5a1','Kit metrics fixture','signature',1,true,now())
 on conflict(purchase_id) do update set engraving_approved=true,approved_revision=excluded.approved_revision;
-- Emulate the canonical approval update, then reopen and resubmit the exact order.
update public.keep_purchases set status='approved',approved_at=clock_timestamp()+interval '60 seconds' where id='9d812701-8aab-43dc-b9de-d22342cba5a1';
update public.keep_purchases set status='reserved',approved_at=null where id='9d812701-8aab-43dc-b9de-d22342cba5a1';
update public.keep_purchases set status='approved',approved_at=clock_timestamp()+interval '120 seconds' where id='9d812701-8aab-43dc-b9de-d22342cba5a1';
set local role authenticated;
select set_config('request.jwt.claim.sub','9d812701-8aab-43dc-b9de-d22342cba582',true);
do $$ declare c jsonb; cmp jsonb; begin
 c:=public.keep_admin_creation_kit_metrics(1,1,'9d812701-8aab-43dc-b9de-d22342cba581',null,null);
 if (c#>>'{totals,paid_orders}')::integer is distinct from 2
  or (c#>>'{totals,started_orders}')::integer is distinct from 1
  or (c#>>'{totals,submitted_orders}')::integer is distinct from 1
  or (c#>>'{totals,kit_downloads}')::integer is distinct from 1
  or (c#>>'{totals,support_tickets}')::integer is distinct from 1
  or (c#>>'{totals,customer_only_support_tickets}')::integer is distinct from 1
  or (c#>>'{sections,reveal}')::integer is distinct from 1
  or jsonb_array_length(c->'orders') is distinct from 1 then raise exception 'admin real fixture counts do not reconcile'; end if;
 cmp:=public.keep_admin_creation_kit_metrics(1,0,null,'9d812701-8aab-43dc-b9de-d22342cba591',null);
 if (cmp#>>'{orders,0,submitted_at}')::timestamptz is null or
    (cmp#>>'{orders,0,submitted_at}')::timestamptz >= (cmp#>>'{orders,0,current_approved_at}')::timestamptz or
    (cmp#>>'{orders,0,start_to_submission_seconds}')::integer not between 59 and 65 then raise exception 'first submission no longer preserved'; end if;
 if c::text like '%Synthetic%' or c::text like '%@example.invalid%' then raise exception 'unexpected personal/support content in aggregate'; end if;
end $$;
reset role;
rollback;
select 'sandbox rollback activity passed' as result,
 (select count(*) from keep_private.creation_metrics_coverage) as coverage_rows_remaining,
 (select count(*) from public.keep_purchases where id='9d812701-8aab-43dc-b9de-d22342cba5a1') as fixture_rows_remaining;