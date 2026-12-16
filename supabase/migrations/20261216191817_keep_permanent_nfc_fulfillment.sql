-- NFC playback attestation is not retroactive: previously verified/shipped
-- rows and all existing permanent credentials remain unchanged.
alter table public.keep_fulfillment
  add column if not exists nfc_playback_confirmed_at timestamptz;

-- Owner status and delivery remain available through keep_purchases
-- and keep-production. The raw fulfillment table contains private write URLs.
alter policy "owner sees own card details" on public.keep_fulfillment using (false);

create or replace function public.keep_admin_fulfillment_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  p public.keep_purchases%rowtype;
  k public.keeps%rowtype;
  progress_changes integer;
  expected_url text;
  rework boolean;
  ndef_bytes integer;
begin
  -- The trusted commerce service still manages payment, approval, refunds and upgrades.
  -- End-user RLS already restricts writes to administrators.
  if auth.uid() is null or not public.keep_is_admin() then
    return new;
  end if;
  if new.engraving_approved is distinct from old.engraving_approved then
    raise exception 'Creator approval is recorded by Keep, not by the fulfillment dashboard.';
  end if;
  if new.purchase_id is distinct from old.purchase_id or new.card_count is distinct from old.card_count
     or new.package_tier is distinct from old.package_tier
     or new.extra_logo_cards is distinct from old.extra_logo_cards
     or new.extra_engraved_cards is distinct from old.extra_engraved_cards
     or new.included_card_engraved is distinct from old.included_card_engraved then
    raise exception 'Verified order quantities and package cannot be changed in fulfillment.';
  end if;
  progress_changes := (new.artwork_revision is distinct from old.artwork_revision or new.artwork_reviewed_at is distinct from old.artwork_reviewed_at)::integer
    + (new.engraved is distinct from old.engraved)::integer
    + (new.card_quality_checked is distinct from old.card_quality_checked)::integer
    + (new.nfc_written is distinct from old.nfc_written)::integer
    + (new.nfc_tested is distinct from old.nfc_tested)::integer
    + (new.packed is distinct from old.packed)::integer
    + (new.shipped is distinct from old.shipped)::integer;
  if old.shipped and (progress_changes > 0 or
    (new.shipping_name,new.shipping_address1,new.shipping_address2,new.shipping_city,new.shipping_region,new.shipping_postal_code,new.shipping_country,new.card_url)
    is distinct from
    (old.shipping_name,old.shipping_address1,old.shipping_address2,old.shipping_city,old.shipping_region,old.shipping_postal_code,old.shipping_country,old.card_url)) then
    raise exception 'A shipped order cannot be reopened or its shipping address changed.';
  end if;
  if old.shipped and (nullif(btrim(new.shipping_carrier),'') is null or nullif(btrim(new.tracking_number),'') is null) then
    raise exception 'A shipped order must retain its carrier and tracking number.';
  end if;
  -- The NFC readback is an explicit operator attestation; the server
  -- validates the readback URL and stamps the event, not the supplied time.
  if new.nfc_playback_confirmed_at is distinct from old.nfc_playback_confirmed_at
     and new.nfc_tested is not distinct from old.nfc_tested then
    raise exception 'Confirm playback while passing the NFC test.';
  end if;
  if progress_changes = 0 then
    if not old.nfc_written and new.card_url is distinct from old.card_url then
      raise exception 'Record the Permanent NFC Link at the programming step.';
    end if;
    if old.nfc_written and new.card_url is distinct from old.card_url then
      raise exception 'The verified NFC link cannot be edited after programming.';
    end if;
    return new;
  end if;
  select * into p from public.keep_purchases where id=old.purchase_id for update;
  if not found or p.paid_at is null or p.status not in ('approved','in_production') or not old.engraving_approved then
    raise exception 'Wait for verified payment and creator approval before production.';
  end if;
  rework := old.issue_flag and new.issue_flag and not new.shipped
    and new.artwork_revision is null and new.artwork_reviewed_at is null
    and not (new.engraved or new.card_quality_checked or new.nfc_written or new.nfc_tested or new.packed);
  if rework then
    new.nfc_playback_confirmed_at := null;
    return new;
  end if;
  if old.issue_flag or new.issue_flag then raise exception 'Resolve the hold before advancing production.'; end if;
  if progress_changes <> 1 then raise exception 'Complete one fulfillment step at a time.'; end if;
  select * into k from public.keeps where id=p.keep_id and status='ready' and published_at is not null for share;
  if not found then raise exception 'A published Keep is required for production.'; end if;
  expected_url := 'https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app/recipient?keep=' || k.recipient_token::text;
  if new.artwork_revision is distinct from old.artwork_revision or new.artwork_reviewed_at is distinct from old.artwork_reviewed_at then
    if new.artwork_revision is distinct from k.published_at or new.artwork_reviewed_at is null then
      raise exception 'Review the latest published artwork before engraving.';
    end if;
    if old.engraved and old.artwork_revision is distinct from new.artwork_revision then
      raise exception 'Artwork changed after engraving. Put the order on hold and restart production checks.';
    end if;
    new.artwork_reviewed_at := now();
  else
    if old.artwork_reviewed_at is null or old.artwork_revision is distinct from k.published_at then
      raise exception 'Review the current published artwork first.';
    end if;
    if new.engraved is distinct from old.engraved and not new.engraved then raise exception 'Use the hold and restart controls for rework.'; end if;
    if new.card_quality_checked is distinct from old.card_quality_checked and (not old.engraved or not new.card_quality_checked) then raise exception 'Engrave the cards before passing inspection.'; end if;
    if new.nfc_written is distinct from old.nfc_written and (not old.card_quality_checked or not new.nfc_written or new.card_url is distinct from expected_url) then raise exception 'Pass engraving inspection and program the correct Keep link first.'; end if;
    if (new.nfc_written is distinct from old.nfc_written or new.nfc_tested is distinct from old.nfc_tested) then
      -- Canonical UUID and HTTPS prefix, short URI record (D1 01 len 55
      -- prefix-code) plus Type 2 message tag, length and terminator.
      ndef_bytes := octet_length(substring(expected_url from 9)) + 5;
      if new.card_url is distinct from expected_url or k.recipient_token is null
         or ndef_bytes + 3 > 137 then
        raise exception 'Use this published Keep’s NFC-compatible Permanent NFC Link.';
      end if;
    end if;
    if new.nfc_tested is distinct from old.nfc_tested then
      if not old.nfc_written or not new.nfc_tested or new.nfc_playback_confirmed_at is null
         or new.nfc_playback_confirmed_at is not distinct from old.nfc_playback_confirmed_at then
        raise exception 'Tap every programmed card, verify the correct film plays, and confirm NFC playback.';
      end if;
      new.nfc_playback_confirmed_at := now();
    end if;
    if new.packed is distinct from old.packed and (not old.nfc_tested or not new.packed) then raise exception 'Pass NFC testing before packing.'; end if;
    if new.shipped is distinct from old.shipped then
      if not new.shipped or not old.packed or not old.nfc_tested or not old.nfc_written or not old.card_quality_checked or not old.engraved or new.card_url is distinct from expected_url then
        raise exception 'Complete all quality checks and packing before shipping.';
      end if;
      if nullif(btrim(new.shipping_name),'') is null or nullif(btrim(new.shipping_address1),'') is null or nullif(btrim(new.shipping_city),'') is null
         or nullif(btrim(new.shipping_postal_code),'') is null or nullif(btrim(new.shipping_country),'') is null
         or (lower(btrim(new.shipping_country)) in ('us','usa','united states','united states of america','ca','canada') and nullif(btrim(new.shipping_region),'') is null)
         or new.parcel_weight_oz is null or new.parcel_length_in is null or new.parcel_width_in is null or new.parcel_height_in is null
         or nullif(btrim(new.shipping_carrier),'') is null or nullif(btrim(new.tracking_number),'') is null then
        raise exception 'Save the shipping address, packed parcel measurements, carrier and tracking number first.';
      end if;
      update public.keep_purchases set status='shipped',shipped_at=now() where id=p.id;
    elsif new.engraved and p.status='approved' then
      update public.keep_purchases set status='in_production' where id=p.id;
    end if;
  end if;
  if new.nfc_written and new.card_url is distinct from expected_url then raise exception 'The NFC link must match the published Keep.'; end if;
  return new;
end;
$$;
revoke execute on function public.keep_admin_fulfillment_guard() from public, anon, authenticated;
