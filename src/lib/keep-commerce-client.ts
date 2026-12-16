import { activeKeepSession, type KeepSession } from "@/lib/keep-cloud";

import { activeKeepAdminSession } from "@/lib/keep-admin-auth";

const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
export const activeOrderStatuses = new Set(["paid", "reserved", "approved", "in_production", "shipped"]);

export type Purchase = {
  id: string;
  shopify_order_id: string;
  purchaser_email: string;
  keep_id: string | null;
  status: string;
  paid_at: string | null;
  basic_engraving_upgrade?: boolean;
  package_tier?: string | null;
  stripe_total_cents?: number | null;
  stripe_checkout_session_id?: string | null;
  created_at: string;
};

export type Fulfillment = {
  purchase_id: string;
  order_reference: string;
  package_tier: "basic" | "signature" | "deluxe";
  card_count: number;
  voice_count?: number; extra_logo_cards?: number; extra_engraved_cards?: number;
  engraving_required?: boolean; included_card_engraved?: boolean; stripe_total_cents?: number | null;
  engraving_1: string; engraving_2: string;
  recipient_name: string | null;
  shipping_name: string | null;
  shipping_email: string | null;
  shipping_address1: string | null;
  shipping_address2: string | null;
  shipping_city: string | null;
  shipping_region: string | null;
  shipping_postal_code: string | null;
  shipping_country: string | null;
  engraving_approved: boolean;
  approved_revision?: string | null;
  artwork_reviewed_at?: string | null; artwork_revision?: string | null;
  card_quality_checked?: boolean;
  parcel_weight_oz?: number | null; parcel_length_in?: number | null;
  parcel_width_in?: number | null; parcel_height_in?: number | null;
  engraved: boolean; nfc_written: boolean; nfc_tested: boolean; nfc_playback_confirmed_at?: string | null;
  packed: boolean; shipped: boolean; issue_flag: boolean;
  shipping_carrier: string | null; tracking_number: string | null;
  card_url: string | null;
  admin_notes: string;
  updated_at: string;
  created_at: string;
};

export type SupportTicket = {
  id: string; owner_id: string | null;
  keep_id?: string | null; source?: 'app' | 'website' | 'email'; email_handoff_at?: string | null;
  contact_name?: string; contact_email?: string; last_message_at?: string; last_sender?: 'customer' | 'support';
  purchase_id: string | null;
  subject: string; description: string;
  status: "open" | "in_progress" | "resolved";
  priority: "normal" | "urgent";
  admin_notes: string;
  created_at: string;
};

export async function keepCommerceRequest<T>(
  path: string,
  session: KeepSession,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(endpoint + path, {
    ...options,
    headers: {
      apikey: publicKey,
      Authorization: "Bearer " + session.access_token,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  if (!response.ok) {
    let message = "Request failed";
    try {
      const error = await response.json();
      message = error.message || error.error_description || error.error || message;
    } catch { /* Keep the fallback error. */ }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function currentKeepUser(): Promise<KeepSession | null> {
  return activeKeepSession();
}

export const claimAndListPurchases = listOwnPurchases;

export async function isKeepAdmin(session: KeepSession): Promise<boolean> {
  return keepCommerceRequest<boolean>("/rest/v1/rpc/keep_is_admin", session, {
    method: "POST", body: "{}",
  });
}

export type AdminDirectorySection = "customers" | "keeps" | "drafts" | "contributors" | "cards" | "renders" | "media" | "interviews" | "activity";
export type AdminDirectoryPage = { total: number; rows: Record<string, string | number | boolean | null>[] };

export async function listAdminDirectory(section: AdminDirectorySection, offset: number, search: string): Promise<AdminDirectoryPage> {
  const session = await activeKeepAdminSession();
  if (!session) throw new Error("Please sign in again.");
  return keepCommerceRequest<AdminDirectoryPage>("/rest/v1/rpc/keep_admin_overview", session, {
    method: "POST", body: JSON.stringify({ p_section: section, p_offset: offset, p_search: search }),
  });
}

/** Strictly owned purchases even when the signed-in user is also an operator. */
export async function listOwnPurchases(session: KeepSession): Promise<Purchase[]> {
  await keepCommerceRequest<number>("/rest/v1/rpc/keep_claim_purchases", session, { method: "POST", body: "{}" });
  return keepCommerceRequest<Purchase[]>(
    "/rest/v1/keep_purchases?select=id,shopify_order_id,purchaser_email,keep_id,status,paid_at,created_at,basic_engraving_upgrade,package_tier,stripe_total_cents,stripe_checkout_session_id&owner_id=eq." +
    encodeURIComponent(session.user.id) + "&order=created_at.desc", session,
  );
}
