-- Version new purchases so legacy Keeps keep their original entitlements.
alter table public.keep_purchases add column if not exists pricing_version text;
create table if not exists public.keep_tier_upgrades (
 id uuid primary key default gen_random_uuid(),
 purchase_id uuid not null references public.keep_purchases(id) on delete restrict,
 from_tier text not null check(from_tier in ('basic','signature')),
 to_tier text not null check(to_tier in ('signature','deluxe')),
 amount_cents integer not null check(amount_cents in (3000,5000,8000)),
 state text not null default 'pending' check(state in ('pending','paid','expired','review')),
 stripe_session_id text unique, stripe_payment_intent_id text unique,
 total_cents integer, tax_cents integer,
 created_at timestamptz not null default now()
);
alter table public.keep_tier_upgrades enable row level security;
revoke all on public.keep_tier_upgrades from public,anon,authenticated;
grant select,insert,update on public.keep_tier_upgrades to service_role;
create unique index if not exists keep_tier_upgrade_one_pending on public.keep_tier_upgrades(purchase_id) where state='pending';

create or replace function public.keep_tier_upgrade_begin(p_purchase uuid,p_owner uuid,p_target text)
returns public.keep_tier_upgrades language plpgsql set search_path='' as $$
declare p public.keep_purchases; f public.keep_fulfillment; a public.keep_tier_upgrades; amount integer;
begin
 select * into p from public.keep_purchases where id=p_purchase and owner_id=p_owner for update;
 if not found or p.pricing_version is distinct from '2026-12-02' or p.status<>'reserved' or p.paid_at is null or p.stripe_checkout_session_id is null then raise exception 'No eligible paid purchase';end if;
 select * into f from public.keep_fulfillment where purchase_id=p.id for update;
 if not found or f.engraved or f.engraving_approved or f.nfc_written or f.packed or f.shipped or f.issue_flag then raise exception 'Order already in fulfillment';end if;
 amount=case when p.package_tier='basic' and p_target='signature' then 3000 when p.package_tier='signature' and p_target='deluxe' then 5000 when p.package_tier='basic' and p_target='deluxe' then 8000 else null end;
 if amount is null then raise exception 'Invalid package upgrade';end if;
 select * into a from public.keep_tier_upgrades where purchase_id=p.id and state='pending' for update;
 if found then if a.to_tier<>p_target then raise exception 'Another upgrade is pending';end if;return a;end if;
 insert into public.keep_tier_upgrades(purchase_id,from_tier,to_tier,amount_cents) values(p.id,p.package_tier,p_target,amount) returning * into a;
 return a;
end $$;

create or replace function public.keep_tier_upgrade_settle(p_attempt uuid,p_session text,p_intent text,p_total integer,p_tax integer)
returns void language plpgsql set search_path='' as $$
declare a public.keep_tier_upgrades;p public.keep_purchases;f public.keep_fulfillment;
begin
 select * into a from public.keep_tier_upgrades where id=p_attempt;
 if not found then raise exception 'Unknown upgrade';end if;
 select * into p from public.keep_purchases where id=a.purchase_id for update;
 select * into a from public.keep_tier_upgrades where id=p_attempt for update;
 if a.state='paid' then return;end if;
 if a.state<>'pending' or (a.stripe_session_id is not null and a.stripe_session_id<>p_session) or p_tax<0 or p_total<>a.amount_cents+p_tax then raise exception 'Invalid settlement';end if;
 select * into f from public.keep_fulfillment where purchase_id=p.id for update;
 if p.package_tier<>a.from_tier or p.status<>'reserved' or f.purchase_id is null or f.engraved or f.engraving_approved or f.nfc_written or f.packed or f.shipped then
  update public.keep_tier_upgrades set state='review',stripe_session_id=p_session,stripe_payment_intent_id=p_intent,total_cents=p_total,tax_cents=p_tax where id=a.id;
  update public.keep_fulfillment set issue_flag=true where purchase_id=p.id;
  return;
 end if;
 update public.keep_tier_upgrades set state='paid',stripe_session_id=p_session,stripe_payment_intent_id=p_intent,total_cents=p_total,tax_cents=p_tax where id=a.id;
 update public.keep_purchases set package_tier=a.to_tier,voice_count=case when a.to_tier='signature' then 2 else 10000 end,
  extra_engraved_cards=extra_logo_cards+extra_engraved_cards,extra_logo_cards=0,
  stripe_subtotal_cents=coalesce(stripe_subtotal_cents,0)+a.amount_cents,stripe_total_cents=coalesce(stripe_total_cents,0)+p_total,stripe_tax_cents=coalesce(stripe_tax_cents,0)+p_tax,updated_at=now() where id=p.id;
 update public.keep_fulfillment set package_tier=a.to_tier,voice_count=case when a.to_tier='signature' then 2 else 10000 end,
  included_card_engraved=true,engraving_required=true,extra_engraved_cards=extra_logo_cards+extra_engraved_cards,extra_logo_cards=0,
  stripe_total_cents=coalesce(stripe_total_cents,0)+p_total,stripe_tax_cents=coalesce(stripe_tax_cents,0)+p_tax where purchase_id=p.id;
end $$;
revoke execute on function public.keep_tier_upgrade_begin(uuid,uuid,text),public.keep_tier_upgrade_settle(uuid,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.keep_tier_upgrade_begin(uuid,uuid,text),public.keep_tier_upgrade_settle(uuid,text,text,integer,integer) to service_role;
-- Prevent approval/production racing an active upgrade.
create or replace function public.keep_tier_upgrade_hold() returns trigger language plpgsql set search_path='' security definer as $$
declare purchase uuid;
begin
 if tg_table_name='keep_purchases' then
  purchase=old.id;
  if new.status not in ('approved','in_production','shipped') then return new;end if;
 else
  purchase=old.purchase_id;
  if not(new.engraving_approved or new.engraved or new.nfc_written or new.packed or new.shipped) then return new;end if;
 end if;
 if exists(select 1 from public.keep_tier_upgrades where purchase_id=purchase and state='pending') then raise exception 'Resolve the pending Keep upgrade before production';end if;
 return new;
end $$;
revoke execute on function public.keep_tier_upgrade_hold() from public,anon,authenticated;
create trigger keep_tier_upgrade_hold_purchase before update of status on public.keep_purchases for each row execute function public.keep_tier_upgrade_hold();
create trigger keep_tier_upgrade_hold_fulfillment before update on public.keep_fulfillment for each row execute function public.keep_tier_upgrade_hold();

-- Enforce new paid entitlements on direct writes as well as the Edge Function.
create or replace function public.keep_catalog_publish_guard() returns trigger language plpgsql set search_path='' security definer as $$
declare tier text; people integer; max_people integer; max_secs numeric; film_secs numeric; manifest jsonb; purchase public.keep_purchases;
begin
 if new.status<>'ready' or new.published_at is null then return new;end if;
 if tg_op='UPDATE' then if new.published_project is not distinct from old.published_project then return new;end if;end if;
 manifest=new.published_project;
 select * into purchase from public.keep_purchases where keep_id=new.id and owner_id=new.owner_id and pricing_version='2026-12-02' limit 1;
 if found then
  if purchase.status not in ('reserved','approved','in_production','shipped') then raise exception 'Verified purchase required';end if;
  tier=purchase.package_tier;
 elsif manifest#>>'{keepOrder,pricingVersion}'='2026-12-02' then tier=manifest#>>'{keepOrder,tier}';
 else return new;end if;
 if tier='deluxe' then return new;end if;
 if tier not in ('basic','signature') then raise exception 'Invalid Keep package';end if;
 people=case when manifest->>'voiceMode'='together' then greatest(2,coalesce(jsonb_array_length(manifest->'contributors'),0)) else 1 end;
 max_people=case when tier='basic' then 1 else 2 end;
 max_secs=case when tier='basic' then 60 else 180 end;
 film_secs=coalesce((manifest->>'voiceDuration')::numeric,0)+least(14,greatest(7.5,5.5+char_length(btrim(coalesce(manifest->>'openingMessage','')))::numeric/26))+6.5;
 if people>max_people or film_secs>max_secs or coalesce((manifest->>'voiceDuration')::numeric,0)<=0 then raise exception 'Keep exceeds package limits';end if;
 return new;
end $$;
revoke execute on function public.keep_catalog_publish_guard() from public,anon,authenticated;
create trigger keep_catalog_publish_guard before insert or update of published_project,status on public.keeps for each row execute function public.keep_catalog_publish_guard();

