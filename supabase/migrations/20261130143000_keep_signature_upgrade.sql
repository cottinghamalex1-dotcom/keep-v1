-- A separate payment ledger; exactly one active upgrade per original purchase.
-- Do not enable checkout flags until sandbox payment/fulfillment tests pass.
create table if not exists public.keep_signature_upgrades (
  purchase_id uuid primary key references public.keep_purchases(id) on delete restrict,
  attempt_id uuid not null unique default gen_random_uuid(),
  state text not null default 'pending' check (state in ('pending','expired','paid','review')),
  stripe_session_id text unique,
  stripe_payment_intent_id text unique,
  total_cents integer,
  tax_cents integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.keep_signature_upgrades enable row level security;
revoke all on public.keep_signature_upgrades from public, anon, authenticated;
grant select, insert, update on public.keep_signature_upgrades to service_role;

create or replace function public.keep_signature_upgrade_begin(p_purchase uuid, p_owner uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare p public.keep_purchases; f public.keep_fulfillment; a public.keep_signature_upgrades;
begin
  select * into p from public.keep_purchases where id=p_purchase and owner_id=p_owner for update;
  if not found or p.package_tier<>'basic' or p.status<>'reserved' or p.paid_at is null
    or p.stripe_checkout_session_id is null or p.stripe_payment_intent_id is null or p.basic_engraving_upgrade
    or p.stripe_total_cents is null or p.stripe_subtotal_cents is null then
    raise exception 'Not an eligible Basic purchase';
  end if;
  select * into f from public.keep_fulfillment where purchase_id=p.id for update;
  if not found or f.engraved or f.engraving_approved or f.nfc_written or f.packed or f.shipped then
    raise exception 'Production has already begun';
  end if;
  select * into a from public.keep_signature_upgrades where purchase_id=p.id for update;
  if not found then
    insert into public.keep_signature_upgrades(purchase_id) values(p.id) returning * into a;
  elsif a.state='expired' then
    update public.keep_signature_upgrades set attempt_id=gen_random_uuid(),state='pending',stripe_session_id=null,
      stripe_payment_intent_id=null,total_cents=null,tax_cents=null,created_at=now(),updated_at=now()
      where purchase_id=p.id returning * into a;
  end if;
  return to_jsonb(a);
end $$;

create or replace function public.keep_signature_upgrade_attach(p_purchase uuid,p_attempt uuid,p_session text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.keep_signature_upgrades set stripe_session_id=p_session,updated_at=now()
    where purchase_id=p_purchase and attempt_id=p_attempt and (stripe_session_id is null or stripe_session_id=p_session);
  if not found then raise exception 'Upgrade session mismatch'; end if;
end $$;

create or replace function public.keep_signature_upgrade_expire(p_purchase uuid,p_attempt uuid,p_session text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.keep_signature_upgrades set state='expired',stripe_session_id=p_session,updated_at=now()
    where purchase_id=p_purchase and attempt_id=p_attempt and state='pending'
      and (stripe_session_id is null or stripe_session_id=p_session);
end $$;

create or replace function public.keep_signature_upgrade_settle(p_purchase uuid,p_attempt uuid,p_session text,p_intent text,p_total integer,p_tax integer)
returns void language plpgsql security invoker set search_path='' as $$
declare p public.keep_purchases; f public.keep_fulfillment; a public.keep_signature_upgrades;
begin
  if p_tax<0 or p_total<>2000+p_tax or p_session is null or p_intent is null then raise exception 'Invalid upgrade total'; end if;
  -- Common lock order prevents concurrent webhook/status fulfillment races.
  select * into p from public.keep_purchases where id=p_purchase for update;
  if not found then raise exception 'Missing purchase'; end if;
  select * into f from public.keep_fulfillment where purchase_id=p_purchase for update;
  select * into a from public.keep_signature_upgrades where purchase_id=p_purchase for update;
  if not found or a.attempt_id<>p_attempt or (a.stripe_session_id is not null and a.stripe_session_id<>p_session) then
    raise exception 'Upgrade attempt mismatch';
  end if;
  if a.state in ('paid','review') then return; end if;
  if p.status<>'reserved' or p.package_tier<>'basic' or f.purchase_id is null or f.engraved or f.engraving_approved or f.nfc_written or f.packed or f.shipped then
    update public.keep_signature_upgrades set state='review',stripe_session_id=p_session,stripe_payment_intent_id=p_intent,
      total_cents=p_total,tax_cents=p_tax,updated_at=now() where purchase_id=p_purchase;
    update public.keep_fulfillment set issue_flag=true,updated_at=now() where purchase_id=p_purchase;
    return;
  end if;
  update public.keep_signature_upgrades set state='paid',stripe_session_id=p_session,stripe_payment_intent_id=p_intent,
    total_cents=p_total,tax_cents=p_tax,updated_at=now() where purchase_id=p_purchase;
  update public.keep_purchases set package_tier='signature',voice_count=greatest(2,voice_count),
    stripe_total_cents=stripe_total_cents+p_total,stripe_subtotal_cents=stripe_subtotal_cents+2000,
    stripe_tax_cents=coalesce(stripe_tax_cents,0)+p_tax,updated_at=now() where id=p_purchase;
  update public.keep_fulfillment set package_tier='signature',included_card_engraved=true,engraving_required=true,
    engraving_approved=false,voice_count=greatest(2,voice_count),stripe_total_cents=p.stripe_total_cents+p_total,
    stripe_tax_cents=coalesce(p.stripe_tax_cents,0)+p_tax,updated_at=now() where purchase_id=p_purchase;
end $$;

create or replace function public.keep_signature_upgrade_flag(p_intent text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.keep_fulfillment f set issue_flag=true,updated_at=now()
    where exists (select 1 from public.keep_signature_upgrades a where a.purchase_id=f.purchase_id and a.stripe_payment_intent_id=p_intent);
end $$;

-- Payment RPCs cannot be called by browser users or anonymous sessions.
revoke execute on function public.keep_signature_upgrade_begin(uuid,uuid), public.keep_signature_upgrade_attach(uuid,uuid,text),
  public.keep_signature_upgrade_expire(uuid,uuid,text),public.keep_signature_upgrade_settle(uuid,uuid,text,text,integer,integer),
  public.keep_signature_upgrade_flag(text) from public,anon,authenticated;
grant execute on function public.keep_signature_upgrade_begin(uuid,uuid), public.keep_signature_upgrade_attach(uuid,uuid,text),
  public.keep_signature_upgrade_expire(uuid,uuid,text),public.keep_signature_upgrade_settle(uuid,uuid,text,text,integer,integer),
  public.keep_signature_upgrade_flag(text) to service_role;

-- Physical production cannot race a still-payable upgrade.
create or replace function public.keep_signature_upgrade_hold_production()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if exists (select 1 from public.keep_signature_upgrades where purchase_id=old.id and state='pending')
    and new.status in ('approved','in_production','shipped') and new.status is distinct from old.status then
    raise exception 'Resolve the pending Signature upgrade before production';
  end if;
  return new;
end $$;
-- Invoke with service credentials in the production approval backend. Direct
-- authenticated admin updates cannot read private payment rows; use a narrow
-- security-definer trigger function with no callable access.
alter function public.keep_signature_upgrade_hold_production() security definer;
revoke execute on function public.keep_signature_upgrade_hold_production() from public,anon,authenticated;
drop trigger if exists keep_signature_upgrade_hold_production on public.keep_purchases;
create trigger keep_signature_upgrade_hold_production before update of status on public.keep_purchases
  for each row execute function public.keep_signature_upgrade_hold_production();

-- The admin fulfillment checklist cannot race a still-payable upgrade either.
create or replace function public.keep_signature_upgrade_hold_fulfillment()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from public.keep_signature_upgrades where purchase_id=old.purchase_id and state='pending')
    and ((new.engraving_approved and not old.engraving_approved) or (new.engraved and not old.engraved)
      or (new.nfc_written and not old.nfc_written) or (new.nfc_tested and not old.nfc_tested)
      or (new.packed and not old.packed) or (new.shipped and not old.shipped)) then
    raise exception 'Resolve the pending Signature upgrade before production';
  end if;
  return new;
end $$;
revoke execute on function public.keep_signature_upgrade_hold_fulfillment() from public,anon,authenticated;
drop trigger if exists keep_signature_upgrade_hold_fulfillment on public.keep_fulfillment;
create trigger keep_signature_upgrade_hold_fulfillment before update on public.keep_fulfillment
  for each row execute function public.keep_signature_upgrade_hold_fulfillment();
