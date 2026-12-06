import {
  activeOrderStatuses,
  isKeepAdmin,
  keepCommerceRequest,
  type Fulfillment,
  type Purchase,
} from "./keep-commerce-client";
import type { KeepSession } from "./keep-cloud";
import { savedEngravingDesign, type EngravingDesign, type Artwork } from "./keep-engraving-svg";
import { activeTier } from "./keep-tier-limits";
import type { KeepOrderSelection } from "./keep-pricing";

export type OrderArtwork = {
  orderReference: string;
  revision: string;
  designs: { design: EngravingDesign; quantity: number; artwork?: Artwork }[];
};

export function cardQuantities(purchase: Purchase, row: Fulfillment) {
  if (
    purchase.id !== row.purchase_id ||
    !activeOrderStatuses.has(purchase.status) ||
    !purchase.paid_at
  )
    throw new Error("Only verified paid orders can generate production artwork.");
  const tier = purchase.package_tier ?? row.package_tier;
  if (tier !== row.package_tier || !["basic", "signature", "deluxe"].includes(tier))
    throw new Error(
      "Order package details do not agree. Refresh and reconcile payment before engraving.",
    );
  const total = row.card_count;
  if (!Number.isInteger(total) || total < 1)
    throw new Error("Invalid card quantity. Review the order.");
  const engravedMain = tier !== "basic" || purchase.basic_engraving_upgrade === true;
  // Existing orders may contain a mix of logo-only and engraved extra cards.
  // Use verified fulfillment quantities, not the creator's editable preferences.
  if (row.included_card_engraved != null && row.included_card_engraved !== engravedMain)
    throw new Error("Card engraving entitlement needs review. Refresh and reconcile the order.");
  let extraEngraved = row.extra_engraved_cards;
  let extraLogo = row.extra_logo_cards;
  if (extraEngraved == null && extraLogo == null) {
    extraEngraved = engravedMain ? total - 1 : 0;
    extraLogo = engravedMain ? 0 : total - 1;
  }
  extraEngraved ??= 0;
  extraLogo ??= 0;
  if (
    ![extraEngraved, extraLogo].every((n) => Number.isInteger(n) && n >= 0) ||
    extraEngraved + extraLogo !== total - 1
  )
    throw new Error(
      "Card quantities do not match the verified order. Review fulfillment before engraving.",
    );
  if (!engravedMain && extraEngraved > 0)
    throw new Error(
      "Basic order has unverified personalized cards. Review the paid upgrade first.",
    );
  return {
    signature: (engravedMain ? 1 : 0) + extraEngraved,
    basic: (engravedMain ? 0 : 1) + extraLogo,
  };
}

/** Re-read the paid order and published artwork, not drafts or editable admin notes. */
export async function loadOrderArtwork(
  purchaseId: string,
  session: KeepSession,
): Promise<OrderArtwork> {
  const filter = encodeURIComponent(purchaseId);
  const [[purchase], [row]] = await Promise.all([
    keepCommerceRequest<Purchase[]>(
      "/rest/v1/keep_purchases?select=id,keep_id,status,paid_at,package_tier,basic_engraving_upgrade&id=eq." +
        filter +
        "&limit=1",
      session,
      { cache: "no-store" },
    ),
    keepCommerceRequest<Fulfillment[]>(
      "/rest/v1/keep_fulfillment?select=*&purchase_id=eq." + filter + "&limit=1",
      session,
      { cache: "no-store" },
    ),
  ]);
  if (!purchase || !row) throw new Error("Order not found. Refresh the dashboard.");
  const quantities = cardQuantities(purchase, row);
  if (row.issue_flag)
    throw new Error("This order has been flagged for review. Resolve the issue before engraving.");
  if (row.card_count > 1 && row.engraving_2?.trim())
    throw new Error(
      "This legacy order has a separately authored second card. Review its artwork manually before engraving.",
    );
  if (!purchase.keep_id) throw new Error("Waiting for the creator to finish and save their Keep.");
  if (row.approved_revision) {
    const [snapshot] = await keepCommerceRequest<{ revision: string; keep_id: string; artworks: OrderArtwork["designs"] }[]>(
      "/rest/v1/keep_production_artwork?select=revision,keep_id,artworks&purchase_id=eq." +
      filter + "&revision=eq." + encodeURIComponent(row.approved_revision), session, {cache:"no-store"});
    if (!snapshot || snapshot.keep_id !== purchase.keep_id || !snapshot.artworks.every(d=>!!d.artwork?.svg) ||
      snapshot.artworks.reduce((sum,d)=>sum+d.quantity,0)!==row.card_count)
      throw new Error("Approved artwork is missing. Put the order on hold and contact support.");
    return {orderReference:row.order_reference,revision:snapshot.revision,designs:snapshot.artworks};
  }
  if (row.engraving_approved) throw new Error("This order has no approved artwork snapshot. Contact support before engraving.");
  const [keep] = await keepCommerceRequest<
    { id: string; published_at: string; published_project: unknown }[]
  >(
    "/rest/v1/keeps?select=id,published_at,published_project&id=eq." +
      encodeURIComponent(purchase.keep_id) +
      "&status=eq.ready&published_at=not.is.null&limit=1",
    session,
    { cache: "no-store" },
  );
  if (!keep?.published_at || !keep.published_project || keep.id !== purchase.keep_id)
    throw new Error("Waiting for the creator to finish and save their Keep.");
  const designs: OrderArtwork["designs"] = [];
  if (quantities.basic)
    designs.push({
      design: savedEngravingDesign(keep.published_project, "basic"),
      quantity: quantities.basic,
    });
  if (quantities.signature)
    designs.push({
      design: savedEngravingDesign(keep.published_project, "signature"),
      quantity: quantities.signature,
    });
  return { orderReference: row.order_reference, revision: keep.published_at, designs };
}

export const sameOrderArtwork = (a: OrderArtwork, b: OrderArtwork) =>
  JSON.stringify(a) === JSON.stringify(b);

/** A separate read-only commissioning export. Never creates or changes an order,
 * approves artwork, or changes paid production entitlements. Only the saved
 * card fields are fetched, not the contents of the private film. */
export type PracticeArtwork = {
  keepId: string;
  revision: string;
  design: EngravingDesign;
};

export async function loadPracticeArtwork(
  keepId: string,
  session: KeepSession,
): Promise<PracticeArtwork> {
  if (await isKeepAdmin(session) !== true)
    throw new Error("Only authorized administrators can prepare a test engraving.");
  const [keep] = await keepCommerceRequest<
    ({ id: string; published_at: string; keepOrder?: KeepOrderSelection | null } & Record<string, unknown>)[]
  >(
    "/rest/v1/keeps?select=id,published_at," +
      "cardEngraving:published_project->cardEngraving," +
      "cardEngravingLayout:published_project->cardEngravingLayout," +
      "openingMessage:published_project->openingMessage," +
      "engraveOpeningMessage:published_project->engraveOpeningMessage," +
      "keepOrder:published_project->keepOrder&id=eq." +
      encodeURIComponent(keepId) +
      "&status=eq.ready&published_at=not.is.null&published_project=not.is.null&limit=1",
    session,
    { cache: "no-store" },
  );
  if (!keep?.published_at || keep.id !== keepId)
    throw new Error("This Keep does not have a published card design yet.");
  // Match KeepEditorCardPreview, including legacy Keeps with no active tier.
  const variant = activeTier(keep.keepOrder ?? undefined) === "basic" ? "basic" : "signature";
  return {
    keepId,
    revision: keep.published_at,
    design: savedEngravingDesign(keep, variant),
  };
}

export const samePracticeArtwork = (a: PracticeArtwork, b: PracticeArtwork) =>
  JSON.stringify(a) === JSON.stringify(b);
