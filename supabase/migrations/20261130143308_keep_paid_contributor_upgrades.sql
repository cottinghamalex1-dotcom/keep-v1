-- Supplemental contributor payments are attached to the original paid Keep.
create table public.keep_contributor_upgrades (
 id uuid primary key default gen_random_uuid(), purchase_id uuid not null references public.keep_purchases(id) on delete restrict,
 owner_id uuid not null, keep_id uuid not null, from_tier text not null check(from_tier in ('basic','signature')),
 from_voices integer not null check(from_voices>=1), target_voices integer not null check(target_voices between 2 and 8),
 upgrade_cents integer not null check(upgrade_cents in (0,2000)), extra_voices integer not null check(extra_voices between 0 and 6),
 subtotal_cents integer generated always as (upgrade_cents+extra_voices*1900) stored,
 state text not null default 'pending' check(state in ('pending','paid','expired','review')),
 stripe_session_id text unique, stripe_payment_intent_id text unique, total_cents integer, tax_cents integer,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.keep_contributor_upgrades enable row level security;
revoke all on public.keep_contributor_upgrades from public,anon,authenticated;
grant select,insert,update on public.keep_contributor_upgrades to service_role;
create unique index keep_contributor_one_pending on public.keep_contributor_upgrades(purchase_id) where state='pending';

create function public.keep_contributor_begin(p_owner uuid,p_keep uuid,p_target integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.keep_purchases; f public.keep_fulfillment; a public.keep_contributor_upgrades; allowance integer; upgrade integer; extras integer;
begin
 if p_target is null or p_target not between 2 and 8 then raise exception 'Invalid contributor count'; end if;
 select * into p from public.keep_purchases where owner_id=p_owner and keep_id=p_keep for update;
 if not found or p.package_tier not in ('basic','signature') or p.status not in ('paid','reserved','approved','in_production','shipped')
    or p.paid_at is null or p.stripe_checkout_session_id is null or p.stripe_payment_intent_id is null or p.stripe_total_cents is null or p.stripe_subtotal_cents is null then
   raise exception 'No verified purchase';
 end if;
 -- Serialize against final-touch Signature payments using the same purchase lock.
 select * into f from public.keep_fulfillment where purchase_id=p.id for update;
 if not found then raise exception 'Missing fulfillment'; end if;
 if exists(select 1 from public.keep_signature_upgrades where purchase_id=p.id and state in ('pending','review'))
    or exists(select 1 from public.keep_contributor_upgrades where purchase_id=p.id and state='review') then
   raise exception 'Resolve earlier upgrade first';
 end if;
 select * into a from public.keep_contributor_upgrades where purchase_id=p.id and state='pending';
 if found then
   if a.target_voices<>p_target then raise exception 'Finish or cancel existing checkout first'; end if;
   return to_jsonb(a);
 end if;
 allowance:=greatest(p.voice_count,case when p.package_tier='signature' then 2 else 1 end);
 if p_target<=allowance then raise exception 'Contributors already covered'; end if;
 upgrade:=case when p.package_tier='basic' then 2000 else 0 end;
 if upgrade>0 and (p.status<>'reserved' or p.basic_engraving_upgrade or f.engraved or f.engraving_approved or f.nfc_written or f.packed or f.shipped) then
   raise exception 'Card is not eligible for a Signature upgrade';
 end if;
 extras:=greatest(0,p_target-greatest(allowance,2));
 insert into public.keep_contributor_upgrades(purchase_id,owner_id,keep_id,from_tier,from_voices,target_voices,upgrade_cents,extra_voices)
 values(p.id,p_owner,p_keep,p.package_tier,allowance,p_target,upgrade,extras) returning * into a;
 return to_jsonb(a);
end $$;

create function public.keep_contributor_settle(p_attempt uuid,p_session text,p_intent text,p_subtotal integer,p_total integer,p_tax integer)
returns text language plpgsql security invoker set search_path='' as $$
declare p public.keep_purchases; f public.keep_fulfillment; a public.keep_contributor_upgrades;
begin
 select * into a from public.keep_contributor_upgrades where id=p_attempt;
 if not found then raise exception 'Unknown contributor checkout'; end if;
 select * into p from public.keep_purchases where id=a.purchase_id for update;
 select * into f from public.keep_fulfillment where purchase_id=p.id for update;
 select * into a from public.keep_contributor_upgrades where id=p_attempt for update;
 if a.state='paid' and a.stripe_session_id=p_session and a.stripe_payment_intent_id=p_intent then return 'paid'; end if;
 if a.state='review' then return 'review'; end if;
 if a.state<>'pending' or (a.stripe_session_id is not null and a.stripe_session_id<>p_session) or a.subtotal_cents<>p_subtotal
   or p_tax<0 or p_total<>p_subtotal+p_tax or p_session is null or p_intent is null then raise exception 'Payment reconciliation failed'; end if;
 if p.owner_id is distinct from a.owner_id or p.keep_id is distinct from a.keep_id or p.status not in ('paid','reserved','approved','in_production','shipped')
    or p.package_tier<>a.from_tier or greatest(p.voice_count,case when p.package_tier='signature' then 2 else 1 end)<>a.from_voices or f.purchase_id is null
    or exists(select 1 from public.keep_signature_upgrades where purchase_id=p.id and state in ('pending','review'))
    or exists(select 1 from public.keep_contributor_upgrades where purchase_id=p.id and state='review')
    or (a.upgrade_cents>0 and (p.status<>'reserved' or p.basic_engraving_upgrade or f.engraved or f.engraving_approved or f.nfc_written or f.packed or f.shipped)) then
   update public.keep_contributor_upgrades set state='review',stripe_session_id=p_session,stripe_payment_intent_id=p_intent,total_cents=p_total,tax_cents=p_tax,updated_at=now() where id=a.id;
   update public.keep_fulfillment set issue_flag=true,updated_at=now() where purchase_id=p.id;
   return 'review';
 end if;
 update public.keep_purchases set package_tier='signature',voice_count=a.target_voices,
 stripe_total_cents=stripe_total_cents+p_total,stripe_subtotal_cents=stripe_subtotal_cents+p_subtotal,
 stripe_tax_cents=coalesce(stripe_tax_cents,0)+p_tax,updated_at=now() where id=p.id;
 update public.keep_fulfillment set package_tier='signature',voice_count=a.target_voices,included_card_engraved=true,engraving_required=true,
 stripe_total_cents=p.stripe_total_cents+p_total,stripe_tax_cents=coalesce(p.stripe_tax_cents,0)+p_tax,updated_at=now() where purchase_id=p.id;
 update public.keep_contributor_upgrades set state='paid',stripe_session_id=p_session,stripe_payment_intent_id=p_intent,total_cents=p_total,tax_cents=p_tax,updated_at=now() where id=a.id;
 return 'paid';
end $$;

create function public.keep_contributor_flag(p_intent text)
returns void language plpgsql security invoker set search_path='' as $$
declare p_id uuid;
begin
 select purchase_id into p_id from public.keep_contributor_upgrades where stripe_payment_intent_id=p_intent;
 if p_id is null then return; end if;
 perform 1 from public.keep_purchases where id=p_id for update;
 update public.keep_contributor_upgrades set state='review',updated_at=now() where stripe_payment_intent_id=p_intent;
 update public.keep_fulfillment set issue_flag=true,updated_at=now() where purchase_id=p_id;
end $$;

create function public.keep_validate_contributor_capacity(p_owner uuid,p_keep uuid,p_voices integer,p_required boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare p public.keep_purchases;
begin
 if p_voices is null or p_voices not between 1 and 8 then return false; end if;
 select * into p from public.keep_purchases where owner_id=p_owner and keep_id=p_keep and stripe_checkout_session_id is not null;
 if not found then return not p_required; end if;
 return p.paid_at is not null and p.stripe_payment_intent_id is not null and p.status in ('paid','reserved','approved','in_production','shipped')
 and p.package_tier in ('basic','signature') and p_voices<=greatest(p.voice_count,case when p.package_tier='signature' then 2 else 1 end)
 and not exists(select 1 from public.keep_contributor_upgrades where purchase_id=p.id and state='review')
 and not exists(select 1 from public.keep_signature_upgrades where purchase_id=p.id and state='review');
end $$;
revoke execute on function public.keep_contributor_begin(uuid,uuid,integer),public.keep_contributor_settle(uuid,text,text,integer,integer,integer),public.keep_contributor_flag(text),public.keep_validate_contributor_capacity(uuid,uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public.keep_contributor_begin(uuid,uuid,integer),public.keep_contributor_settle(uuid,text,text,integer,integer,integer),public.keep_contributor_flag(text),public.keep_validate_contributor_capacity(uuid,uuid,integer,boolean) to service_role;

-- Direct REST publication cannot bypass the purchased allowance. Trigger-only
-- privileged routines live in a non-exposed namespace.
create schema keep_contributor_private;
revoke all on schema keep_contributor_private from public,anon,authenticated;
create function keep_contributor_private.enforce_paid_capacity() returns trigger language plpgsql security definer set search_path='' as $$
declare voices integer:=1;
begin
 if new.status='ready' and new.published_project is not null then
   if new.published_project->>'voiceMode'='together' then
     if jsonb_typeof(new.published_project->'contributors') is distinct from 'array' then raise exception 'Missing contributors'; end if;
     voices:=greatest(2,jsonb_array_length(new.published_project->'contributors'));
   end if;
   if not public.keep_validate_contributor_capacity(new.owner_id,new.id,voices,false) then raise exception 'Verify paid contributors before publishing'; end if;
 end if;
 return new;
end $$;
create trigger keep_paid_contributor_capacity before insert or update of published_project,status on public.keeps for each row execute function keep_contributor_private.enforce_paid_capacity();

-- Final touches cannot start another $20 upgrade while a contributor checkout
-- is pending, even across devices. Its existing begin RPC locks the purchase.
create function keep_contributor_private.prevent_parallel_signature() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.state='pending' and exists(select 1 from public.keep_contributor_upgrades where purchase_id=new.purchase_id and state in ('pending','review')) then
   raise exception 'Resolve pending contributor payment first';
 end if;
 return new;
end $$;
create trigger keep_contributor_prevent_parallel_signature before insert or update of state on public.keep_signature_upgrades for each row execute function keep_contributor_private.prevent_parallel_signature();
create function keep_contributor_private.hold_production() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('approved','in_production','shipped') and new.status is distinct from old.status and
 exists(select 1 from public.keep_contributor_upgrades where purchase_id=old.id and state='pending' and upgrade_cents>0) then raise exception 'Resolve pending contributor upgrade before production'; end if;
 return new;
end $$;
create trigger keep_contributor_hold_production before update of status on public.keep_purchases for each row execute function keep_contributor_private.hold_production();
create function keep_contributor_private.hold_fulfillment() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.keep_contributor_upgrades where purchase_id=old.purchase_id and state='pending' and upgrade_cents>0)
   and ((new.engraving_approved and not old.engraving_approved) or (new.engraved and not old.engraved) or (new.nfc_written and not old.nfc_written) or (new.nfc_tested and not old.nfc_tested) or (new.packed and not old.packed) or (new.shipped and not old.shipped))
 then raise exception 'Resolve pending contributor upgrade before production'; end if;
 return new;
end $$;
create trigger keep_contributor_hold_fulfillment before update on public.keep_fulfillment for each row execute function keep_contributor_private.hold_fulfillment();
revoke execute on all functions in schema keep_contributor_private from public,anon,authenticated;

-- If the existing final-touch upgrade is refunded/disputed, the contributor
-- allowance based on that upgrade must not be treated as paid until reviewed.
create or replace function public.keep_signature_upgrade_flag(p_intent text)
returns void language plpgsql security invoker set search_path='' as $$
declare p_id uuid;
begin
 select purchase_id into p_id from public.keep_signature_upgrades where stripe_payment_intent_id=p_intent;
 if p_id is null then return; end if;
 perform 1 from public.keep_purchases where id=p_id for update;
 update public.keep_signature_upgrades set state='review',updated_at=now() where purchase_id=p_id;
 update public.keep_fulfillment set issue_flag=true,updated_at=now() where purchase_id=p_id;
end $$;
revoke execute on function public.keep_signature_upgrade_flag(text) from public,anon,authenticated;
grant execute on function public.keep_signature_upgrade_flag(text) to service_role;
