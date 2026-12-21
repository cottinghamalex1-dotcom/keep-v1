
-- Candidate only: run after reviewing against isolated Keep Launch Testing.
create table keep_private.creation_metrics_coverage (
 singleton boolean primary key default true check(singleton),
 enabled_at timestamptz not null
);
create table keep_private.creation_first_starts (
 purchase_id uuid primary key references public.keep_purchases(id) on delete cascade,
 keep_id uuid not null references public.keeps(id) on delete cascade,
 started_at timestamptz not null default clock_timestamp()
);
create table keep_private.creation_first_submissions (
 purchase_id uuid primary key references public.keep_purchases(id) on delete cascade,
 keep_id uuid not null references public.keeps(id) on delete cascade,
 submitted_at timestamptz not null
);
create table keep_private.creation_kit_access (
 event_id uuid primary key,
 purchase_id uuid not null references public.keep_purchases(id) on delete cascade,
 section text check(section in ('memories','ingredients','reveal','review')),
 occurred_at timestamptz not null default clock_timestamp()
);
create index creation_kit_access_purchase on keep_private.creation_kit_access(purchase_id);
alter table keep_private.creation_metrics_coverage enable row level security;
alter table keep_private.creation_first_starts enable row level security;
alter table keep_private.creation_first_submissions enable row level security;
alter table keep_private.creation_kit_access enable row level security;
revoke all on keep_private.creation_metrics_coverage,keep_private.creation_first_starts,keep_private.creation_first_submissions,keep_private.creation_kit_access from public,anon,authenticated,service_role;

-- Approval is canonical; the current purchase.approved_at is cleared on production returns.
create function keep_private.capture_first_creation_submission()
returns trigger language plpgsql security definer set search_path='' as $
begin
 if new.status='approved' and new.approved_at is not null and new.approved_at is distinct from old.approved_at
    and new.paid_at is not null and new.approved_at>=new.paid_at and new.keep_id is not null
    and new.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+(p_owner_id uuid,p_purchase_id uuid,p_keep_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from keep_private.creation_metrics_coverage where singleton;
 if not found then return false; end if;
 perform 1
 from public.keep_purchases p join public.keeps k on k.id=p.keep_id and k.owner_id=p.owner_id
 where p.id=p_purchase_id and p.owner_id=p_owner_id and k.id=p_keep_id
   and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
   and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
   and p.paid_at >= (select enabled_at from keep_private.creation_metrics_coverage where singleton) and k.created_at >= p.paid_at
   and p.status='reserved' and p.approved_at is null
 for update of p;
 if not found then return false; end if;
 insert into keep_private.creation_first_starts(purchase_id,keep_id) values(p_purchase_id,p_keep_id)
 on conflict(purchase_id) do nothing;
 return exists(select 1 from keep_private.creation_first_starts s where s.purchase_id=p_purchase_id and s.keep_id=p_keep_id);
end $$;

create function public.keep_record_kit_access(p_owner_id uuid,p_purchase_id uuid,p_event_id uuid,p_section text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_event_id is null or (p_section is not null and p_section not in ('memories','ingredients','reveal','review')) then return false; end if;
 perform 1 from keep_private.creation_metrics_coverage where singleton;
 if not found then return false; end if;
 perform 1 from public.keep_purchases p
 where p.id=p_purchase_id and p.owner_id=p_owner_id
   and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
   and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
   and p.paid_at is not null and p.package_tier in ('signature','deluxe','family')
   and p.status in ('paid','reserved','approved','in_production','shipped')
 for update;
 if not found then return false; end if;
 insert into keep_private.creation_kit_access(event_id,purchase_id,section) values(p_event_id,p_purchase_id,p_section)
 on conflict(event_id) do nothing;
 return exists(select 1 from keep_private.creation_kit_access e where e.event_id=p_event_id and e.purchase_id=p_purchase_id and e.section is not distinct from p_section);
end $$;

create function public.keep_admin_creation_kit_metrics(
 p_limit integer default 50,p_offset integer default 0,p_customer_id uuid default null,
 p_keep_id uuid default null,p_purchase_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_limit integer:=least(100,greatest(1,coalesce(p_limit,50)));
 v_offset integer:=greatest(0,coalesce(p_offset,0)); v jsonb;
begin
 if (select auth.uid()) is null or not public.keep_is_admin() then raise exception 'Not authorized' using errcode='42501'; end if;
 with coverage as (select max(enabled_at) enabled_at from keep_private.creation_metrics_coverage),
 orders as materialized (
   select p.id as purchase_id,p.owner_id as customer_id,
          case when k.id is not null and k.owner_id=p.owner_id then p.keep_id end as keep_id,
          p.package_tier,p.paid_at,p.status,
          case when k.owner_id=p.owner_id then s.started_at end as started_at,
          case when k.owner_id=p.owner_id then f.submitted_at end as submitted_at,
          case when k.owner_id=p.owner_id and p.approved_at>=p.paid_at then p.approved_at end as current_approved_at
   from public.keep_purchases p
   left join public.keeps k on k.id=p.keep_id
   left join keep_private.creation_first_starts s on s.purchase_id=p.id and s.keep_id=p.keep_id
   left join keep_private.creation_first_submissions f on f.purchase_id=p.id and f.keep_id=p.keep_id
   where p.paid_at is not null
     and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
     and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
     and (p_customer_id is null or p.owner_id=p_customer_id)
     and (p_keep_id is null or (p.keep_id=p_keep_id and k.owner_id=p.owner_id))
     and (p_purchase_id is null or p.id=p_purchase_id)
 ),
 access_by_order as (
   select a.purchase_id,
          count(*) filter (where section is null) downloads, count(section) opens,
          count(*) filter (where section='memories') memories,
          count(*) filter (where section='ingredients') ingredients,
          count(*) filter (where section='reveal') reveal,
          count(*) filter (where section='review') review
   from keep_private.creation_kit_access a join orders o using(purchase_id) group by a.purchase_id
 ),
 tickets_by_order as (
   select o.purchase_id,count(*) tickets
   from public.keep_support_tickets t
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
   (select count(*) from public.keep_support_tickets t where t.purchase_id is null and t.keep_id is null
      and p_keep_id is null and p_purchase_id is null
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
 page as (select * from report order by paid_at desc,purchase_id desc limit v_limit offset v_offset)
 select jsonb_build_object('coverage_started_at',(select enabled_at from coverage),'totals',(select to_jsonb(totals.*) from totals),
   'sections',(select to_jsonb(sections.*) from sections),'limit',v_limit,'offset',v_offset,
   'orders',coalesce((select jsonb_agg(to_jsonb(page.*) order by paid_at desc,purchase_id desc) from page),'[]'::jsonb))
 into v;
 return v;
end $$;

revoke all on function public.keep_record_creation_started(uuid,uuid,uuid),public.keep_record_kit_access(uuid,uuid,uuid,text),public.keep_admin_creation_kit_metrics(integer,integer,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.keep_record_creation_started(uuid,uuid,uuid),public.keep_record_kit_access(uuid,uuid,uuid,text) to service_role;
grant execute on function public.keep_admin_creation_kit_metrics(integer,integer,uuid,uuid,uuid) to authenticated;

    and new.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+(p_owner_id uuid,p_purchase_id uuid,p_keep_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from keep_private.creation_metrics_coverage where singleton;
 if not found then return false; end if;
 perform 1
 from public.keep_purchases p join public.keeps k on k.id=p.keep_id and k.owner_id=p.owner_id
 where p.id=p_purchase_id and p.owner_id=p_owner_id and k.id=p_keep_id
   and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
   and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
   and p.paid_at is not null and k.created_at >= p.paid_at
   and p.status='reserved' and p.approved_at is null
 for update of p;
 if not found then return false; end if;
 insert into keep_private.creation_first_starts(purchase_id,keep_id) values(p_purchase_id,p_keep_id)
 on conflict(purchase_id) do nothing;
 return exists(select 1 from keep_private.creation_first_starts s where s.purchase_id=p_purchase_id and s.keep_id=p_keep_id);
end $$;

create function public.keep_record_kit_access(p_owner_id uuid,p_purchase_id uuid,p_event_id uuid,p_section text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_event_id is null or (p_section is not null and p_section not in ('memories','ingredients','reveal','review')) then return false; end if;
 perform 1 from keep_private.creation_metrics_coverage where singleton;
 if not found then return false; end if;
 perform 1 from public.keep_purchases p
 where p.id=p_purchase_id and p.owner_id=p_owner_id
   and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
   and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
   and p.paid_at is not null and p.package_tier in ('signature','deluxe','family')
   and p.status in ('paid','reserved','approved','in_production','shipped')
 for update;
 if not found then return false; end if;
 insert into keep_private.creation_kit_access(event_id,purchase_id,section) values(p_event_id,p_purchase_id,p_section)
 on conflict(event_id) do nothing;
 return exists(select 1 from keep_private.creation_kit_access e where e.event_id=p_event_id and e.purchase_id=p_purchase_id and e.section is not distinct from p_section);
end $$;

create function public.keep_admin_creation_kit_metrics(
 p_limit integer default 50,p_offset integer default 0,p_customer_id uuid default null,
 p_keep_id uuid default null,p_purchase_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_limit integer:=least(100,greatest(1,coalesce(p_limit,50)));
 v_offset integer:=greatest(0,coalesce(p_offset,0)); v jsonb;
begin
 if (select auth.uid()) is null or not public.keep_is_admin() then raise exception 'Not authorized' using errcode='42501'; end if;
 with coverage as (select max(enabled_at) enabled_at from keep_private.creation_metrics_coverage),
 orders as materialized (
   select p.id as purchase_id,p.owner_id as customer_id,
          case when k.id is not null and k.owner_id=p.owner_id then p.keep_id end as keep_id,
          p.package_tier,p.paid_at,p.status,
          case when k.owner_id=p.owner_id then s.started_at end as started_at,
          case when k.owner_id=p.owner_id and p.approved_at>=p.paid_at then p.approved_at end as submitted_at
   from public.keep_purchases p
   left join public.keeps k on k.id=p.keep_id
   left join keep_private.creation_first_starts s on s.purchase_id=p.id and s.keep_id=p.keep_id
   where p.paid_at is not null
     and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
     and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
     and (p_customer_id is null or p.owner_id=p_customer_id)
     and (p_keep_id is null or (p.keep_id=p_keep_id and k.owner_id=p.owner_id))
     and (p_purchase_id is null or p.id=p_purchase_id)
 ),
 access_by_order as (
   select a.purchase_id,
          count(*) filter (where section is null) downloads, count(section) opens,
          count(*) filter (where section='memories') memories,
          count(*) filter (where section='ingredients') ingredients,
          count(*) filter (where section='reveal') reveal,
          count(*) filter (where section='review') review
   from keep_private.creation_kit_access a join orders o using(purchase_id) group by a.purchase_id
 ),
 tickets_by_order as (
   select o.purchase_id,count(*) tickets
   from public.keep_support_tickets t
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
   count(*) filter (where kit_downloads>0) orders_with_kit_downloads,
   coalesce(sum(kit_downloads),0) kit_downloads,coalesce(sum(kit_section_opens),0) kit_section_opens,coalesce(sum(support_tickets),0) support_tickets,
   round(avg(purchase_to_start_seconds)) avg_purchase_to_start_seconds, round(avg(start_to_submission_seconds)) avg_start_to_submission_seconds,
   count(*) filter (where kit_downloads>0 and start_to_submission_seconds is not null) instrumented_submitted_with_download,
   count(*) filter (where kit_downloads=0 and start_to_submission_seconds is not null) instrumented_submitted_without_download
  from report
 ),
 sections as (
   select coalesce(sum(memories),0) memories,coalesce(sum(ingredients),0) ingredients,coalesce(sum(reveal),0) reveal,coalesce(sum(review),0) review from access_by_order
 ),
 page as (select * from report order by paid_at desc,purchase_id desc limit v_limit offset v_offset)
 select jsonb_build_object('coverage_started_at',(select enabled_at from coverage),'totals',(select to_jsonb(totals.*) from totals),
   'sections',(select to_jsonb(sections.*) from sections),'limit',v_limit,'offset',v_offset,
   'orders',coalesce((select jsonb_agg(to_jsonb(page.*) order by paid_at desc,purchase_id desc) from page),'[]'::jsonb))
 into v;
 return v;
end $$;

revoke all on function public.keep_record_creation_started(uuid,uuid,uuid),public.keep_record_kit_access(uuid,uuid,uuid,text),public.keep_admin_creation_kit_metrics(integer,integer,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.keep_record_creation_started(uuid,uuid,uuid),public.keep_record_kit_access(uuid,uuid,uuid,text) to service_role;
grant execute on function public.keep_admin_creation_kit_metrics(integer,integer,uuid,uuid,uuid) to authenticated;

    and exists(select 1 from keep_private.creation_metrics_coverage c where c.singleton and new.approved_at>=c.enabled_at)
    and exists(select 1 from public.keeps k where k.id=new.keep_id and k.owner_id=new.owner_id) then
   insert into keep_private.creation_first_submissions(purchase_id,keep_id,submitted_at)
     values(new.id,new.keep_id,new.approved_at) on conflict(purchase_id) do nothing;
 end if;
 return new;
end $;
revoke all on function keep_private.capture_first_creation_submission() from public,anon,authenticated,service_role;
create trigger capture_first_creation_submission after update of approved_at on public.keep_purchases
 for each row when (new.approved_at is distinct from old.approved_at)
 execute function keep_private.capture_first_creation_submission();

create function public.keep_record_creation_started(p_owner_id uuid,p_purchase_id uuid,p_keep_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from keep_private.creation_metrics_coverage where singleton;
 if not found then return false; end if;
 perform 1
 from public.keep_purchases p join public.keeps k on k.id=p.keep_id and k.owner_id=p.owner_id
 where p.id=p_purchase_id and p.owner_id=p_owner_id and k.id=p_keep_id
   and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
   and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
   and p.paid_at is not null and k.created_at >= p.paid_at
   and p.status='reserved' and p.approved_at is null
 for update of p;
 if not found then return false; end if;
 insert into keep_private.creation_first_starts(purchase_id,keep_id) values(p_purchase_id,p_keep_id)
 on conflict(purchase_id) do nothing;
 return exists(select 1 from keep_private.creation_first_starts s where s.purchase_id=p_purchase_id and s.keep_id=p_keep_id);
end $$;

create function public.keep_record_kit_access(p_owner_id uuid,p_purchase_id uuid,p_event_id uuid,p_section text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_event_id is null or (p_section is not null and p_section not in ('memories','ingredients','reveal','review')) then return false; end if;
 perform 1 from keep_private.creation_metrics_coverage where singleton;
 if not found then return false; end if;
 perform 1 from public.keep_purchases p
 where p.id=p_purchase_id and p.owner_id=p_owner_id
   and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
   and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
   and p.paid_at is not null and p.package_tier in ('signature','deluxe','family')
   and p.status in ('paid','reserved','approved','in_production','shipped')
 for update;
 if not found then return false; end if;
 insert into keep_private.creation_kit_access(event_id,purchase_id,section) values(p_event_id,p_purchase_id,p_section)
 on conflict(event_id) do nothing;
 return exists(select 1 from keep_private.creation_kit_access e where e.event_id=p_event_id and e.purchase_id=p_purchase_id and e.section is not distinct from p_section);
end $$;

create function public.keep_admin_creation_kit_metrics(
 p_limit integer default 50,p_offset integer default 0,p_customer_id uuid default null,
 p_keep_id uuid default null,p_purchase_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_limit integer:=least(100,greatest(1,coalesce(p_limit,50)));
 v_offset integer:=greatest(0,coalesce(p_offset,0)); v jsonb;
begin
 if (select auth.uid()) is null or not public.keep_is_admin() then raise exception 'Not authorized' using errcode='42501'; end if;
 with coverage as (select max(enabled_at) enabled_at from keep_private.creation_metrics_coverage),
 orders as materialized (
   select p.id as purchase_id,p.owner_id as customer_id,
          case when k.id is not null and k.owner_id=p.owner_id then p.keep_id end as keep_id,
          p.package_tier,p.paid_at,p.status,
          case when k.owner_id=p.owner_id then s.started_at end as started_at,
          case when k.owner_id=p.owner_id and p.approved_at>=p.paid_at then p.approved_at end as submitted_at
   from public.keep_purchases p
   left join public.keeps k on k.id=p.keep_id
   left join keep_private.creation_first_starts s on s.purchase_id=p.id and s.keep_id=p.keep_id
   where p.paid_at is not null
     and p.stripe_checkout_session_id ~ '^cs_test_[A-Za-z0-9_]+$'
     and p.stripe_payment_intent_id ~ '^pi_[A-Za-z0-9_]+$'
     and (p_customer_id is null or p.owner_id=p_customer_id)
     and (p_keep_id is null or (p.keep_id=p_keep_id and k.owner_id=p.owner_id))
     and (p_purchase_id is null or p.id=p_purchase_id)
 ),
 access_by_order as (
   select a.purchase_id,
          count(*) filter (where section is null) downloads, count(section) opens,
          count(*) filter (where section='memories') memories,
          count(*) filter (where section='ingredients') ingredients,
          count(*) filter (where section='reveal') reveal,
          count(*) filter (where section='review') review
   from keep_private.creation_kit_access a join orders o using(purchase_id) group by a.purchase_id
 ),
 tickets_by_order as (
   select o.purchase_id,count(*) tickets
   from public.keep_support_tickets t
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
   count(*) filter (where kit_downloads>0) orders_with_kit_downloads,
   coalesce(sum(kit_downloads),0) kit_downloads,coalesce(sum(kit_section_opens),0) kit_section_opens,coalesce(sum(support_tickets),0) support_tickets,
   round(avg(purchase_to_start_seconds)) avg_purchase_to_start_seconds, round(avg(start_to_submission_seconds)) avg_start_to_submission_seconds,
   count(*) filter (where kit_downloads>0 and start_to_submission_seconds is not null) instrumented_submitted_with_download,
   count(*) filter (where kit_downloads=0 and start_to_submission_seconds is not null) instrumented_submitted_without_download
  from report
 ),
 sections as (
   select coalesce(sum(memories),0) memories,coalesce(sum(ingredients),0) ingredients,coalesce(sum(reveal),0) reveal,coalesce(sum(review),0) review from access_by_order
 ),
 page as (select * from report order by paid_at desc,purchase_id desc limit v_limit offset v_offset)
 select jsonb_build_object('coverage_started_at',(select enabled_at from coverage),'totals',(select to_jsonb(totals.*) from totals),
   'sections',(select to_jsonb(sections.*) from sections),'limit',v_limit,'offset',v_offset,
   'orders',coalesce((select jsonb_agg(to_jsonb(page.*) order by paid_at desc,purchase_id desc) from page),'[]'::jsonb))
 into v;
 return v;
end $$;

revoke all on function public.keep_record_creation_started(uuid,uuid,uuid),public.keep_record_kit_access(uuid,uuid,uuid,text),public.keep_admin_creation_kit_metrics(integer,integer,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.keep_record_creation_started(uuid,uuid,uuid),public.keep_record_kit_access(uuid,uuid,uuid,text) to service_role;
grant execute on function public.keep_admin_creation_kit_metrics(integer,integer,uuid,uuid,uuid) to authenticated;
