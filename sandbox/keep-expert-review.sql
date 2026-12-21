-- Keep QA project fypbcagmxsxghsuurpeg ONLY. Deliberately outside migrations
-- so a normal production deployment cannot install this test-only workflow.
alter table public.keep_purchases
 add column sandbox_review_offer boolean not null default false,
 add column sandbox_review_cart_paid boolean not null default false,
 add constraint keep_sandbox_review_cart_shape check (
  not sandbox_review_cart_paid or (
   sandbox_review_offer and stripe_checkout_session_id is not null
   and stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$'
   and stripe_payment_intent_id is not null
   and stripe_payment_intent_id ~ '^pi_[a-zA-Z0-9]+$'));

create table public.keep_sandbox_expert_reviews (
 id uuid primary key default gen_random_uuid(),
 purchase_id uuid not null references public.keep_purchases(id) on delete cascade,
 source text not null check(source in ('cart','production')),
 state text not null default 'pending' check(state in ('pending','paid','expired','reversed','completed','refund_pending')),
 stripe_session text unique check(stripe_session ~ '^cs_test_[a-zA-Z0-9]+$'),
 stripe_intent text unique check(stripe_intent ~ '^pi_[a-zA-Z0-9]+$'),
 amount_cents integer not null default 497 check(amount_cents=497),
 created_at timestamptz not null default now(),
 revision timestamptz,
 consenting_owner uuid,
 assigned_reviewer uuid,
 check ((revision is null)=(consenting_owner is null)),
 check (state not in ('paid','completed') or (stripe_session is not null and stripe_intent is not null))
);
alter table public.keep_sandbox_expert_reviews enable row level security;
revoke all on public.keep_sandbox_expert_reviews from public,anon,authenticated;
grant select,insert,update on public.keep_sandbox_expert_reviews to service_role;
create unique index keep_sandbox_expert_review_unexpired on public.keep_sandbox_expert_reviews(purchase_id)
 where state in ('pending','paid','completed','reversed','refund_pending');

create function public.keep_sandbox_review_cart_capture() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.sandbox_review_cart_paid then
  insert into public.keep_sandbox_expert_reviews(purchase_id,source,state,stripe_session,stripe_intent)
   values(new.id,'cart','paid',new.stripe_checkout_session_id,new.stripe_payment_intent_id);
 end if;
 return new;
end; $$;
create trigger keep_sandbox_review_cart_capture after insert on public.keep_purchases
 for each row execute function public.keep_sandbox_review_cart_capture();

create function public.keep_sandbox_review_begin(p_keep uuid,p_owner uuid)
returns public.keep_sandbox_expert_reviews language plpgsql set search_path='' as $$
declare p public.keep_purchases; r public.keep_sandbox_expert_reviews;
begin
 select * into p from public.keep_purchases
  where keep_id=p_keep and owner_id=p_owner and status='reserved'
    and sandbox_review_offer and stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$'
  for update;
 if p.id is null or not exists(select from public.keeps k where k.id=p_keep and k.owner_id=p_owner and k.status='ready' and k.published_at is not null)
  then raise exception 'Not eligible for expert review'; end if;
 select * into r from public.keep_sandbox_expert_reviews where purchase_id=p.id and state in ('pending','paid','completed','reversed','refund_pending') for update;
 if r.state='pending' then return r; end if;
 if r.id is not null then raise exception 'Expert review already purchased or under reconciliation'; end if;
 insert into public.keep_sandbox_expert_reviews(purchase_id,source) values(p.id,'production') returning * into r;
 return r;
end; $$;

create function public.keep_sandbox_review_settle(p_attempt uuid,p_session text,p_intent text,p_subtotal integer)
returns boolean language plpgsql set search_path='' as $$
declare r public.keep_sandbox_expert_reviews; p public.keep_purchases;
begin
 if p_intent is null or p_intent !~ '^pi_[a-zA-Z0-9]+$' or p_session is null
    or p_session !~ '^cs_test_[a-zA-Z0-9]+$' or p_subtotal is distinct from 497 then return false; end if;
 select * into r from public.keep_sandbox_expert_reviews where id=p_attempt;
 if r.id is null or r.source<>'production' then return false; end if;
 select * into p from public.keep_purchases where id=r.purchase_id for update;
 select * into r from public.keep_sandbox_expert_reviews where id=p_attempt for update;
 if r.stripe_session is distinct from p_session then return false; end if;
 if r.state in ('paid','completed') then return r.stripe_intent=p_intent; end if;
 if r.state<>'pending' or p.status<>'reserved' then return false; end if;
 update public.keep_sandbox_expert_reviews set state='paid',stripe_intent=p_intent where id=r.id;
 return true;
end; $$;

create function public.keep_sandbox_review_consent(p_purchase uuid,p_owner uuid,p_revision timestamptz)
returns boolean language plpgsql set search_path='' as $$
declare p public.keep_purchases;
begin
 select * into p from public.keep_purchases where id=p_purchase and owner_id=p_owner and status='reserved' and sandbox_review_offer for update;
 if p.id is null or not exists(select from public.keeps k where k.id=p.keep_id and k.owner_id=p_owner and k.published_at=p_revision)
  then return false; end if;
 update public.keep_sandbox_expert_reviews set revision=p_revision,consenting_owner=p_owner
  where purchase_id=p.id and state='paid';
 return found;
end; $$;

create function public.keep_sandbox_review_hold() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.status is distinct from new.status and new.sandbox_review_offer and exists(
  select from public.keep_sandbox_expert_reviews r where r.purchase_id=new.id and (
    (r.state in ('pending','refund_pending') and new.status in ('approved','in_production','shipped')) or
    (r.state='paid' and new.status in ('in_production','shipped'))
  )
 ) then raise exception 'Complete the outstanding expert review step first'; end if;
 return new;
end; $$;
create trigger keep_sandbox_expert_review_hold before update of status on public.keep_purchases
 for each row execute function public.keep_sandbox_review_hold();

create view public.keep_sandbox_expert_review_queue with (security_invoker=true) as
 select r.id as review_id, r.purchase_id, p.keep_id, r.revision, r.assigned_reviewer
 from public.keep_sandbox_expert_reviews r
 join public.keep_purchases p on p.id=r.purchase_id and p.owner_id=r.consenting_owner
 join public.keep_fulfillment f on f.purchase_id=r.purchase_id and f.approved_revision=r.revision
 join public.keeps k on k.id=p.keep_id and k.owner_id=p.owner_id and k.published_at=r.revision
 where r.state='paid' and p.status='approved' and not f.issue_flag;
revoke all on public.keep_sandbox_expert_review_queue from public,anon,authenticated;
grant select on public.keep_sandbox_expert_review_queue to service_role;

revoke all on function public.keep_sandbox_review_cart_capture(), public.keep_sandbox_review_begin(uuid,uuid),
 public.keep_sandbox_review_settle(uuid,text,text,integer),public.keep_sandbox_review_consent(uuid,uuid,timestamptz),
 public.keep_sandbox_review_hold() from public,anon,authenticated;
grant execute on function public.keep_sandbox_review_cart_capture(),public.keep_sandbox_review_begin(uuid,uuid),
 public.keep_sandbox_review_settle(uuid,text,text,integer),public.keep_sandbox_review_consent(uuid,uuid,timestamptz),
 public.keep_sandbox_review_hold() to service_role;

-- Keep the sandbox order's media private and prevent a retry from charging
-- again while a refund is in flight. The caller must separately prove exact
-- zero-tax/zero-shipping allocation for a bundled cart payment.
create function public.keep_sandbox_review_request_refund(p_keep uuid,p_owner uuid)
returns public.keep_sandbox_expert_reviews language plpgsql set search_path='' as $$
declare p public.keep_purchases; r public.keep_sandbox_expert_reviews;
begin
 select * into p from public.keep_purchases where keep_id=p_keep and owner_id=p_owner and status='reserved'
   and sandbox_review_offer and stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$' for update;
 if p.id is null then raise exception 'This test order is not eligible'; end if;
 select * into r from public.keep_sandbox_expert_reviews where purchase_id=p.id
   and source in ('production','cart') and state in ('paid','refund_pending') and assigned_reviewer is null for update;
 if r.id is null then raise exception 'Review refunds for this order require support'; end if;
 update public.keep_sandbox_expert_reviews set state='refund_pending',revision=null,consenting_owner=null
  where id=r.id returning * into r;
 return r;
end; $$;
revoke all on function public.keep_sandbox_review_request_refund(uuid,uuid) from public,anon,authenticated;
grant execute on function public.keep_sandbox_review_request_refund(uuid,uuid) to service_role;
