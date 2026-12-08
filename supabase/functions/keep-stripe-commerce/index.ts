import { createCardAdditionHandlers } from "./card-additions.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";

/**
 * KEEP Stripe commerce endpoint.
 * POST {action:"checkout", tier, voiceCount, extraCards, extraCardStyle, engravingUpgrade}
 * POST {action:"status", sessionId} with the purchaser's Supabase JWT
 * Stripe webhooks are authenticated using their raw-body Stripe-Signature header.
 *
 * No successful response or checkout redirect grants an entitlement. Only a
 * paid session independently retrieved and reconciled against Stripe prices does.
 */
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const LEGACY_STRIPE_WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
// Fail closed. Test purchases require an explicit opt-in and a Stripe test-mode key.
// Live customer collection additionally requires a separate production enable flag.
const CATALOG_VERSION = "2026-12-02";
const CHECKOUT_ENABLED = Deno.env.get("KEEP_STRIPE_CHECKOUT_ENABLED") === "true";
const ALLOW_LIVE_CHARGES = Deno.env.get("KEEP_ALLOW_LIVE_STRIPE_CHARGES") === "true";
const SITE_URL = "https://app.mykeepcard.com";
// Canonical storefront URL; keep legacy origins permitted during migration.
const MARKETING_URL = "https://mykeepcard.com/shop";
const marketingOrigin = (() => {
  try { const parsed = new URL(MARKETING_URL); return parsed.protocol === "https:" ? parsed.origin : ""; }
  catch { return ""; }
})();
const allow = new Set([SITE_URL, "https://keep-v1.vercel.app", "https://keep-official-review-nov9.candypesto.chatgpt.site", "https://keep-v1-keep23.vercel.app", "http://localhost:3000", "http://localhost:5173", ...(marketingOrigin ? [marketingOrigin] : [])]);
const allowedOrigin = (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  return allow.has(origin) ? origin : SITE_URL;
};
const headers = (req: Request) => ({
  "Access-Control-Allow-Origin": allowedOrigin(req),
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, stripe-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Cache-Control": "no-store",
});
const reply = (req: Request, data: unknown, status = 200) => Response.json(data, { status, headers: headers(req) });
const admin = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;
async function webhookSecret(){
  if(!admin)return "";
  const {data,error}=await admin.rpc("keep_stripe_webhook_secret");
  if(error)throw new Error("Webhook configuration could not be read.");
  return typeof data==="string"&&data.startsWith("whsec_")?data:LEGACY_STRIPE_WEBHOOK_SECRET;
}
const uuid = (v: unknown): v is string => typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const nonnegative = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
const livePrices = {
  basic: "price_1Ud7cMB5i8TaAgYDiHS6FTDB",
  signature: "price_1UbLcIB5i8TaAgYDZIWzpiYJ",
  voice: "price_1Ud7cOB5i8TaAgYDrZlbxBwO",
  engraving: "price_1UdXxJB5i8TaAgYD3ZjOqS9Z",
  logoCard: "price_1Uc7dXB5i8TaAgYDPQCWADAu",
  engravedCard: "price_1Ud7crB5i8TaAgYDT1qDTuB3",
  signatureDuo: "price_1UdXxLB5i8TaAgYD4EQywoeq",
  signatureFamilyThree: "price_1UdXxMB5i8TaAgYDN8UCbGIj",
  signatureFive: "price_1UdXxOB5i8TaAgYDLQ2zCBAg",
  signatureBundleExtra: "price_1UdY2eB5i8TaAgYDhz6dcGI5",
};
const legacyPriceValues = { basic: 7900, signature: 9900, voice: 1900, engraving: 1900, logoCard: 3900, engravedCard: 4900, signatureDuo: 13900, signatureFamilyThree: 17900, signatureFive: 24900, signatureBundleExtra: 4000 } as const;
const decemberPrices = {
 basic:"price_1UiGPiB5i8TaAgYDYki3XVJO", signature:"price_1UiGPsB5i8TaAgYDydsMhGrm", deluxe:"price_1UiGPsB5i8TaAgYDswogaQgP",
 logoCard:"price_1Uc7dXB5i8TaAgYDPQCWADAu", engravedCard:"price_1UiGPtB5i8TaAgYD97PGP5rN",
} as const;
const decemberValues={basic:4900,signature:7900,deluxe:12900,logoCard:3900,engravedCard:3900} as const;
type LegacyPriceKey = keyof typeof livePrices;
type PriceKey = LegacyPriceKey | "deluxe";
const isTier=(t:unknown):t is Cart["tier"]=>t==="basic"||t==="signature"||t==="deluxe";
const allowance=(tier:Cart["tier"])=>tier==="basic"?1:tier==="signature"?2:10000;

type Cart = {
  tier: "basic" | "signature" | "deluxe"; voiceCount: number; version?: string;
  extraCards: number; extraCardStyle: "classic" | "engraved";
  engravingUpgrade: boolean;
};
function prices(version?:string) {
  if(version===CATALOG_VERSION){
    const test=/^[sr]k_test_/.test(STRIPE_SECRET_KEY);
    return Object.fromEntries(Object.entries(decemberPrices).map(([key,id])=>[key,Deno.env.get("STRIPE_PRICE_"+key.toUpperCase()+"_20261202")||(test?"":id)])) as Record<PriceKey,string>;
  }
  // A test API key must NEVER reuse live price IDs. Explicit test prices are required.
  const test = /^[sr]k_test_/.test(STRIPE_SECRET_KEY);
  const names: Record<LegacyPriceKey, string> = {
    basic: "STRIPE_PRICE_BASIC", signature: "STRIPE_PRICE_SIGNATURE",
    voice: "STRIPE_PRICE_EXTRA_VOICE", engraving: "STRIPE_PRICE_BASIC_ENGRAVING",
    logoCard: "STRIPE_PRICE_EXTRA_CARD", engravedCard: "STRIPE_PRICE_EXTRA_ENGRAVED_CARD",
    signatureDuo: "STRIPE_PRICE_SIGNATURE_DUO", signatureFamilyThree: "STRIPE_PRICE_SIGNATURE_FAMILY_THREE",
    signatureFive: "STRIPE_PRICE_SIGNATURE_FIVE", signatureBundleExtra: "STRIPE_PRICE_SIGNATURE_BUNDLE_EXTRA",
  };
  return Object.fromEntries((Object.keys(livePrices) as LegacyPriceKey[]).map(k => [
    k, Deno.env.get(names[k]) || (test ? "" : livePrices[k]),
  ])) as Record<PriceKey, string>;
}
function cartFrom(value: Record<string, unknown>, version=CATALOG_VERSION): Cart | null {
  const tier = value.tier;
  const voiceCount = value.voiceCount;
  const extraCards = value.extraCards;
  const extraCardStyle = value.extraCardStyle ?? "classic";
  const engravingUpgrade = value.engravingUpgrade === true;
  if ((!isTier(tier) || (version!==CATALOG_VERSION&&tier==="deluxe")) || !Number.isSafeInteger(voiceCount) ||
      Number(voiceCount) < 1 || !nonnegative(extraCards) ||
      (extraCardStyle !== "classic" && extraCardStyle !== "engraved") ||
      (value.engravingUpgrade !== true && value.engravingUpgrade !== false)) return null;
  // Stripe has finite per-session amount/quantity limits; a very large wholesale
  // request needs separate sessions, not silent quantity truncation.
  if (Number(voiceCount) > 10000 || Number(extraCards) > 10000) return null;
  if(version===CATALOG_VERSION && (Number(voiceCount)>allowance(tier) || engravingUpgrade || extraCardStyle!==(tier==="basic"?"classic":"engraved"))) return null;
  return {
    version, tier, voiceCount: Number(voiceCount), extraCards: Number(extraCards),
    extraCardStyle, engravingUpgrade: tier === "basic" && engravingUpgrade,
  };
}
function cartItems(cart: Cart): Array<{ key: PriceKey; quantity: number }> {
  if(cart.version===CATALOG_VERSION)return [{key:cart.tier,quantity:1},...(cart.extraCards?[{key:(cart.tier==="basic"?"logoCard":"engravedCard") as PriceKey,quantity:cart.extraCards}]:[])];
  const includedVoices = cart.tier === "signature" ? 2 : 1;
  const additionalVoices = Math.max(0, cart.voiceCount - includedVoices);
  // The Signature bundle Price itself already contains the $99 base card.
  // NEVER charge a second base package in the same session.
  const signatureEngravedBundle = cart.tier === "signature" && cart.extraCardStyle === "engraved" && cart.extraCards > 0;
  let cardItems: Array<{ key: PriceKey; quantity: number }>;
  if (signatureEngravedBundle) {
    const n = cart.extraCards;
    if (n === 1) cardItems = [{ key: "signatureDuo", quantity: 1 }];
    else if (n === 2) cardItems = [{ key: "signatureFamilyThree", quantity: 1 }];
    else if (n === 3) cardItems = [{ key: "signatureFamilyThree", quantity: 1 }, { key: "signatureBundleExtra", quantity: 1 }];
    else cardItems = [{ key: "signatureFive", quantity: 1 }, ...(n > 4 ? [{ key: "signatureBundleExtra" as PriceKey, quantity: n - 4 }] : [])];
  } else {
    cardItems = [
      { key: cart.tier, quantity: 1 },
      ...(cart.extraCards ? [{ key: (cart.extraCardStyle === "engraved" ? "engravedCard" : "logoCard") as PriceKey, quantity: cart.extraCards }] : []),
    ];
  }
  return [
    ...cardItems,
    ...(additionalVoices ? [{ key: "voice" as PriceKey, quantity: additionalVoices }] : []),
    ...(cart.engravingUpgrade ? [{ key: "engraving" as PriceKey, quantity: 1 }] : []),
  ];
}
function subtotal(cart: Cart) {
  return cartItems(cart).reduce((total, item) => total + (cart.version===CATALOG_VERSION ? decemberValues[item.key as keyof typeof decemberValues] : legacyPriceValues[item.key as LegacyPriceKey]) * item.quantity, 0);
}
async function stripe(path: string, init: RequestInit = {}) {
  if (!/^[sr]k_(test|live)_/.test(STRIPE_SECRET_KEY)) throw new Error("Stripe checkout is not yet configured.");
  const res = await fetch("https://api.stripe.com/v1" + path, {
    ...init, headers: { Authorization: "Bearer " + STRIPE_SECRET_KEY, ...(init.headers ?? {}) },
  });
  const json = await res.json();
  if (!res.ok) throw new Error("Stripe request failed: " + (json.error?.code ?? res.status));
  return json;
}
async function signedInUser(req: Request) {
  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ") || !admin) return null;
  const { data, error } = await admin.auth.getUser(authorization.slice(7));
  return error ? null : data.user;
}
async function createCheckout(req: Request, body: Record<string, unknown>) {
  if (!admin) return reply(req, { error: "Checkout service unavailable." }, 503);
  if (!CHECKOUT_ENABLED || !(await webhookSecret()) || Deno.env.get("KEEP_STRIPE_TAX_VERIFIED") !== "true" || (/^[sr]k_live_/.test(STRIPE_SECRET_KEY) && !ALLOW_LIVE_CHARGES))
    return reply(req, { error: "Secure checkout is not enabled for this environment." }, 503);
  if (!/^[sr]k_(test|live)_/.test(STRIPE_SECRET_KEY)) return reply(req, { error: "Secure checkout is being finalized." }, 503);
  if(!STRIPE_SECRET_KEY.includes("_live_"))return reply(req,{error:"Test payments must use an isolated test database."},503);
  const cart = cartFrom(body);
  if (!cart) return reply(req, { error: "Please review your package, voices and card quantities." }, 400);
  const configured = prices(cart.version);
  const items = cartItems(cart);
  if (items.some(item => !configured[item.key])) return reply(req, { error: "Stripe price configuration is incomplete." }, 503);
  for (const item of items) {
    const price=await stripe("/prices/"+encodeURIComponent(configured[item.key]));
    if(!price.active||price.unit_amount!==decemberValues[item.key as keyof typeof decemberValues]||price.currency!=="usd"||price.tax_behavior!=="exclusive"||price.livemode!==true)return reply(req,{error:"Current pricing is unavailable."},503);
  }
  const user = await signedInUser(req);
  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("integration_identifier","keep-checkout-nwacpzvf");
  form.set("customer_creation", "always");
  form.set("automatic_tax[enabled]", "true");
  form.set("billing_address_collection", "auto");
  form.set("shipping_address_collection[allowed_countries][0]", "US");
  form.set("shipping_options[0][shipping_rate_data][type]", "fixed_amount");
  form.set("shipping_options[0][shipping_rate_data][fixed_amount][amount]", "0");
  form.set("shipping_options[0][shipping_rate_data][fixed_amount][currency]", "usd");
  form.set("shipping_options[0][shipping_rate_data][display_name]", "Standard U.S. shipping — included");
  form.set("allow_promotion_codes", "true"); // Stripe validates customer-entered codes against eligible products.
  form.set("success_url", SITE_URL + (body.source === "editor" ? "/?resume=1&payment=success" : "/app?payment=success") + "&session_id={CHECKOUT_SESSION_ID}");
  form.set("cancel_url", body.source === "editor" ? SITE_URL + "/?resume=1&payment=cancelled" : MARKETING_URL);
  if (user?.email && user.email_confirmed_at) form.set("customer_email", user.email);
  if (user?.id) form.set("client_reference_id", user.id);
  items.forEach(({ key, quantity }, i) => {
    form.set("line_items[" + i + "][price]", configured[key]);
    form.set("line_items[" + i + "][quantity]", String(quantity));
  });
  const metadata: Record<string, string> = {
    keep_source: "keep-v1", pricing_version: CATALOG_VERSION,
    tier: cart.tier, voice_count: String(cart.voiceCount),
    extra_cards: String(cart.extraCards), extra_card_style: cart.extraCardStyle,
    engraving_upgrade: String(cart.engravingUpgrade),
    expected_subtotal_cents: String(subtotal(cart)),
  };
  Object.entries(metadata).forEach(([key, value]) => {form.set("metadata[" + key + "]", value);form.set("payment_intent_data[metadata][" + key + "]", value);});
  const checkoutId = uuid(body.checkoutIntentId) ? body.checkoutIntentId : crypto.randomUUID();
  // Retries with the same intent do not create extra checkout sessions.
  const session = await stripe("/checkout/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": "keep-" + checkoutId },
    body: form.toString(),
  });
  if (!session.url || !/^https:\/\/checkout\.stripe\.com\//.test(session.url))
    return reply(req, { error: "Stripe did not return a secure checkout address." }, 502);
  return reply(req, { url: session.url, sessionId: session.id, estimatedSubtotalCents: subtotal(cart) });
}
async function validatedPaidSession(sessionId: string) {
  if (!/^cs_(test_|live_)[A-Za-z0-9]+$/.test(sessionId)) throw new Error("Invalid Stripe session.");
  const session = await stripe("/checkout/sessions/" + encodeURIComponent(sessionId));
  if(session.livemode!==STRIPE_SECRET_KEY.includes("_live_") || !session.livemode) return null;
  if (session.payment_status !== "paid" || session.mode !== "payment" ||
      session.metadata?.keep_source !== "keep-v1") return null;
  const metadata = session.metadata ?? {};
  if(metadata.pricing_version!==CATALOG_VERSION || session.payment_link || metadata.checkout_kind==="payment_link") return null;
  const version=metadata.pricing_version===CATALOG_VERSION?CATALOG_VERSION:"2026-11-19";
  const configured=prices(version);
  const lineItems=await stripe("/checkout/sessions/"+encodeURIComponent(session.id)+"/line_items?limit=100");
  if(lineItems.has_more)throw new Error("Unexpected Stripe line items.");
  const actual=(lineItems.data??[]).map((line:any)=>({id:line.price?.id,quantity:line.quantity}));
  let cart:Cart|null;
  if(version===CATALOG_VERSION&&metadata.checkout_kind==="payment_link"&&isTier(metadata.tier)){
    const tier=metadata.tier, extraKey=tier==="basic"?"logoCard":"engravedCard";
    cart=cartFrom({tier,voiceCount:tier==="signature"?2:1,extraCards:actual.find((a:any)=>a.id===configured[extraKey])?.quantity??0,extraCardStyle:tier==="basic"?"classic":"engraved",engravingUpgrade:false},version);
  }else{
    cart=cartFrom({tier:metadata.tier,voiceCount:Number(metadata.voice_count),extraCards:Number(metadata.extra_cards),extraCardStyle:metadata.extra_card_style,engravingUpgrade:metadata.engraving_upgrade==="true"},version);
    if(cart&&Number(metadata.expected_subtotal_cents)!==subtotal(cart))throw new Error("Keep cart reconciliation failed.");
  }
  if(!cart||session.currency!=="usd"||Number(session.amount_subtotal)!==subtotal(cart))throw new Error("Keep cart reconciliation failed.");
  const expected=cartItems(cart).map(x=>({id:configured[x.key],quantity:x.quantity}));
  if(expected.some(x=>!x.id)||actual.length!==expected.length||expected.some(e=>!actual.some((a:any)=>a.id===e.id&&a.quantity===e.quantity)))
    throw new Error("Stripe checkout line items do not match the Keep cart.");
  const shipping=session.collected_information?.shipping_details??session.shipping_details;
  if(!shipping?.name||!shipping.address?.line1||!shipping.address?.city||!shipping.address?.state||!shipping.address?.postal_code||shipping.address?.country!=="US") throw new Error("Paid session missing complete shipping.");
  const discount=session.total_details?.amount_discount??0,tax=session.total_details?.amount_tax??0;
  if(!Number.isInteger(discount)||discount<0||discount>subtotal(cart)||!Number.isInteger(tax)||tax<0||session.amount_total!==subtotal(cart)-discount+tax)throw new Error("Paid total mismatch.");
  if(typeof session.payment_intent!=="string")throw new Error("Paid session missing payment identity.");
  const intent=await stripe("/payment_intents/"+encodeURIComponent(session.payment_intent)+"?expand[]=latest_charge");
  if(intent.status!=="succeeded"||!intent.latest_charge||intent.latest_charge.amount_refunded>0||intent.latest_charge.disputed)return null;
  const email = String(session.customer_details?.email ?? "").trim().toLowerCase();
  if (!email || !email.includes("@")) throw new Error("Customer email missing from paid session.");
  return { session, cart, email, paidAt:new Date((intent.latest_charge.created??Math.floor(Date.now()/1000))*1000).toISOString() };
}
async function recordVerifiedPayment(verified: NonNullable<Awaited<ReturnType<typeof validatedPaidSession>>>) {
  if (!admin) throw new Error("Order database unavailable.");
  const { session, cart, email, paidAt } = verified;
  const shipping = session.collected_information?.shipping_details ?? session.shipping_details ?? {};
  const entries = {
    shopify_order_id: "stripe:" + session.id, // legacy non-null identity columns; Stripe ID also stored below
    shopify_line_item_id: "base",
    shopify_variant_id: "stripe:" + prices(cart.version)[cart.tier],
    pricing_version: cart.version===CATALOG_VERSION?CATALOG_VERSION:null,
    unit_index: 0, purchaser_email: email, paid_at: paidAt,
    status: "paid", stripe_checkout_session_id: session.id,
    stripe_payment_intent_id: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null,
    package_tier: cart.tier, included_card_count: 1 + cart.extraCards,
    stripe_shipping_details: shipping,
    voice_count: cart.version===CATALOG_VERSION?allowance(cart.tier):cart.voiceCount, extra_logo_cards: cart.extraCardStyle === "classic" ? cart.extraCards : 0,
    extra_engraved_cards: cart.extraCardStyle === "engraved" ? cart.extraCards : 0,
    basic_engraving_upgrade: cart.engravingUpgrade,
    stripe_subtotal_cents: Number(session.amount_subtotal),
    stripe_total_cents: Number(session.amount_total),
    stripe_tax_cents: Number(session.total_details?.amount_tax ?? 0),
  };
  // Idempotent even if the webhook and the customer's status lookup race.
  // Never overwrite reservations, approvals, refunds, shipping progress or engraving.
  const { error } = await admin.from("keep_purchases").upsert(entries, {
    onConflict: "shopify_order_id,shopify_line_item_id,unit_index", ignoreDuplicates: true,
  });
  if (error) throw new Error("Could not persist verified Stripe payment.");
}
async function checkoutStatus(req: Request, body: Record<string, unknown>) {
  const user = await signedInUser(req);
  if (!user?.email_confirmed_at || !user.email) return reply(req, { error: "Sign in with your verified checkout email." }, 401);
  const id = typeof body.sessionId === "string" ? body.sessionId : "";
  if (!id.startsWith("cs_")) return reply(req, { error: "Missing checkout session." }, 400);
  const paid = await validatedPaidSession(id);
  if (!paid) return reply(req, { paid: false });
  if (paid.email !== user.email.toLowerCase()) return reply(req, { error: "Sign in using the email on your Stripe receipt." }, 403);
  await recordVerifiedPayment(paid);
  const {data:purchase}=await admin!.from("keep_purchases").select("keep_id,owner_id,package_tier,status,pricing_version").eq("stripe_checkout_session_id",id).maybeSingle();
  if(!purchase||!["paid","reserved","approved","in_production","shipped"].includes(purchase.status))return reply(req,{error:"This payment is not available."},409);
  return reply(req, { paid: true, cart:{...paid.cart,tier:purchase.package_tier}, keepId:purchase.owner_id===user.id?purchase.keep_id:null,totalCards: paid.cart.extraCards + 1 });
}
async function reserveVerifiedKeep(req: Request, body: Record<string, unknown>) {
  if (!admin || !uuid(body.keepId)) return reply(req, { error: "Invalid Keep reservation." }, 400);
  const user = await signedInUser(req);
  if (!user?.email_confirmed_at || !user.email) return reply(req, { error: "Sign in using your verified Stripe receipt email." }, 401);
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const verified = await validatedPaidSession(sessionId);
  if (!verified || verified.email !== user.email.toLowerCase()) return reply(req, { error: "No matching verified payment." }, 402);
  await recordVerifiedPayment(verified);
  const { data: purchase, error: purchaseError } = await admin.from("keep_purchases")
    .select("id,owner_id,keep_id,status").eq("stripe_checkout_session_id", sessionId).maybeSingle();
  if (purchaseError || !purchase) return reply(req, { error: "Purchase record not found." }, 503);
  if (purchase.keep_id && purchase.owner_id === user.id &&
      ["reserved", "approved", "in_production", "shipped"].includes(purchase.status))
    return reply(req, { reserved: true,keepId:purchase.keep_id||body.keepId });
  if (purchase.status !== "paid" || purchase.keep_id || (purchase.owner_id && purchase.owner_id!==user.id))
    return reply(req, { error: "This purchase is already associated with another Keep." }, 409);
  const draft={active:true,publicationId:body.keepId,draftOwnerId:user.id,stage:"recipient",draftRevision:crypto.randomUUID(),draftSavedAt:Date.now(),keepOrder:{tier:verified.cart.tier,extraCards:verified.cart.extraCards,extraCardStyle:verified.cart.tier==="basic"?"classic":"engraved",engravingUpgrade:false,pricingVersion:CATALOG_VERSION}};
  const {data,error}=await admin.rpc("keep_reserve_paid_keep",{p_purchase:purchase.id,p_owner:user.id,p_keep:body.keepId,p_draft:draft});
  if(error||!data)return reply(req,{error:"The payment couldn't be reserved. Please retry."},409);
  return reply(req,{reserved:true,keepId:data});
}
// Current-catalog upgrades have their own attempt and payment identity so
// Basic -> Signature -> Deluxe can settle without creating a second base order.
const upgradePrices:Record<string,{price:string;amount:number}> = {
 "basic:signature":{price:"price_1UiGPrB5i8TaAgYDVy12kIwp",amount:3000},
 "signature:deluxe":{price:"price_1UiGWoB5i8TaAgYDKfdmClp6",amount:5000},
 "basic:deluxe":{price:"price_1UiGWpB5i8TaAgYDY8ahgH0D",amount:8000},
};
function upgradePrice(from:string,to:string){
 const key=from+":"+to;const config=upgradePrices[key];if(!config)return null;
 return {...config,price:Deno.env.get("STRIPE_PRICE_"+from.toUpperCase()+"_"+to.toUpperCase()+"_20261202")||(/^[sr]k_test_/.test(STRIPE_SECRET_KEY)?"":config.price)};
}
async function reconcileTierUpgrade(sessionId:string,failed=false){
 if(!admin)return;
 const session=await stripe("/checkout/sessions/"+encodeURIComponent(sessionId));
 const meta=session.metadata??{};
 if(meta.keep_action!=="tier_upgrade"||!uuid(meta.attempt_id))return;
 const {data:a,error}=await admin.from("keep_tier_upgrades").select("*").eq("id",meta.attempt_id).maybeSingle();
 if(error||!a||a.purchase_id!==meta.purchase_id||(a.stripe_session_id&&a.stripe_session_id!==session.id))throw new Error("Upgrade identity mismatch.");
 if(a.state==="paid")return;
 if((failed||session.status==="expired")&&session.payment_status!=="paid"){
  await admin.from("keep_tier_upgrades").update({state:"expired",stripe_session_id:session.id}).eq("id",a.id).eq("state","pending");return;
 }
 if(session.payment_status!=="paid")return;
 const expected=upgradePrice(a.from_tier,a.to_tier);
 const lines=await stripe("/checkout/sessions/"+encodeURIComponent(session.id)+"/line_items?limit=2");
 const tax=session.total_details?.amount_tax;
 if(!expected||!expected.price||session.mode!=="payment"||session.currency!=="usd"||session.amount_subtotal!==expected.amount||a.amount_cents!==expected.amount||typeof tax!=="number"||tax<0||session.amount_total!==expected.amount+tax||lines.has_more||lines.data?.length!==1||lines.data[0].price?.id!==expected.price||lines.data[0].quantity!==1||typeof session.payment_intent!=="string")
  throw new Error("Upgrade payment mismatch.");
 const result=await admin.rpc("keep_tier_upgrade_settle",{p_attempt:a.id,p_session:session.id,p_intent:session.payment_intent,p_total:session.amount_total,p_tax:tax});
 if(result.error)throw result.error;
}
async function startTierUpgrade(req:Request,body:Record<string,unknown>){
 const user=await signedInUser(req);
 if(!admin||!user||!uuid(body.keepId)||!isTier(body.target))return reply(req,{error:"Invalid upgrade request."},400);
 if(!STRIPE_SECRET_KEY.includes("_live_")||!CHECKOUT_ENABLED||Deno.env.get("KEEP_SIGNATURE_UPGRADE_ENABLED")!=="true"||Deno.env.get("KEEP_STRIPE_TAX_VERIFIED")!=="true"||!(await webhookSecret())||(/^[sr]k_live_/.test(STRIPE_SECRET_KEY)&&!ALLOW_LIVE_CHARGES))
  return reply(req,{error:"Secure upgrades are not yet enabled. Your current package is unchanged."},503);
 const {data:purchase,error}=await admin.from("keep_purchases").select("*").eq("keep_id",body.keepId).eq("owner_id",user.id).maybeSingle();
 if(error||!purchase||purchase.pricing_version!==CATALOG_VERSION||purchase.status!=="reserved")return reply(req,{error:"This purchase is not eligible for an upgrade."},409);
 const expected=upgradePrice(purchase.package_tier,body.target);
 if(!expected?.price)return reply(req,{error:"This upgrade is unavailable."},409);
 const original=await stripe("/checkout/sessions/"+encodeURIComponent(purchase.stripe_checkout_session_id));
 if(original.payment_status!=="paid"||original.payment_intent!==purchase.stripe_payment_intent_id||!original.customer)return reply(req,{error:"The original payment could not be verified."},409);
 const payment=await stripe("/payment_intents/"+encodeURIComponent(purchase.stripe_payment_intent_id)+"?expand[]=latest_charge");
 if(payment.status!=="succeeded"||!payment.latest_charge||payment.latest_charge.amount_refunded>0||payment.latest_charge.disputed)return reply(req,{error:"The original payment is not eligible for an upgrade."},409);
 const price=await stripe("/prices/"+encodeURIComponent(expected.price));
 if(!price.active||price.unit_amount!==expected.amount||price.currency!=="usd"||price.tax_behavior!=="exclusive")return reply(req,{error:"The upgrade price is unavailable."},503);
 const {data:a,error:beginError}=await admin.rpc("keep_tier_upgrade_begin",{p_purchase:purchase.id,p_owner:user.id,p_target:body.target});
 if(beginError||!a)return reply(req,{error:"Another upgrade is awaiting payment or the order is already in fulfillment."},409);
 if(a.stripe_session_id){
  const prior=await stripe("/checkout/sessions/"+encodeURIComponent(a.stripe_session_id));
  if(prior.status==="open"&&prior.url)return reply(req,{url:prior.url});
  await reconcileTierUpgrade(prior.id);
  return reply(req,{error:"Reopen your Keep to see the updated package."},409);
 }
 if(Date.now()-Date.parse(a.created_at)>23*3600000)return reply(req,{error:"Your earlier upgrade needs review. Please contact Keep support."},409);
 const back=SITE_URL+"/?resume=1&local="+encodeURIComponent(String(body.keepId));
 const form=new URLSearchParams({mode:"payment",customer:original.customer,success_url:back+"&tier_upgrade=success",cancel_url:back+"&tier_upgrade=cancelled","line_items[0][price]":expected.price,"line_items[0][quantity]":"1","automatic_tax[enabled]":"true","billing_address_collection":"required","customer_update[address]":"auto",integration_identifier:"keep-tier-upgrade-dsjqmgte"});
 const meta={keep_action:"tier_upgrade",purchase_id:purchase.id,attempt_id:a.id};
 Object.entries(meta).forEach(([k,v])=>{form.set("metadata["+k+"]",String(v));form.set("payment_intent_data[metadata]["+k+"]",String(v));});
 const checkout=await stripe("/checkout/sessions",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Idempotency-Key":"keep-tier-"+a.id},body:form.toString()});
 const {error:attachError}=await admin.from("keep_tier_upgrades").update({stripe_session_id:checkout.id}).eq("id",a.id).eq("state","pending");
 if(attachError||!checkout.url)return reply(req,{error:"Couldn't open checkout. Retry safely."},503);
 return reply(req,{url:checkout.url});
}
async function keepEntitlement(req:Request,body:Record<string,unknown>){
 const user=await signedInUser(req);
 if(!user||!admin||!uuid(body.keepId))return reply(req,{error:"Sign in to view your Keep package."},401);
 const select=()=>admin!.from("keep_purchases").select("id,package_tier,pricing_version,status,extra_logo_cards,extra_engraved_cards").eq("keep_id",body.keepId).eq("owner_id",user.id).maybeSingle();
 let {data,error}=await select();
 if(error)return reply(req,{error:"Your package could not be verified."},503);
 if(data?.pricing_version===CATALOG_VERSION){
  const {data:attempt}=await admin.from("keep_tier_upgrades").select("stripe_session_id").eq("purchase_id",data.id).eq("state","pending").maybeSingle();
  if(attempt?.stripe_session_id){
   if(body.cancelUpgrade===true){const current=await stripe("/checkout/sessions/"+encodeURIComponent(attempt.stripe_session_id));if(current.status==="open")try{await stripe("/checkout/sessions/"+encodeURIComponent(current.id)+"/expire",{method:"POST"});}catch{/* Reconcile any racing payment. */}}
   await reconcileTierUpgrade(attempt.stripe_session_id);
   ({data,error}=await select());if(error)return reply(req,{error:"Your package could not be verified."},503);
  }
 }
 return reply(req,{purchase:data??null});
}
const cardAdditions=createCardAdditionHandlers({admin,stripe,signedInUser,reply,webhookSecret,enabled:()=>CHECKOUT_ENABLED&&ALLOW_LIVE_CHARGES&&STRIPE_SECRET_KEY.includes("_live_")&&Deno.env.get("KEEP_STRIPE_TAX_VERIFIED")==="true",live:true,site:SITE_URL,priceFor:style=>prices(CATALOG_VERSION)[style==="engraved"?"engravedCard":"logoCard"]});
async function signatureIsValid(raw: string, header: string) {
  const secret=await webhookSecret();
  if (!secret || !header) return false;
  const parts = header.split(",").map(x=>x.trim().split("=",2));
  const signatures=parts.filter(([k,v])=>k==="v1"&&/^[a-f0-9]{64}$/.test(v)).map(([,v])=>v);
  const timestamp = Number(parts.find(([k])=>k==="t")?.[1]);
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300 || !signatures.length) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key,
    new TextEncoder().encode(String(timestamp) + "." + raw)));
  const hex = Array.from(signed, b => b.toString(16).padStart(2, "0")).join("");
  // Compare fixed-length hex bytes without early termination.
  const a = new TextEncoder().encode(hex);
  return signatures.some(signature=>{
    const b=new TextEncoder().encode(signature);let diff=a.length^b.length;
    for(let i=0;i<a.length;i++)diff|=a[i]^(b[i]??0);
    return diff===0;
  });
}
async function receiveWebhook(req: Request) {
  if (!(await webhookSecret()) || !admin) return reply(req, { error: "Webhook not configured." }, 503);
  const raw = await req.text();
  if (raw.length > 500_000) return reply(req, { error: "Webhook too large." }, 413);
  if (!(await signatureIsValid(raw, req.headers.get("stripe-signature") ?? "")))
    return reply(req, { error: "Invalid webhook signature." }, 400);
  const event = JSON.parse(raw);
  if(event.livemode!==true)return reply(req,{received:true,ignored:true});
  // Never acknowledge a genuine live payment event that cannot be reconciled.
  // Stripe must retry it until the live API credentials are repaired.
  if(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired","charge.refunded","charge.dispute.created"].includes(event.type)&&!STRIPE_SECRET_KEY.includes("_live_"))
    return reply(req,{error:"Live Stripe verification is unavailable."},503);
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const sessionId = event.data?.object?.id;
    if(event.data?.object?.metadata?.keep_action===cardAdditions.action){await cardAdditions.reconcile(sessionId);return reply(req,{received:true});}
    if(event.data?.object?.metadata?.keep_action==="tier_upgrade"){await reconcileTierUpgrade(sessionId);return reply(req,{received:true});}
    if(event.data?.object?.metadata?.keep_source!=="keep-v1")return reply(req,{received:true,ignored:true});
    const paid = await validatedPaidSession(sessionId);
    if (paid) await recordVerifiedPayment(paid);
  } else if (["checkout.session.expired","checkout.session.async_payment_failed"].includes(event.type)&&event.data?.object?.metadata?.keep_action===cardAdditions.action) {
    await cardAdditions.reconcile(event.data.object.id,event.type==="checkout.session.async_payment_failed");
  } else if (["checkout.session.expired","checkout.session.async_payment_failed"].includes(event.type)&&event.data?.object?.metadata?.keep_action==="tier_upgrade") {
    await reconcileTierUpgrade(event.data.object.id,event.type==="checkout.session.async_payment_failed");
  } else if (["charge.refunded","charge.dispute.created"].includes(event.type)) {
    const paymentIntent = event.data?.object?.payment_intent;
    if (typeof paymentIntent === "string") {
      await cardAdditions.refund(paymentIntent);
      const {data:base,error:findError}=await admin.from("keep_purchases").select("id").eq("stripe_payment_intent_id",paymentIntent).maybeSingle();
      if(findError)throw findError;
      if(base){const {error:hold}=await admin.from("keep_fulfillment").update({issue_flag:true}).eq("purchase_id",base.id);if(hold)throw hold;}
      const { error } = event.type==="charge.refunded"&&event.data?.object?.refunded===true ? await admin.from("keep_purchases").update({ status: "refunded", updated_at: new Date().toISOString() })
        .eq("stripe_payment_intent_id", paymentIntent).in("status", ["paid", "reserved", "approved", "in_production"]) : {error:null};
      if (error) throw new Error("Could not update refunded order.");
      const {data:attempt}=await admin.from("keep_tier_upgrades").select("purchase_id").eq("stripe_payment_intent_id",paymentIntent).maybeSingle();
      if(attempt){await admin.from("keep_fulfillment").update({issue_flag:true}).eq("purchase_id",attempt.purchase_id);}

    }
  }
  return reply(req, { received: true });
}
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: headers(req) });
  if (req.method !== "POST") return reply(req, { error: "Method not allowed." }, 405);
  try {
    if (req.headers.has("stripe-signature")) return await receiveWebhook(req);
    // Reject browsers from unknown origins; server calls still require an authenticated action.
    const origin = req.headers.get("origin");
    if (origin && !allow.has(origin)) return reply(req, { error: "Invalid checkout origin." }, 403);
    const body = await req.json();
    if(body?.action==="launch-probe"){
      const worker=req.headers.get("x-keep-email-worker")??"";
      const {data:allowed}=await admin!.rpc("keep_email_verify_worker",{p_token:worker});
      if(allowed!==true)return reply(req,{error:"Unauthorized."},401);
      const keyMode=/^[sr]k_live_/.test(STRIPE_SECRET_KEY)?"live":/^[sr]k_test_/.test(STRIPE_SECRET_KEY)?"test":STRIPE_SECRET_KEY?"invalid":"missing";
      // Independent read-only checks; return only statuses and match booleans to the authenticated worker.
      async function check(path:string,match:(value:Record<string,unknown>)=>boolean){
        try{
          const res=await fetch("https://api.stripe.com/v1"+path,{headers:{Authorization:"Bearer "+STRIPE_SECRET_KEY},signal:AbortSignal.timeout(10000)});
          if(!res.ok){await res.body?.cancel();return {status:res.status,verified:false};}
          return {status:res.status,verified:match(await res.json())};
        }catch{return {status:0,verified:false};}
      }
      const checks=keyMode==="live" ? await Promise.all([
        check("/account",v=>v.id==="acct_1JQdAcB5i8TaAgYD"),
        check("/prices/"+encodeURIComponent(prices(CATALOG_VERSION).basic),v=>v.active===true&&v.livemode===true&&v.unit_amount===4900&&v.currency==="usd"),
        check("/checkout/sessions?limit=1",v=>v.object==="list"),
        check("/payment_intents?limit=1",v=>v.object==="list"),
        check("/charges?limit=1",v=>v.object==="list"),
      ]) : null;
      return reply(req,{keyMode,accountMatches:checks?.[0].verified??false,stripeReadVerified:checks?.[1].verified??false,readChecks:checks?{account:checks[0],price:checks[1],checkout:checks[2],payments:checks[3],charges:checks[4]}:null,webhookConfigured:!!(await webhookSecret()),checkoutEnabled:CHECKOUT_ENABLED,liveChargesEnabled:ALLOW_LIVE_CHARGES,taxVerified:Deno.env.get("KEEP_STRIPE_TAX_VERIFIED")==="true",upgradesEnabled:Deno.env.get("KEEP_SIGNATURE_UPGRADE_ENABLED")==="true"});
    }
    if (body?.action === "availability") return reply(req,{open:!!(admin&&CHECKOUT_ENABLED&&ALLOW_LIVE_CHARGES&&await webhookSecret()&&STRIPE_SECRET_KEY.includes("_live_")&&Deno.env.get("KEEP_STRIPE_TAX_VERIFIED")==="true"),pricingVersion:CATALOG_VERSION});
    if (["card-addition-start","card-addition-status"].includes(body?.action)) return await cardAdditions.handle(req,body);
    if (body?.action === "checkout") return await createCheckout(req, body);
    if (body?.action === "status") return await checkoutStatus(req, body);
    if (body?.action === "reserve") return await reserveVerifiedKeep(req, body);
    if (body?.action === "tier-upgrade") return await startTierUpgrade(req,body);
    if (body?.action === "entitlement") return await keepEntitlement(req,body);
    if (body?.action === "approve") return reply(req,{error:"Review and approve the exact artwork in your finished Keep."},409);
    return reply(req, { error: "Invalid checkout action." }, 400);
  } catch (e) {
    console.error("Keep Stripe commerce error:", e instanceof Error ? e.message : "unknown");
    return reply(req, { error: "We couldn't verify or initiate this payment. Please try again." }, 503);
  }
});
