// Separate upgrade-only endpoint. Never a second base order.
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { UPGRADE_CENTS, settledUpgrade, canUpgrade } from "./rules.ts";
const settings = (key: string) => Deno.env.get(key) ?? "";
const secret = settings("STRIPE_SECRET_KEY");
const webhookSecret = settings("STRIPE_SIGNATURE_UPGRADE_WEBHOOK_SECRET");
const upgradePrice = settings("STRIPE_PRICE_SIGNATURE_UPGRADE");
const stripe = secret ? new Stripe(secret, { httpClient: Stripe.createFetchHttpClient() }) : null;
const admin = createClient(settings("SUPABASE_URL"), settings("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const site = (settings("KEEP_SITE_URL") || "https://keep-v1.vercel.app").replace(/\/$/, "");
const origins = new Set([site, "http://localhost:5173"]);
const enabled = !!(stripe && webhookSecret && upgradePrice && settings("KEEP_STRIPE_CHECKOUT_ENABLED") === "true" &&
  settings("KEEP_SIGNATURE_UPGRADE_ENABLED") === "true" && settings("KEEP_STRIPE_TAX_VERIFIED") === "true" &&
  (/^[sr]k_test_/.test(secret) || (/^[sr]k_live_/.test(secret) && settings("KEEP_ALLOW_LIVE_STRIPE_CHARGES") === "true")));
const uuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const headers = (req: Request) => ({ "Access-Control-Allow-Origin": origins.has(req.headers.get("origin") ?? "") ? req.headers.get("origin")! : site, "Access-Control-Allow-Headers": "authorization,apikey,content-type,stripe-signature", "Access-Control-Allow-Methods": "POST,OPTIONS", "Cache-Control": "no-store", "Vary": "Origin" });
const reply = (req: Request, data: unknown, status=200) => Response.json(data, { status, headers: headers(req) });
type Order = { id: string; owner_id: string; keep_id: string; status: string; package_tier: string; stripe_checkout_session_id: string; stripe_payment_intent_id: string; paid_at: string; basic_engraving_upgrade: boolean };
type Attempt = { purchase_id: string; attempt_id: string; state: string; stripe_session_id: string | null; created_at: string };
async function purchase(owner: string, keep: string) {
  const { data, error } = await admin.from("keep_purchases").select("id,owner_id,keep_id,status,package_tier,stripe_checkout_session_id,stripe_payment_intent_id,paid_at,basic_engraving_upgrade")
    .eq("owner_id", owner).eq("keep_id", keep).not("stripe_checkout_session_id", "is", null).maybeSingle();
  if (error) throw error;
  return data as Order | null;
}
async function attemptFor(id: string) {
  const { data, error } = await admin.from("keep_signature_upgrades").select("*").eq("purchase_id", id).maybeSingle();
  if (error) throw error;
  return data as Attempt | null;
}
async function rpc(name: string, params: Record<string, unknown>) {
  const { data, error } = await admin.rpc(name, params);
  if (error) throw error;
  return data;
}
function status(order: Order | null, attempt: Attempt | null) {
  const tier = order && !!order.paid_at && ["paid","reserved","approved","in_production","shipped"].includes(order.status) &&
    (order.package_tier === "basic" || order.package_tier === "signature") ? order.package_tier : null;
  return { tier, amountCents: UPGRADE_CENTS, available: enabled && !!order && canUpgrade(order) && !["review", "paid"].includes(attempt?.state ?? ""), pending: attempt?.state === "pending" };
}
async function reconcile(sessionId: string) {
  if (!stripe) throw new Error("Stripe unavailable");
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const meta = session.metadata ?? {};
  if (meta.keep_action !== "signature_upgrade" || !uuid(meta.purchase_id) || !uuid(meta.attempt_id)) return;
  const attempt = await attemptFor(meta.purchase_id);
  if (!attempt || attempt.attempt_id !== meta.attempt_id || (attempt.stripe_session_id && attempt.stripe_session_id !== session.id)) {
    if (session.status === "expired" && session.payment_status !== "paid") return;
    throw new Error("Upgrade reconciliation mismatch");
  }
  if (session.status === "expired") {
    await rpc("keep_signature_upgrade_expire", { p_purchase: meta.purchase_id, p_attempt: meta.attempt_id, p_session: session.id });
    return;
  }
  if (session.payment_status !== "paid") return;
  const lines = await stripe.checkout.sessions.listLineItems(session.id, { limit: 2 });
  if (!settledUpgrade(session, lines.data, meta, upgradePrice) || lines.has_more) throw new Error("Upgrade amount or item mismatch");
  const paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  if (!paymentIntent) throw new Error("Missing upgrade payment");
  await rpc("keep_signature_upgrade_settle", { p_purchase: meta.purchase_id, p_attempt: meta.attempt_id, p_session: session.id,
    p_intent: paymentIntent, p_total: session.amount_total, p_tax: session.total_details?.amount_tax ?? 0 });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: headers(req) });
  if (req.method !== "POST") return reply(req, { error: "Method not allowed" }, 405);
  try {
    if (req.headers.has("stripe-signature")) {
      if (!stripe || !webhookSecret) return reply(req, { error: "Webhook unavailable" }, 503);
      const raw = await req.text();
      if (raw.length > 500_000) return reply(req, { error: "Request too large" }, 413);
      let event: Stripe.Event;
      try { event = await stripe.webhooks.constructEventAsync(raw, req.headers.get("stripe-signature")!, webhookSecret); }
      catch { return reply(req, { error: "Invalid webhook signature" }, 400); }
      if (["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.expired", "checkout.session.async_payment_failed"].includes(event.type))
        await reconcile((event.data.object as Stripe.Checkout.Session).id);
      if (event.type === "charge.refunded" || event.type === "charge.dispute.created") {
        const object = event.data.object as { payment_intent?: string | {id: string} };
        const intent = typeof object.payment_intent === "string" ? object.payment_intent : object.payment_intent?.id;
        if (intent) await rpc("keep_signature_upgrade_flag", { p_intent: intent });
      }
      return reply(req, { received: true });
    }
    const origin = req.headers.get("origin");
    if (origin && !origins.has(origin)) return reply(req, { error: "Invalid origin" }, 403);
    const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply(req, { error: "Please sign in." }, 401);
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return reply(req, { error: "Please sign in." }, 401);
    const body = await req.json();
    if (!uuid(body.keepId) || !["status", "start", "cancel"].includes(body.action)) return reply(req, { error: "Invalid upgrade request" }, 400);
    let order = await purchase(user.id, body.keepId);
    let attempt = order ? await attemptFor(order.id) : null;
    if (order && attempt?.state === "pending" && attempt.stripe_session_id && stripe) {
      if (body.action === "cancel") {
        const current = await stripe.checkout.sessions.retrieve(attempt.stripe_session_id);
        if (current.status === "open") {
          try { await stripe.checkout.sessions.expire(current.id); } catch { /* Reconcile a racing successful payment. */ }
        }
      }
      await reconcile(attempt.stripe_session_id);
      order = await purchase(user.id, body.keepId);
      attempt = order ? await attemptFor(order.id) : null;
    }
    if (body.action !== "start") return reply(req, status(order, attempt));
    if (order?.package_tier === "signature") return reply(req, status(order, attempt));
    if (!enabled || !stripe || !order || !canUpgrade(order)) return reply(req, { error: "This order is not eligible for a Signature upgrade." }, 409);
    // All money and identity are server-authoritative. Reuse the original
    // verified checkout Customer; Stripe may autofill a consented saved card.
    const original = await stripe.checkout.sessions.retrieve(order.stripe_checkout_session_id);
    if (original.payment_status !== "paid" || original.currency !== "usd" || original.mode !== "payment" ||
        (typeof original.payment_intent === "string" ? original.payment_intent : original.payment_intent?.id) !== order.stripe_payment_intent_id)
      return reply(req, { error: "Your original payment could not be verified." }, 409);
    const originalPayment = await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id, { expand: ["latest_charge"] });
    const originalCharge = originalPayment.latest_charge;
    if (originalPayment.status !== "succeeded" || !originalCharge || typeof originalCharge === "string" || originalCharge.amount_refunded > 0 || originalCharge.disputed)
      return reply(req, { error: "Your original payment is no longer eligible for an upgrade." }, 409);
    const customer = typeof original.customer === "string" ? original.customer : original.customer?.id;
    if (!customer) return reply(req, { error: "Your original payment is missing a customer record. Please contact Keep support." }, 409);
    const price = await stripe.prices.retrieve(upgradePrice);
    if (!price.active || price.currency !== "usd" || price.unit_amount !== UPGRADE_CENTS || price.type !== "one_time" || price.tax_behavior !== "exclusive")
      return reply(req, { error: "The Signature upgrade price isn't configured." }, 503);
    attempt = await rpc("keep_signature_upgrade_begin", { p_purchase: order.id, p_owner: user.id }) as Attempt;
    if (attempt.state !== "pending") return reply(req, { error: "This order already has a verified or pending upgrade requiring review." }, 409);
    if (attempt.stripe_session_id) {
      const existing = await stripe.checkout.sessions.retrieve(attempt.stripe_session_id);
      if (existing.status === "open" && existing.url) return reply(req, { ...status(order, attempt), url: existing.url });
      await reconcile(existing.id);
      const refreshed = await purchase(user.id, body.keepId);
      return reply(req, status(refreshed, await attemptFor(order.id)));
    }
    // If a request died before storing the Stripe ID, the same immutable
    // attempt key recovers the exact session. Never retry after Stripe's
    // idempotency window when a charge could have been initiated.
    if (Date.now() - Date.parse(attempt.created_at) > 23 * 3600000)
      return reply(req, { error: "Your earlier upgrade needs review before we can safely retry. Contact Keep support." }, 409);
    const back = site + "/?edit=" + encodeURIComponent(order.keep_id) + "&final=1";
    const metadata = { keep_action: "signature_upgrade", purchase_id: order.id, attempt_id: attempt.attempt_id, keep_id: order.keep_id };
    const checkout = await stripe.checkout.sessions.create({
      mode: "payment", customer, line_items: [{ price: upgradePrice, quantity: 1 }], automatic_tax: { enabled: true },
      billing_address_collection: "required", customer_update: { address: "auto" },
      success_url: back, cancel_url: back, metadata, payment_intent_data: { metadata },
      integration_identifier: "keep-signature-upgrade-qfvxkzra",
    }, { idempotencyKey: "keep-signature-upgrade-" + attempt.attempt_id });
    await rpc("keep_signature_upgrade_attach", { p_purchase: order.id, p_attempt: attempt.attempt_id, p_session: checkout.id });
    if (!checkout.url) return reply(req, { error: "Secure payment could not be opened." }, 503);
    return reply(req, { ...status(order, attempt), url: checkout.url });
  } catch {
    // No Stripe API keys, card details or purchaser identifiers in logs.
    return reply(req, { error: "We couldn't verify or open this upgrade. Your existing Keep is safe; please try again." }, 503);
  }
});
