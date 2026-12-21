import type { CardEngravingLayout } from "./keep-card-engraving";
import { activeKeepSession, readKeepSession } from "@/lib/keep-cloud";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import type { Artwork, EngravingDesign } from "@/lib/keep-engraving-svg";
import { publicationRequest } from "@/lib/keep-publish";
import { defaultKeepOrder, keepOrderQuote, normalizeExtraCards, type KeepOrderSelection } from "@/lib/keep-pricing";

const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const publicKey = "sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";

export const keepCheckoutPath = (keepId: string) => "/checkout?keep=" + encodeURIComponent(keepId);

export const keepProductionPath = (keepId: string) => keepCheckoutPath(keepId) + "&production=1";

export type ProductionShipping = {name:string;address1:string;address2?:string|null;city:string;region:string;postalCode:string;country:string};
export type ProductionPreview = {
  classification: "internal_test" | "simulated_order" | "published_customer" | "production_approved" | "simulated_approved";
  revision?: string; digest?: string; approved?: boolean;
  shipping?: ProductionShipping;
  pendingAddition?: {quantity:number;state:"pending"|"review";checkoutCreated:boolean}|null;
  expertReview?: {available:boolean;source?:"cart"|"production";state:"none"|"pending"|"paid"|"completed"|"reversed"|"refund_pending"};
  canAddCards?:boolean;cardStyle?:"classic"|"engraved";extraCardUnitCents?:number;maxAdditionalCards?:number;
  artworks?: {design:EngravingDesign;quantity:number;artwork:Artwork}[];
};
export async function productionRequest(keepId:string, action:"preview"|"approve", preview?:ProductionPreview, signal?:AbortSignal, expertReviewConsent=false, expertProofId?:string) {
  const session=await activeKeepSession();
  if(!session)throw new Error("Sign in to review your Keep.");
  return keepCommerceRequest<ProductionPreview>("/functions/v1/keep-production",session,{method:"POST",...(signal?{signal}:{}),cache:"no-store",body:JSON.stringify({action,keepId,revision:preview?.revision,digest:preview?.digest,...(expertReviewConsent&&expertProofId?{expertReviewConsent:true,expertProofId}:{})})});
}
export async function updateProductionShipping(keepId:string,shipping:ProductionShipping,expectedShipping:ProductionShipping){
  const session=await activeKeepSession();if(!session)throw new Error("Sign in to update delivery.");
  return keepCommerceRequest<{updated:boolean}>("/functions/v1/keep-production",session,{method:"POST",body:JSON.stringify({action:"update-shipping",keepId,shipping,expectedShipping}),cache:"no-store"});
}
export async function productionCardCheckout(keepId:string,action:"card-addition-start"|"card-addition-status",options:{quantity?:number;cancel?:boolean}={}){
  const session=await activeKeepSession();if(!session)throw new Error("Sign in to update your cards.");
  return keepCommerceRequest<{url?:string;refresh?:boolean;pending?:boolean;state?:string}>("/functions/v1/keep-stripe-commerce",session,{method:"POST",cache:"no-store",body:JSON.stringify({action,keepId,...options})});
}
export async function sandboxExpertReviewCheckout(keepId:string,action:"expert-review-start"|"expert-review-status"|"expert-review-refund",cancel=false){
  const sandboxOrigin="https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app";
  const sandboxDb="https://fypbcagmxsxghsuurpeg.supabase.co";
  const pk="sb_publishable_G8YT9GP-7dNJ_md8WVwTKg_QJwJqOPF";
  if(typeof window==="undefined"||window.location.origin!==sandboxOrigin)throw Error("Expert review payments are disabled outside the isolated sandbox.");
  const session=readKeepSession();
  let issuer="";
  try {const b64=session?.access_token.split(".")[1];if(b64)issuer=JSON.parse(atob(b64.replace(/-/g,"+").replace(/_/g,"/"))).iss;}catch{/* Do not send an unrecognized token. */}
  if(!session||issuer!==sandboxDb+"/auth/v1")throw Error("Sign back into the sandbox before continuing.");
  const response=await fetch(sandboxDb+"/functions/v1/keep-stripe-commerce",{method:"POST",cache:"no-store",signal:AbortSignal.timeout(30000),
    headers:{apikey:pk,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({action,keepId,cancel})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error??"Expert review couldn't connect. Your draft is safe.");
  return result as {url?:string;sessionId?:string;state?:string;available?:boolean};
}
export type CheckoutKeep = {
  id: string;
  recipient_name: string;
  recipient_token?: string;
  published_at?: string;
  production?: ProductionPreview | undefined;
  /** Resolved, owner-verified cover for this session only. */
  completionCoverUrl?: string;
  published_project: {
    musicMood: string;
    audioMix?: { musicMuted?: boolean };
    voiceMode?: string;
    contributors?: unknown[];
    openingMessage?: string;
    engraveOpeningMessage?: boolean;
    cardEngraving?: string[];
    cardEngravingLayout?: CardEngravingLayout;
  };
};

export class CheckoutLoadError extends Error {
  constructor(public readonly kind: "sign-in" | "not-saved" | "media" | "connection", message: string) {
    super(message);
    this.name = "CheckoutLoadError";
  }
}

/** Load the saved snapshot, not an editable local draft. Never start a render
 * from an arbitrary link or using somebody else's Keep ID. */
export async function loadCheckoutKeep(keepId: string, signal?: AbortSignal): Promise<CheckoutKeep> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(keepId))
    throw new CheckoutLoadError("not-saved", "Choose a saved Keep in your account.");
  const session = await activeKeepSession();
  if (!session) throw new CheckoutLoadError("sign-in", "Sign in to finish your Keep.");
  const params = new URLSearchParams({
    select: "id,recipient_name,published_at,published_project",
    id: "eq." + keepId,
    owner_id: "eq." + session.user.id,
    status: "eq.ready",
    published_at: "not.is.null",
    limit: "1",
  });
  const res = await fetch(endpoint + "/rest/v1/keeps?" + params, {
    signal: signal ?? null, cache: "no-store", headers: { apikey: publicKey, Authorization: "Bearer " + session.access_token },
  });
  if (!res.ok) throw new CheckoutLoadError(res.status === 401 ? "sign-in" : "connection", "Couldn't load your saved Keep. Please try again.");
  const rows = await res.json();
  const keep = rows[0] as CheckoutKeep | undefined;
  if (!keep?.id || !keep.published_at || !keep.published_project?.musicMood)
    throw new CheckoutLoadError("not-saved", "This Keep hasn't been saved yet. Return to the editor and save it first.");
  // Verify source media on resumed checkout as well; never check or start a render.
  let resolved;
  try {
    resolved = await publicationRequest({action:"resolve-owner",keepId:keep.id,includeArchive:false},session);
  } catch {
    throw new CheckoutLoadError("media", "Your saved Keep could not be verified. Return to your editor or try again.");
  }
  if(!resolved?.project?.voiceUrl || !resolved.project.memories?.length ||
    resolved.project.memories.some((moment:{url?:string})=>!moment.url))
    throw new CheckoutLoadError("media", "Your saved Keep could not be verified. Return to your editor or try again.");
  const photos = resolved.project.memories.filter((moment: {kind?: string; url?: string}) => moment.kind === "image" && !!moment.url);
  const cover = photos.find((moment: {id?: string}) => moment.id === resolved.project.coverPhotoId) ?? photos[0];
  // Production review is a separate step: a temporary review outage cannot
  // turn a verified film into a failed save. The confirmation route loads it independently.
  return { ...keep, completionCoverUrl: cover?.url, production: undefined };
}

export function checkoutVoiceCount(keep: CheckoutKeep): number {
  return keep.published_project.voiceMode === "together" ? Math.max(2, keep.published_project.contributors?.length ?? 2) : 1;
}

/** Price selections are display-only while verified checkout is disabled.
 * Never store card/payment data, or imply that an order has been placed. */
export function saveCheckoutSelection(keepId: string, selection: KeepOrderSelection) {
  try { sessionStorage.setItem("keep-checkout:" + keepId, JSON.stringify(selection)); } catch { /* optional UI convenience */ }
}

export function loadCheckoutSelection(keepId: string, voices: number): KeepOrderSelection {
  const fallback: KeepOrderSelection = { ...defaultKeepOrder(), tier: voices > 2 ? "deluxe" : voices > 1 ? "signature" : "basic" };
  try {
    const saved = JSON.parse(sessionStorage.getItem("keep-checkout:" + keepId) || "null");
    if (!saved || (!["basic","signature","deluxe"].includes(saved.tier))) return fallback;
    const selection: KeepOrderSelection = {
      ...fallback, tier: saved.tier,
      engravingUpgrade: saved.engravingUpgrade === true,
      extraCards: normalizeExtraCards(saved.extraCards),
      extraCardStyle: saved.extraCardStyle === "classic" || saved.extraCardStyle === "engraved" ? saved.extraCardStyle : undefined,
    };
    const quote = keepOrderQuote(selection, voices);
    return { ...selection, tier: quote.tier, engravingUpgrade: false, extraCardStyle: quote.extraCardStyle };
  } catch { return fallback; }
}

