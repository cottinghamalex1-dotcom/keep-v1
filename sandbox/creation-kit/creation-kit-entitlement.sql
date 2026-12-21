-- Isolated QA candidate. Do not install in production.
-- The ledger confirms which orders are yours; the Edge function rechecks Stripe
-- before release to cover recent reversals that have not reached the ledger yet.
create function public.keep_kit_delivery_candidates(p_owner_id uuid,p_session_id text default null,p_verified_email text default null)
returns table(purchase_id uuid,payment_intent_id text,claimed boolean)
language sql stable security invoker set search_path='' as $$
 select p.id,p.stripe_payment_intent_id,p.owner_id is not null
 from public.keep_purchases p
 where p_owner_id is not null and (p.owner_id=p_owner_id or (
   p.owner_id is null and p_session_id is not null and p.stripe_checkout_session_id=p_session_id
   and nullif(trim(p_verified_email),'') is not null and lower(trim(p.purchaser_email))=lower(trim(p_verified_email))
 )) and p.paid_at is not null
   and p.status in ('paid','reserved','approved','in_production','shipped')
   and p.package_tier in ('signature','deluxe')
   and p.stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$'
   and p.stripe_payment_intent_id ~ '^pi_[a-zA-Z0-9]+$'
   and (p_session_id is null or p.stripe_checkout_session_id=p_session_id)
 order by p.paid_at desc,p.id desc limit 12;
$$;
revoke all on function public.keep_kit_delivery_candidates(uuid,text,text) from public,anon,authenticated;
grant execute on function public.keep_kit_delivery_candidates(uuid,text,text) to service_role;

-- The existing receipt job may be generated before an account is claimed.
-- Protect the email tier lookup by matching both paid purchase id and the
-- outbox's original recipient, without any new email job or email provider call.
create function public.keep_kit_delivery_receipt_bonus(p_purchase_id uuid,p_recipient text)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select from public.keep_purchases p where p.id=p_purchase_id and p.paid_at is not null
  and lower(trim(p.purchaser_email))=lower(trim(p_recipient)) and p.package_tier in ('signature','deluxe')
  and p.status in ('paid','reserved','approved','in_production','shipped')
  and p.stripe_checkout_session_id ~ '^cs_test_[a-zA-Z0-9]+$' and p.stripe_payment_intent_id ~ '^pi_[a-zA-Z0-9]+$');
$$;
revoke all on function public.keep_kit_delivery_receipt_bonus(uuid,text) from public,anon,authenticated;
grant execute on function public.keep_kit_delivery_receipt_bonus(uuid,text) to service_role;

-- Create private bucket keep-qa-creation-kit via Storage API before upload.
create policy keep_kit_no_browser_bucket_access on storage.objects
as restrictive for all to anon, authenticated
using (bucket_id<>'keep-qa-creation-kit') with check (bucket_id<>'keep-qa-creation-kit');
