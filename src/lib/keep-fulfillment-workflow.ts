import { activeOrderStatuses, type Fulfillment, type Purchase } from "./keep-commerce-client";

export type PublishedKeep = { recipient_token: string; published_at: string };
export type OrderStage = "inactive" | "waiting" | "hold" | "artwork" | "engrave" | "quality" | "program" | "test" | "pack" | "ship" | "shipped";

export const stageLabels: Record<OrderStage, string> = {
  inactive: "Inactive", waiting: "Awaiting creator approval", hold: "On hold",
  artwork: "Review artwork", engrave: "Engrave cards", quality: "Inspect engraving",
  program: "Program NFC", test: "Test NFC", pack: "Pack order", ship: "Ready to ship", shipped: "Shipped",
};
export const productionStages = ["artwork","engrave","quality","program","test","pack","ship"] as const;
export const stageActions = {
  engrave: { field:"engraved", label:"Confirm cards engraved", instruction:"Engrave the approved SVG variants in the quantities shown. Confirm all cards are engraved before continuing." },
  quality: { field:"card_quality_checked", label:"Pass engraving inspection", instruction:"Inspect every card against the approved artwork: correct text, logo, count, alignment and legibility; no scratches, discoloration or damaged edges. If anything fails, put the order on hold." },
  program: { field:"nfc_written", label:"Confirm NFC programmed", instruction:"Write the permanent NFC card credential to every card. Do not share it with customers. Do not link to a draft or the admin dashboard." },
  test: { field:"nfc_tested", label:"Pass NFC test", instruction:"Tap each card with an NFC-enabled phone. Verify the correct recipient's published Keep opens and its media plays. Do not rely on one card from a multi-card order." },
  pack: { field:"packed", label:"Confirm packed", instruction:"Count all cards, protect the finish, include the intended inserts, and seal the shipping box. Measure and weigh the finished parcel." },
} as const;

export type StageFulfillment = Pick<Fulfillment, "shipped" | "issue_flag" | "engraving_approved" | "artwork_reviewed_at" | "artwork_revision" | "engraved" | "card_quality_checked" | "nfc_written" | "nfc_tested" | "packed">;

export function orderStage(row: StageFulfillment, purchase?: Pick<Purchase, "paid_at" | "status">, keep?: PublishedKeep): OrderStage {
  if (!purchase || !purchase.paid_at || !activeOrderStatuses.has(purchase.status)) return "inactive";
  if (row.shipped) return "shipped";
  if (row.issue_flag) return "hold";
  if (!keep?.recipient_token || !keep.published_at || !row.engraving_approved || !["approved","in_production"].includes(purchase.status)) return "waiting";
  if (!row.artwork_reviewed_at || !row.artwork_revision || row.artwork_revision!==keep.published_at) return "artwork";
  if (!row.engraved) return "engrave";
  if (!row.card_quality_checked) return "quality";
  if (!row.nfc_written) return "program";
  if (!row.nfc_tested) return "test";
  if (!row.packed) return "pack";
  return "ship";
}

export function addressComplete(row: Fulfillment) {
  return [row.shipping_name,row.shipping_address1,row.shipping_city,row.shipping_postal_code,row.shipping_country].every(v=>!!v?.trim())
      && (!["us","usa","united states","united states of america","ca","canada"].includes(row.shipping_country?.trim().toLowerCase() ?? "") || !!row.shipping_region?.trim());
}

export function parcelComplete(row: Fulfillment) {
  return [row.parcel_weight_oz,row.parcel_length_in,row.parcel_width_in,row.parcel_height_in].every(v=>typeof v==="number" && Number.isFinite(v) && v>0);
}

export function shipmentComplete(row: Fulfillment) {
  return addressComplete(row) && parcelComplete(row) && !!row.shipping_carrier?.trim() && !!row.tracking_number?.trim();
}

export function pirateShipEligible(row: Fulfillment, stage: OrderStage) {
  return stage==="ship" && addressComplete(row) && parcelComplete(row) && !row.tracking_number?.trim();
}

// Only label-address fields; never export private viewing links, customer email or notes.
export const shippingCsvHeadings = ["Name","Address Line 1","Address Line 2","City","State","ZIP","Country","Order ID"];
export function shippingCsvRow(row: Fulfillment) {
  return [row.shipping_name,row.shipping_address1,row.shipping_address2,row.shipping_city,row.shipping_region,row.shipping_postal_code,row.shipping_country,row.order_reference];
}
