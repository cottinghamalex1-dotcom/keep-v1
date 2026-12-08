import { activeOrderStatuses } from "./keep-commerce-client";
import { orderStage, productionStages, stageLabels, type StageFulfillment } from "./keep-fulfillment-workflow";

export type LifecycleKind = "order" | "keep" | "customer";
type EmailState = "pending" | "sending" | "sent" | "retry" | "unknown" | "failed" | "skipped" | null;
export type LifecycleRecord = {
  purchase: { id: string; status: string; paid_at: string | null; approved_at: string | null; package_tier: string | null } | null;
  fulfillment: (StageFulfillment & { order_reference: string; approved_revision: string | null; approved_svg_saved: boolean; shipping_carrier: string | null; tracking_number: string | null }) | null;
  keep: { id: string; recipient_name: string; status: string; published_at: string | null; has_viewing_token: boolean; stage: string | null; saved_at: string } | null;
  emails: { paid: EmailState; invitation: EmailState; ready: EmailState; production?: EmailState; shipped: EmailState } | null;
};
export type StepState = "complete" | "current" | "upcoming" | "attention";
export type LifecycleStep = { title: string; description: string; state: StepState };

const draftStages: Record<string,string> = {
  tier:"Package selection", home:"Getting started", you:"Creator details", detail:"Gift details", recipient:"Recipient details",
  occasion:"Occasion", voices:"Choosing voices", intent:"Gift intention", collaboration:"Contributors", path:"Story direction",
  interview:"Story interview", summary:"Story summary", messageGenerating:"Preparing the message", write:"Writing the message",
  message:"Message", recordPrep:"Preparing to record", record:"Recording", groupRecord:"Group recording",
  remoteInvite:"Inviting contributors", recorded:"Recording complete", memories:"Adding memories", framing:"Film framing",
  storyStyle:"Film style", generating:"Preparing the film", editor:"Editing the film", preview:"Film preview",
  recipientReveal:"Recipient reveal", recipientPreview:"Recipient preview", giveReady:"Final review", card:"Card design", success:"Creation complete",
};
export const savedStage = (record: LifecycleRecord) => record.keep?.stage ? draftStages[record.keep.stage] ?? "Creation saved" : "Creation saved";
export const emailLabel = (state: EmailState | undefined) => ({
  pending:"Queued", sending:"Sending", sent:"Sent", retry:"Retry scheduled", unknown:"Send result unknown", failed:"Failed", skipped:"Skipped",
}[state as Exclude<EmailState,null>] ?? "Not recorded");
const emailAttention = (s: EmailState | undefined) => s==="failed" || s==="unknown" || s==="skipped";
const step = (title: string, description: string, state: StepState): LifecycleStep => ({title,description,state});

export function lifecycleProgress(record: LifecycleRecord) {
  const {purchase:p,fulfillment:f,keep:k,emails:e}=record;
  const published=!!(k?.published_at && k.has_viewing_token && k.status==="ready");
  const paid=!!p?.paid_at, active=!!p && paid && activeOrderStatuses.has(p.status);
  const approved=!!(published && p?.approved_at && f?.engraving_approved && f.approved_revision===k?.published_at && f.approved_svg_saved);
  const stage=f ? orderStage(f,p??undefined,published?{recipient_token:"present",published_at:k!.published_at!}:undefined) : "inactive";
  const underlying=f && stage==="hold" ? orderStage({...f,issue_flag:false},p??undefined,published?{recipient_token:"present",published_at:k!.published_at!}:undefined) : stage;
  const shipped=!!f?.shipped;
  const current=!active ? (p && !paid && !["refunded","cancelled"].includes(p.status) ? 1 : null) :
    shipped ? (e?.shipped==="sent"?null:8) : !published ? 3 : !approved ? 4 : 7;
  const state=(n:number,done:boolean):StepState=>done?"complete":current===n?"current":"upcoming";
  const steps=[
    step("Customer purchases a Keep",paid?"Payment recorded":current===1?"Awaiting verified payment":"No verified payment",state(1,paid)),
    step("Payment & invitation emails",paid?`Your notification: ${emailLabel(e?.paid)} · Customer invitation: ${emailLabel(e?.invitation)}`:"After verified payment",
      e?.paid==="sent"&&e?.invitation==="sent"?"complete":paid&&(emailAttention(e?.paid)||emailAttention(e?.invitation))?"attention":"upcoming"),
    step("Customer creates their Keep",published?"Keep published":k?savedStage(record):"Awaiting creation",state(3,published)),
    step("Customer reviews finished Keep",approved?"Final review and approval recorded":published?"Review film, card, quantity and shipping":"After creation",state(4,approved)),
    step("Customer approves production",approved?"Exact approved SVG retained":published?"Awaiting final approval":"After final review",state(5,approved)),
    step("Ready-to-fulfill notification",approved?`Your notification: ${emailLabel(e?.ready)}${e?.production!==undefined?" · Customer confirmation: "+emailLabel(e.production):""}`:"After production approval",
      approved&&e?.ready==="sent"&&(e.production===undefined||e.production==="sent")?"complete":approved&&(emailAttention(e?.ready)||emailAttention(e?.production))?"attention":"upcoming"),
    step("Manufacture & ship",shipped?"Shipment confirmed":stage==="hold"?"On hold":approved?stageLabels[underlying] ?? "Review order":"After approval",state(7,shipped)),
    step("Customer shipping confirmation",shipped?emailLabel(e?.shipped):"After shipment",shipped&&emailAttention(e?.shipped)?"attention":state(8,e?.shipped==="sent")),
  ];
  const production=productionStages.map((s,i)=>{
    const index=productionStages.indexOf(underlying as typeof productionStages[number]);
    return step(stageLabels[s],shipped||approved&&index>i?"Complete":approved&&s===underlying?(stage==="hold"?"Paused":"Current step"):"Not reached",
      shipped||approved&&index>i?"complete":active&&approved&&s===underlying?(stage==="hold"?"attention":"current"):"upcoming");
  });
  const status=!p ? "Internal / legacy test · No customer order" : p.status==="refunded"?"Refunded · Fulfillment locked" : p.status==="cancelled"?"Canceled · Fulfillment locked" :
    !active?(current===1?"Awaiting payment":"Inactive purchase · Fulfillment locked"):
    stage==="hold"?"Order on hold":shipped?(current===8?"Shipped · Shipping email pending":"Order shipped"):
    !published?(k?"Customer creating Keep":"Awaiting customer creation"):!approved?"Awaiting final approval":stageLabels[underlying];
  return {steps,production,current,status,approved,published,active,shipped};
}
