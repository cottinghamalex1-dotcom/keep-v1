with fixture_coverage(singleton,enabled_at) as (values (true,'2026-01-01T00:00Z'::timestamptz)),
fixture_keeps(id,owner_id) as (values
 ('00000000-0000-4000-8000-000000000001'::uuid,'00000000-0000-4000-8000-000000000011'::uuid),
 ('00000000-0000-4000-8000-000000000002'::uuid,'00000000-0000-4000-8000-000000000011'::uuid)),
fixture_purchases(id,owner_id,keep_id,package_tier,paid_at,status,approved_at,stripe_checkout_session_id,stripe_payment_intent_id) as (values
 ('00000000-0000-4000-8000-000000000021'::uuid,'00000000-0000-4000-8000-000000000011'::uuid,'00000000-0000-4000-8000-000000000001'::uuid,'signature','2026-01-01T10:00Z'::timestamptz,'reserved',null::timestamptz,'cs_test_fixture1','pi_fixture1'),
 ('00000000-0000-4000-8000-000000000022'::uuid,'00000000-0000-4000-8000-000000000011'::uuid,'00000000-0000-4000-8000-000000000002'::uuid,'deluxe','2026-01-01T11:00Z'::timestamptz,'paid',null::timestamptz,'cs_test_fixture2','pi_fixture2'),
 ('00000000-0000-4000-8000-000000000023'::uuid,null,null,'signature','2026-01-01T12:00Z'::timestamptz,'paid',null::timestamptz,'cs_live_rejected','pi_fixture3')),
fixture_starts(purchase_id,keep_id,started_at) as (values
 ('00000000-0000-4000-8000-000000000021'::uuid,'00000000-0000-4000-8000-000000000001'::uuid,'2026-01-01T10:05Z'::timestamptz)),
fixture_submissions(purchase_id,keep_id,submitted_at) as (values
 ('00000000-0000-4000-8000-000000000021'::uuid,'00000000-0000-4000-8000-000000000001'::uuid,'2026-01-01T10:15Z'::timestamptz)),
fixture_access(purchase_id,section) as (values
 ('00000000-0000-4000-8000-000000000021'::uuid,null::text),('00000000-0000-4000-8000-000000000021'::uuid,'memories')),
fixture_tickets(purchase_id,keep_id,owner_id) as (values
 ('00000000-0000-4000-8000-000000000021'::uuid,'00000000-0000-4000-8000-000000000001'::uuid,'00000000-0000-4000-8000-000000000011'::uuid),
 (null,'00000000-0000-4000-8000-000000000001'::uuid,'00000000-0000-4000-8000-000000000011'::uuid),
 (null,null,'00000000-0000-4000-8000-000000000011'::uuid),
 ('00000000-0000-4000-8000-000000000021'::uuid,'00000000-0000-4000-8000-000000000002'::uuid,'00000000-0000-4000-8000-000000000011'::uuid)), coverage as (select max(enabled_at) enabled_at from fixture_coverage),
 orders as materialized (
   select p.id as purchase_id,p.owner_id as customer_id,
          case when k.id is not null and k.owner_id=p.owner_id then p.keep_id end as keep_id,
          p.package_tier,p.paid_at,p.status,
          case when k.owner_id=p.owner_id then s.started_at end as started_at,
          case when k.owner_id=p.owner_id then f.submitted_at end as submitted_at,
          case when k.owner_id=p.owner_id and p.approved_at>=p.paid_at then p.approved_at end as current_approved_at
   from fixture_purchases p
   left join fixture_keeps k on k.id=p.keep_id
   left join fixture_starts s on s.purchase_id=p.id and s.keep_id=p.keep_id
   left join fixture_submissions f on f.purchase_id=p.id and f.keep_id=p.keep_id
   where p.paid_at is not null
     and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
     and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
     and (null::uuid is null or p.owner_id=null::uuid)
     and (null::uuid is null or (p.keep_id=null::uuid and k.owner_id=p.owner_id))
     and (null::uuid is null or p.id=null::uuid)
 ),
 access_by_order as (
   select a.purchase_id,
          count(*) filter (where section is null) downloads, count(section) opens,
          count(*) filter (where section='memories') memories,
          count(*) filter (where section='ingredients') ingredients,
          count(*) filter (where section='reveal') reveal,
          count(*) filter (where section='review') review
   from fixture_access a join orders o using(purchase_id) group by a.purchase_id
 ),
 tickets_by_order as (
   select o.purchase_id,count(*) tickets
   from fixture_tickets t
   join orders o on ((t.purchase_id=o.purchase_id) or (t.purchase_id is null and t.keep_id=o.keep_id))
                  and (t.owner_id is null or t.owner_id=o.customer_id)
                  and (t.keep_id is null or t.keep_id=o.keep_id)
   group by o.purchase_id
 ),
 report as (
  select o.*,
   extract(epoch from o.started_at-o.paid_at)::bigint purchase_to_start_seconds,
   case when o.submitted_at>=o.started_at then extract(epoch from o.submitted_at-o.started_at)::bigint end start_to_submission_seconds,
   coalesce(a.downloads,0) kit_downloads,coalesce(a.opens,0) kit_section_opens,coalesce(t.tickets,0) support_tickets,
   jsonb_build_object('memories',coalesce(a.memories,0),'ingredients',coalesce(a.ingredients,0),'reveal',coalesce(a.reveal,0),'review',coalesce(a.review,0)) kit_sections
  from orders o left join access_by_order a using(purchase_id) left join tickets_by_order t using(purchase_id)
 ),
 totals as (
  select count(*) paid_orders,
   count(*) filter (where paid_at >= (select enabled_at from coverage)) instrumented_paid_orders,
   count(started_at) started_orders,count(submitted_at) submitted_orders,
   count(start_to_submission_seconds) instrumented_submitted_orders,
   (select count(*) from fixture_tickets t where t.purchase_id is null and t.keep_id is null
      and exists (select 1 from orders o where o.customer_id=t.owner_id)) customer_only_support_tickets,
   count(*) filter (where kit_downloads>0) orders_with_kit_downloads,
   coalesce(sum(kit_downloads),0) kit_downloads,coalesce(sum(kit_section_opens),0) kit_section_opens,coalesce(sum(support_tickets),0) support_tickets,
   round(avg(purchase_to_start_seconds)) avg_purchase_to_start_seconds, round(avg(start_to_submission_seconds)) avg_start_to_submission_seconds,
   count(*) filter (where kit_downloads>0 and started_at is not null) instrumented_started_with_download,
   count(*) filter (where kit_downloads=0 and started_at is not null) instrumented_started_without_download,
   count(*) filter (where kit_downloads>0 and start_to_submission_seconds is not null) instrumented_submitted_with_download,
   count(*) filter (where kit_downloads=0 and start_to_submission_seconds is not null) instrumented_submitted_without_download
  from report
 ),
 sections as (
   select coalesce(sum(memories),0) memories,coalesce(sum(ingredients),0) ingredients,coalesce(sum(reveal),0) reveal,coalesce(sum(review),0) review from access_by_order
 ),
 page as (select * from report order by paid_at desc,purchase_id desc limit 1 offset 1)
 , candidate as (select jsonb_build_object('coverage_started_at',(select enabled_at from coverage),'totals',(select to_jsonb(totals.*) from totals),
   'sections',(select to_jsonb(sections.*) from sections),'limit',1,'offset',1,
   'orders',coalesce((select jsonb_agg(to_jsonb(page.*) order by paid_at desc,purchase_id desc) from page),'[]'::jsonb))
 as result) select
  (result#>>'{totals,paid_orders}')::int=2 as test_mode_cohort,
  (result#>>'{totals,started_orders}')::int=1 as exact_start,
  (result#>>'{totals,submitted_orders}')::int=1 as earliest_submission_survives_return,
  (result#>>'{totals,avg_purchase_to_start_seconds}')::int=300 as timing_first,
  (result#>>'{totals,avg_start_to_submission_seconds}')::int=600 as timing_second,
  (result#>>'{totals,support_tickets}')::int=2 and (result#>>'{totals,customer_only_support_tickets}')::int=1 as no_repeat_or_guess_support,
  (result#>>'{totals,kit_downloads}')::int=1 as distinct_download,
  (result#>>'{sections,memories}')::int=1 as only_explicit_section_opened,
  jsonb_array_length(result->'orders')=1 and result#>>'{orders,0,purchase_id}'='00000000-0000-4000-8000-000000000021' as pagination_does_not_change_totals
from candidate;