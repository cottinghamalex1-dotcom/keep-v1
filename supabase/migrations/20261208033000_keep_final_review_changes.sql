-- Shipping is separate from the original Stripe receipt. Only the trusted
-- service can modify the delivery address or settle a supplemental payment.
create table public.keep_card_additions (
 id uuid primary key default gen_random_uuid(),
 purchase_id uuid not null references public.keep_purchases(id) on delete restrict,
 quantity integer not null check(quantity between 1 and 10),
 card_style text not null check(card_style in ('classic','engraved')),
 unit_cents integer not null default 3900 check(unit_cents=3900),
 state text not null default 'pending' check(state in ('pending','paid','expired','review')),
 stripe_session_id text unique,
 stripe_payment_intent_id text unique,
 total_cents integer,
 tax_cents integer,
 created_at timestamptz not null default now()
);
alter table public.keep_card_additions enable row level security;
revoke all on public.keep_card_additions from public,anon,authenticated;
grant select,insert,update on public.keep_card_additions to service_role;
create unique index keep_card_addition_pending on public.keep_card_additions(purchase_id) where state='pending';
create index keep_card_addition_purchase on public.keep_card_additions(purchase_id);

create function public.keep_normalize_delivery_address(p_shipping jsonb) returns jsonb
language plpgsql immutable security invoker set search_path='' as $$
declare s jsonb;
begin
 if jsonb_typeof(p_shipping) is distinct from 'object' then raise exception 'Complete shipping address required'; end if;
 s:=jsonb_build_object(
 'name',btrim(coalesce(p_shipping->>'name','')),
 'address1',btrim(coalesce(p_shipping->>'address1','')),
 'address2',nullif(btrim(coalesce(p_shipping->>'address2','')),''),
 'city',btrim(coalesce(p_shipping->>'city','')),
 'region',upper(btrim(coalesce(p_shipping->>'region',''))),
 'postalCode',btrim(coalesce(p_shipping->>'postalCode','')),
 'country','US');
 if upper(btrim(coalesce(p_shipping->>'country',''))) not in ('US','USA','UNITED STATES','UNITED STATES OF AMERICA')
    or length(s->>'name') not between 1 and 100 or length(s->>'address1') not between 1 and 150
    or length(coalesce(s->>'address2',''))>150 or length(s->>'city') not between 1 and 100
    or (s->>'region') !~ '^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|AA|AE|AP|AS|GU|MP|PR|VI)$'
    or (s->>'postalCode') !~ '^[0-9]{5}(-[0-9]{4})?$' then raise exception 'Enter a complete US delivery address'; end if;
 return s;
end $$;
create function public.keep_update_delivery_address(p_purchase uuid,p_owner uuid,p_shipping jsonb,p_expected jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare p public.keep_purchases; f public.keep_fulfillment; s jsonb;
begin
 s:=public.keep_normalize_delivery_address(p_shipping);
 select * into p from public.keep_purchases where id=p_purchase and owner_id=p_owner for update;
 if not found or p.status<>'reserved' or p.paid_at is null or left(coalesce(p.stripe_checkout_session_id,''),8)<>'cs_live_' then raise exception 'Order is not editable';end if;
 select * into f from public.keep_fulfillment where purchase_id=p.id for update;
 if not found or f.engraving_approved or f.engraved or f.nfc_written or f.packed or f.shipped or f.issue_flag then raise exception 'Order is not editable';end if;
 if exists(select 1 from public.keep_card_additions where purchase_id=p.id and state in ('pending','review')) then raise exception 'Resolve additional card checkout first';end if;
 if p_expected is distinct from jsonb_build_object('name',f.shipping_name,'address1',f.shipping_address1,'address2',f.shipping_address2,'city',f.shipping_city,'region',f.shipping_region,'postalCode',f.shipping_postal_code,'country',f.shipping_country) then raise exception 'Shipping changed; reload the review';end if;
 update public.keep_fulfillment set shipping_name=s->>'name',shipping_address1=s->>'address1',shipping_address2=s->>'address2',shipping_city=s->>'city',shipping_region=s->>'region',shipping_postal_code=s->>'postalCode',shipping_country='US' where purchase_id=p.id;
end $$;

create function public.keep_card_addition_begin(p_purchase uuid,p_owner uuid,p_quantity integer) returns public.keep_card_additions
language plpgsql security invoker set search_path='' as $$
declare p public.keep_purchases; f public.keep_fulfillment; a public.keep_card_additions; k public.keeps;
begin
 if p_quantity is null or p_quantity not between 1 and 10 then raise exception 'Choose 1 to 10 additional cards';end if;
 select * into p from public.keep_purchases where id=p_purchase and owner_id=p_owner for update;
 if not found or p.status<>'reserved' or p.paid_at is null or p.pricing_version is distinct from '2026-12-02' or left(coalesce(p.stripe_checkout_session_id,''),8)<>'cs_live_' then raise exception 'Not an eligible purchase';end if;
 select * into f from public.keep_fulfillment where purchase_id=p.id for update;
 select * into k from public.keeps where id=p.keep_id and owner_id=p_owner;
 if f.purchase_id is null or k.id is null or k.status<>'ready' or k.published_at is null or f.engraving_approved or f.engraved or f.nfc_written or f.packed or f.shipped or f.issue_flag or f.card_count+p_quantity>10001 then raise exception 'Order not eligible for additional cards';end if;
 if exists(select 1 from public.keep_production_artwork where purchase_id=p.id and revision=k.published_at) then raise exception 'A previously approved revision must be republished';end if;
 if exists(select 1 from public.keep_tier_upgrades where purchase_id=p.id and state in ('pending','review')) or exists(select 1 from public.keep_signature_upgrades where purchase_id=p.id and state in ('pending','review')) or exists(select 1 from public.keep_card_additions where purchase_id=p.id and state='review') then raise exception 'Resolve the pending payment first';end if;
 select * into a from public.keep_card_additions where purchase_id=p.id and state='pending' for update;
 if found then if a.quantity<>p_quantity then raise exception 'Another checkout is pending';end if;return a;end if;
 insert into public.keep_card_additions(purchase_id,quantity,card_style) values(p.id,p_quantity,case when f.included_card_engraved then 'engraved' else 'classic' end) returning * into a;
 return a;
end $$;

create function public.keep_card_addition_settle(p_attempt uuid,p_session text,p_intent text,p_total integer,p_tax integer,p_shipping jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare a public.keep_card_additions; p public.keep_purchases; f public.keep_fulfillment; s jsonb;
begin
 select * into a from public.keep_card_additions where id=p_attempt;
 if not found then raise exception 'Payment attempt missing';end if;
 select * into p from public.keep_purchases where id=a.purchase_id for update;
 select * into f from public.keep_fulfillment where purchase_id=p.id for update;
 select * into a from public.keep_card_additions where id=p_attempt for update;
 if a.stripe_session_id is not null and a.stripe_session_id<>p_session then raise exception 'Payment identity changed';end if;
 if a.state='paid' or a.state='review' then return a.state;end if;
 if left(coalesce(p_session,''),8)<>'cs_live_' or left(coalesce(p.stripe_checkout_session_id,''),8)<>'cs_live_' or coalesce(p_intent,'') not like 'pi_%' or p_tax is null or p_tax<0 or p_total is null or p_total<>a.quantity*a.unit_cents+p_tax then raise exception 'Invalid payment';end if;
 s:=public.keep_normalize_delivery_address(p_shipping);
 if p.status<>'reserved' or p.paid_at is null or f.purchase_id is null or f.engraving_approved or f.engraved or f.nfc_written or f.packed or f.shipped or f.issue_flag or f.card_count+a.quantity>10001
 or f.card_count<>p.included_card_count or (a.card_style='engraved') is distinct from f.included_card_engraved
 or exists(select 1 from public.keep_tier_upgrades where purchase_id=p.id and state in ('pending','review'))
 then
  update public.keep_card_additions set state='review',stripe_session_id=p_session,stripe_payment_intent_id=p_intent,total_cents=p_total,tax_cents=p_tax where id=a.id;
  update public.keep_fulfillment set issue_flag=true where purchase_id=p.id;
  return 'review';
 end if;
 update public.keep_card_additions set state='paid',stripe_session_id=p_session,stripe_payment_intent_id=p_intent,total_cents=p_total,tax_cents=p_tax where id=a.id;
 update public.keep_purchases set included_card_count=included_card_count+a.quantity,
  extra_logo_cards=extra_logo_cards+case when a.card_style='classic' then a.quantity else 0 end,
  extra_engraved_cards=extra_engraved_cards+case when a.card_style='engraved' then a.quantity else 0 end,
  stripe_subtotal_cents=coalesce(stripe_subtotal_cents,0)+a.quantity*a.unit_cents,
  stripe_total_cents=coalesce(stripe_total_cents,0)+p_total,stripe_tax_cents=coalesce(stripe_tax_cents,0)+p_tax,updated_at=now() where id=p.id;
 update public.keep_fulfillment set card_count=card_count+a.quantity,
  extra_logo_cards=extra_logo_cards+case when a.card_style='classic' then a.quantity else 0 end,
  extra_engraved_cards=extra_engraved_cards+case when a.card_style='engraved' then a.quantity else 0 end,
  stripe_total_cents=coalesce(stripe_total_cents,0)+p_total,
  shipping_name=s->>'name',shipping_address1=s->>'address1',shipping_address2=s->>'address2',shipping_city=s->>'city',shipping_region=s->>'region',shipping_postal_code=s->>'postalCode',shipping_country='US' where purchase_id=p.id;
 return 'paid';
end $$;

-- Both guards serialize through the purchase row. Approval may not race
-- an unsettled supplementary card checkout, or a concurrent package upgrade.
create function public.keep_card_addition_hold() returns trigger
language plpgsql security definer set search_path='' as $$
declare purchase uuid;
begin
 if tg_table_name='keep_purchases' then
  purchase=old.id;
  if new.status not in ('approved','in_production','shipped') then return new;end if;
 elsif tg_table_name='keep_fulfillment' then
  purchase=old.purchase_id;
  if not(new.engraving_approved or new.engraved or new.nfc_written or new.packed or new.shipped) or new.issue_flag then return new;end if;
 else
  purchase=new.purchase_id;
  if new.state<>'pending' then return new;end if;
 end if;
 if exists(select 1 from public.keep_card_additions where purchase_id=purchase and state in ('pending','review')) then raise exception 'Resolve additional card checkout before production or package changes';end if;
 return new;
end $$;
create trigger keep_card_addition_hold_purchase before update of status on public.keep_purchases for each row execute function public.keep_card_addition_hold();
create trigger keep_card_addition_hold_fulfillment before update on public.keep_fulfillment for each row execute function public.keep_card_addition_hold();
create trigger keep_card_addition_hold_tier before insert or update of state on public.keep_tier_upgrades for each row execute function public.keep_card_addition_hold();
create trigger keep_card_addition_hold_signature before insert or update of state on public.keep_signature_upgrades for each row execute function public.keep_card_addition_hold();
revoke all on function public.keep_card_addition_hold() from public,anon,authenticated;
revoke all on function public.keep_normalize_delivery_address(jsonb),public.keep_update_delivery_address(uuid,uuid,jsonb,jsonb),public.keep_card_addition_begin(uuid,uuid,integer),public.keep_card_addition_settle(uuid,text,text,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.keep_normalize_delivery_address(jsonb),public.keep_update_delivery_address(uuid,uuid,jsonb,jsonb),public.keep_card_addition_begin(uuid,uuid,integer),public.keep_card_addition_settle(uuid,text,text,integer,integer,jsonb) to service_role;
