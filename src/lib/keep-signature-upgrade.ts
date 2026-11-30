import { activeKeepSession } from "@/lib/keep-cloud";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";

export type SignatureUpgradeStatus = {
  tier: "basic" | "signature" | null;
  available: boolean;
  pending?: boolean;
  amountCents: number;
};
export async function signatureUpgradeRequest(keepId: string, action: "status" | "start" | "cancel", signal?: AbortSignal) {
  const session = await activeKeepSession();
  if (!session) throw new Error("Sign in to your Keep account.");
  return keepCommerceRequest<SignatureUpgradeStatus & { url?: string }>("/functions/v1/keep-signature-upgrade", session, {
    method: "POST", body: JSON.stringify({ action, keepId }), signal: signal ?? null,
  });
}
export function secureUpgradeUrl(value: unknown): string {
  if (typeof value !== "string") throw new Error("Secure payment could not be opened.");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com" || url.port || url.username || url.password)
    throw new Error("Secure payment could not be opened.");
  return url.href;
}
