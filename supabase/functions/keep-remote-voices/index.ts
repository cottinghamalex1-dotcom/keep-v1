import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { collaborationProgress, publishedCollaborationPeople, publishedMember, type CollaborationDraft, type FilmStatus } from "./collaboration.ts";
import { ownRecordingUnlocked, parseSelfDraft, selfDraftDecision, personalLengthGuide } from "./independent.ts";
import { reusableInviteToken, reusableInviteId, verifyReusableInviteToken } from "./invite-links.ts";

const endpoint = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const inviteSigningKey = Deno.env.get("KEEP_INVITE_SIGNING_KEY") || serviceKey;
const admin = createClient(endpoint, serviceKey, {
  auth: { persistSession: false },
});
const publishable = Deno.env.get("SUPABASE_ANON_KEY")!;
const BUCKET = "keep-draft-media";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};
const answer = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { ...cors, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
const error = (message: string, status = 400) => answer({ error: message }, status);
const small = (value: unknown, max = 100) => typeof value === "string" ? value.trim().slice(0, max) : "";
const validUuid = (id: string) => /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id);
const tokenFormat = (token: string) => /^[a-f0-9]{64}$/.test(token);
const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) => v.toString(16).padStart(2,"0")).join("");
const tokenHash = async (token: string) => Array.from(
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))),
  (v) => v.toString(16).padStart(2,"0")).join("");
type Part = { index: number; text: string };
const equalParts=(a:Part[]|null|undefined,b:Part[])=>!!a&&a.length===b.length&&a.every((part,i)=>part?.index===b[i]?.index&&typeof part?.text==="string"&&part.text.trim()===b[i]?.text.trim());
type Framing = { focusX:number; focusY:number; zoom:number; videoStartSec?:number; videoEndSec?:number };
function normalizeFraming(value:unknown, duration?:number|null):Framing|null {
  if(!value||typeof value!=="object")return null;
  const framing=value as Record<string,unknown>;
  const bounded=(v:unknown,min:number,max:number,fallback:number)=>
    typeof v==="number"&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
  const start=framing.videoStartSec, end=framing.videoEndSec;
  const trim=typeof start==="number" && typeof end==="number" && Number.isFinite(start) && Number.isFinite(end)
    && start>=0 && end>start && end<=7200 && (duration===undefined || (duration!==null && end<=duration+.15)) ? {videoStartSec:start,videoEndSec:end} : {};
  return {...trim,focusX:bounded(framing.focusX,0,100,50),focusY:bounded(framing.focusY,0,100,50),
    zoom:bounded(framing.zoom,1.03,1.35,1.08)};
}
type CreativeStory = {relationship:string;answers:{question:string;transcript:string}[];question?:string;written?:string;completed:boolean;unfinishedAnswer?:string;interviewMode?:"choice"|"guided"|"written"};
function parseStory(value: any):CreativeStory {
  const answers=(Array.isArray(value?.answers)?value.answers:[]).slice(0,10).map((a:any)=>({question:small(a?.question,1000),transcript:small(a?.transcript,6000)})).filter((a:any)=>a.question&&a.transcript);
  const relationship=small(value?.relationship,100),written=small(value?.written,12000);
  return {relationship,answers,question:small(value?.question,1000)||undefined,written:written||undefined,unfinishedAnswer:value?.completed?undefined:typeof value?.unfinishedAnswer==="string"?value.unfinishedAnswer.slice(0,6000):undefined,interviewMode:["choice","guided","written"].includes(value?.interviewMode)?value.interviewMode:undefined,completed:value?.completed===true&&!!relationship&&!!(written||answers.length)};
}
type Invite = {
  script_review_required?: boolean;
  script_approved_at?: string|null;
  creative_story?: CreativeStory|null;
  creative_base_parts?: Part[]|null;
  id: string; keep_id: string; owner_id: string; contributor_id: string; contributor_name: string;
  creator_name: string; recipient_name: string; occasion: string | null;
  script_parts: Part[]; token_hash: string; pending_uploads: Record<string,{path:string;mime:string;createdAt:number;text?:string}>;
  upload_attempts: number; expires_at: string; email_sent_at: string | null;
  pending_media?: Record<string,{path:string;mime:string;kind:"image"|"video";name:string;size:number;duration:number|null;purpose?:"moment"|"selfie";paragraphIndex?:number|null;framing?:Framing|null;createdAt:number}>;
  media_upload_attempts?: number; media_email_sent_at?:string|null;
  self_drafted_at?: string|null;
};
type StoredPart = { invite_id: string; paragraph_index: number; text_fingerprint: string;
  file_path: string; content_type: string; size_bytes: number; duration_seconds: number };
type StoredMedia = {
  id:string; invite_id:string; kind:"image"|"video"; file_path:string; original_name:string;
  content_type:string; size_bytes:number; duration_seconds:number|null; uploaded_at:string;
  purpose?:"moment"|"selfie"; paragraph_index?:number|null; framing?:Framing|null;
};
async function mediaFor(ids:string[]):Promise<StoredMedia[]> {
  if(!ids.length)return [];
  const {data,error:dbError}=await admin.from("keep_remote_media").select("*").in("invite_id",ids).order("uploaded_at",{ascending:true});
  if(dbError)throw dbError;
  return (data??[]) as StoredMedia[];
}
const mediaTypes: Record<string,{kind:"image"|"video";ext:string}> = {
  "image/jpeg":{kind:"image",ext:"jpg"}, "image/png":{kind:"image",ext:"png"},
  "image/webp":{kind:"image",ext:"webp"}, "image/heic":{kind:"image",ext:"heic"},
  "image/heif":{kind:"image",ext:"heif"},
  "video/mp4":{kind:"video",ext:"mp4"}, "video/quicktime":{kind:"video",ext:"mov"},
  "video/webm":{kind:"video",ext:"webm"}
};
function scriptPart(invite: Invite, index: number) {
  return (invite.script_parts ?? []).find(p=>p.index===index && typeof p.text==="string" && p.text.trim());
}
const completedIndices = (invite: Invite, recordings: StoredPart[]) =>
  invite.script_parts.filter(part=>recordings.some(row=>
    row.invite_id===invite.id && row.paragraph_index===part.index && row.text_fingerprint===part.text.trim()
  )).map(part=>part.index);
type ReviewDraft = {collaborativeCreative?:boolean; voiceRecordingLocation?:string; contributors?:{id:string;name:string}[]; messageParagraphs?:string[];paragraphSpeakers?:string[]};
function draftParts(draft:ReviewDraft, id:string):Part[] {
  const people=draft.contributors??[];
  return (draft.messageParagraphs??[]).map((text,index)=>({index,text:text.trim()})).filter(p=>p.text&&(draft.paragraphSpeakers?.[p.index]||people[p.index%Math.max(1,people.length)]?.id)===id);
}
function matchesDraft(invite:Invite, parts:Part[]) {
  return equalParts(invite.creative_base_parts,parts)||equalParts(invite.script_parts,parts);
}
// No global phase gate: each person's recording opens when THEY approve.
async function recordingUnlocked(invite:Invite):Promise<boolean> {
  if(!invite.script_review_required)return true;
  if(invite.self_drafted_at)return ownRecordingUnlocked(invite,[]);
  const keep=await ownedKeep(invite.keep_id,invite.owner_id);
  const draft=keep?.draft_project as ReviewDraft|null;
  if(!draft?.contributors?.length)return false;
  const {data,error:issue}=await admin.from("keep_remote_invites").select("*").eq("keep_id",invite.keep_id).eq("owner_id",invite.owner_id);
  if(issue)throw issue;
  return draft.contributors.every(person=>{
    const row=(data as Invite[]|null)?.find(i=>i.contributor_id===person.id);
    const parts=draftParts(draft,person.id);
    return !!row?.script_review_required&&!!row.script_approved_at&&parts.length>0&&matchesDraft(row,parts);
  });
}
// One completion notice per Keep, only when every person has finished.
// Claimed atomically first; released if delivery fails (never pretended).
async function notifyCollaborationComplete(invite:Invite):Promise<boolean> {
  const keep=await ownedKeep(invite.keep_id,invite.owner_id);
  const draft=keep?.draft_project as CollaborationDraft|null;
  if(!keep||!draft?.independentContributions)return false;
  const {data,error:issue}=await admin.from("keep_remote_invites").select("*").eq("keep_id",invite.keep_id).eq("owner_id",invite.owner_id);
  if(issue)throw issue;
  const rows=(data??[]) as Invite[];
  const progress=collaborationProgress(draft,rows,await recordingsFor(rows.map(r=>r.id)),undefined);
  if(!progress?.allContributionsComplete)return false;
  const key=Deno.env.get("RESEND_API_KEY"), from=Deno.env.get("KEEP_EMAIL_FROM");
  if(!key||!from)return false;
  const {data:claimed}=await admin.from("keeps").update({collaboration_complete_notified_at:new Date().toISOString()}).eq("id",keep.id).is("collaboration_complete_notified_at",null).select("id").maybeSingle();
  if(!claimed)return false;
  const release=()=>admin.from("keeps").update({collaboration_complete_notified_at:null}).eq("id",keep.id);
  try{
  const {data:{user}}=await admin.auth.admin.getUserById(invite.owner_id);
  if(!user?.email){await release();return false;}
  const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":`Bearer ${key}`,"Content-Type":"application/json","Idempotency-Key":`keep-complete-${keep.id}`},
    body:JSON.stringify({from,to:[user.email],subject:`Everyone has finished their part for ${invite.recipient_name} · Keep`,
      text:`Everyone has recorded their words for your Keep for ${invite.recipient_name}.\n\nOpen Keep and choose "Bring our stories together": https://app.mykeepcard.com/my-keeps\n\nSome things are worth keeping.`})});
  if(!response.ok){console.error("Keep completion notification failed",response.status);await release();return false;}
  return true;
  }catch(problem){await release();throw problem;}
}
async function ownerUser(req: Request) {
  const bearer=req.headers.get("Authorization");
  if (!bearer?.startsWith("Bearer ")) return null;
  const client = createClient(endpoint,publishable,{ global:{headers:{Authorization:bearer}}, auth:{persistSession:false} });
  const { data: {user}, error: authError }=await client.auth.getUser(bearer.slice(7));
  return authError ? null : user;
}
async function ownedKeep(keepId: string, ownerId: string) {
  if (!validUuid(keepId)) return null;
  const {data}=await admin.from("keeps").select("id,owner_id,draft_project,status,published_at,published_project,recipient_token").eq("id",keepId).eq("owner_id",ownerId).maybeSingle();
  return data;
}
// The publication is already validated and committed before status=ready.
function publishedFilmStatus(project:unknown):FilmStatus {
  return project ? "ready" : "not-started";
}
const invitationUrl = (token: string) => `https://app.mykeepcard.com/contribute?invite=${token}`;
const reusableUrl = async (invite: Pick<Invite, "id" | "token_hash">) =>
  invitationUrl(await reusableInviteToken(invite.id, invite.token_hash, inviteSigningKey));
async function loadInvite(token: string, allowExpired = false): Promise<Invite | null> {
  const reusableId = reusableInviteId(token);
  if (!reusableId && !tokenFormat(token)) return null;
  const {data}=await admin.from("keep_remote_invites").select("*")
    .eq(reusableId ? "id" : "token_hash", reusableId || await tokenHash(token)).maybeSingle();
  if (!data || (!allowExpired && new Date(data.expires_at).getTime() <= Date.now())) return null;
  const invite = data as Invite;
  if (reusableId && !await verifyReusableInviteToken(token, invite.id, invite.token_hash, inviteSigningKey)) return null;
  return invite;
}
async function recordingsFor(ids: string[]): Promise<StoredPart[]> {
  if (!ids.length) return [];
  const {data,error:databaseError}=await admin.from("keep_remote_recordings").select("*").in("invite_id",ids);
  if(databaseError) throw databaseError;
  return (data??[]) as StoredPart[];
}
async function notifyOwner(invite: Invite, type:"voice"|"media"="voice") {
  if (type==="voice" ? invite.email_sent_at : invite.media_email_sent_at) return false;
  const key=Deno.env.get("RESEND_API_KEY");
  const from=Deno.env.get("KEEP_EMAIL_FROM");
  if (!key || !from) return false;
  const {data:{user}}=await admin.auth.admin.getUserById(invite.owner_id);
  if (!user?.email) return false;
  const subject=type==="media"
    ? `${invite.contributor_name} shared photos or videos for ${invite.recipient_name} · Keep`
    : `${invite.contributor_name} finished recording for ${invite.recipient_name} · Keep`;
  const response=await fetch("https://api.resend.com/emails",{
    method:"POST",headers:{"Authorization":`Bearer ${key}`,"Content-Type":"application/json"},
    body:JSON.stringify({
      from,to:[user.email],subject,
      text:type==="media"
        ? `${invite.contributor_name} sent moments for your Keep for ${invite.recipient_name}.\n\nOpen your creation and choose the remote contributions area to review and add the photos or videos: https://app.mykeepcard.com/my-keeps\n\nSome things are worth keeping.`
        : `${invite.contributor_name} has finished their voice recording for your Keep for ${invite.recipient_name}.\n\nOpen Keep, choose your creation, and collect the recording: https://app.mykeepcard.com/my-keeps\n\nSome things are worth keeping.`
    })
  });
  if(!response.ok) {
    console.error("Keep remote notification failed",response.status);
    return false;
  }
  const col=type==="voice"?"email_sent_at":"media_email_sent_at";
  await admin.from("keep_remote_invites").update({[col]:new Date().toISOString()}).eq("id",invite.id).is(col,null);
  return true;
}

Deno.serve(async req => {
  if(req.method==="OPTIONS") return new Response(null,{headers:cors});
  if(req.method!=="POST") return error("Method not allowed",405);
  try {
    const body=await req.json();
    const action=small(body.action,40);
    // A creator's private recording link is not an account credential. Only
    // the authenticated owner, using their own valid invitation, can resolve
    // the exact draft to continue editing; never expose its ID to guests.
    if(action==="owner-resume") {
      const user=await ownerUser(req);
      if(!user)return error("Sign in to your Keep account to finish this gift.",401);
      const invite=await loadInvite(small(body.token,100));
      if(!invite||invite.owner_id!==user.id)return error("Sign in with the account that created this Keep.",403);
      const keep=await ownedKeep(invite.keep_id,user.id);
      const draft=keep?.draft_project as CollaborationDraft|null;
      if(!keep||!draft?.collaborativeCreative||draft.contributors?.[0]?.id!==invite.contributor_id)
        return error("This invitation cannot open the creator's editor.",403);
      return answer({keepId:keep.id});
    }
    if(["owner-create","owner-list","owner-download","owner-media","owner-revoke","owner-release","owner-review","owner-collaboration","owner-finished-link"].includes(action)) {
      const user=await ownerUser(req);
      if(!user) return error("Sign in to Keep before inviting someone.",401);
      const keepId=small(body.keepId,80);
      const keep=await ownedKeep(keepId,user.id);
      if(!keep) return error("This Keep could not be found in your account.",404);

      if(action==="owner-finished-link"){
        // Only the authenticated owner may prepare a link for a person in the
        // verified published roster (not a draft, recipient or arbitrary name).
        const published=keep.status==="ready"&&keep.published_at?keep.published_project:undefined;
        const people=publishedCollaborationPeople(published);
        const person=people.slice(1).find(p=>p.id===small(body.contributorId,120));
        if(!person)return error("This contributor is not part of a finished Keep.",404);
        const query=()=>admin.from("keep_remote_invites").select("id,token_hash").eq("keep_id",keepId).eq("owner_id",user.id).eq("contributor_id",person.id).maybeSingle();
        let {data:invite,error:issue}=await query();
        if(issue)throw issue;
        if(!invite){
          // In-person contributors may not have an invitation. Create a
          // viewing-only row with an expired editing window. Do not renew,
          // overwrite, or rotate the token of any existing invitation.
          const {error:insertError}=await admin.from("keep_remote_invites").insert({
            keep_id:keepId,owner_id:user.id,contributor_id:person.id,contributor_name:person.name,
            creator_name:people[0].name,recipient_name:small(published?.recipientName,80)||"someone special",
            occasion:small(published?.occasion,80),script_parts:[],token_hash:await tokenHash(randomToken()),
            expires_at:new Date(0).toISOString(),
          });
          // A concurrent click may have inserted the same contributor. Reload
          // that row instead of issuing a second token or replacing the link.
          ({data:invite,error:issue}=await query());
          if(issue||!invite){if(insertError)throw insertError;return error("Couldn't prepare the contributor link. Try again.",503);}
        }
        return answer({url:await reusableUrl(invite)});
      }

      if(action==="owner-collaboration") {
        const {data,error:issue}=await admin.from("keep_remote_invites").select("*").eq("keep_id",keepId).eq("owner_id",user.id);
        if(issue)throw issue;
        const rows=(data??[]) as Invite[];
        const published=keep.status==="ready"&&keep.published_at?keep.published_project:undefined;
        return answer({collaboration:collaborationProgress(keep.draft_project as CollaborationDraft|null,rows,await recordingsFor(rows.map(row=>row.id)),undefined,published,publishedFilmStatus(published))});
      }
      if(action==="owner-review") {
        if((keep.draft_project as CollaborationDraft|null)?.independentContributions)return error("Independent contributions are already reviewed individually.",409);
        const draft=keep.draft_project as ReviewDraft|null;
        const people=draft?.contributors??[];
        if(!draft?.collaborativeCreative||draft.voiceRecordingLocation!=="remote"||people.length<2||new Set(people.map(p=>p.id)).size!==people.length)return error("A collaborative remote Keep is needed for review.",409);
        const {data,error:readError}=await admin.from("keep_remote_invites").select("*").eq("keep_id",keepId).eq("owner_id",user.id);
        if(readError)throw readError;
        const rows=(data??[]) as Invite[];
        const now=new Date().toISOString();
        const updates=people.map((person,index)=>({person,index,parts:draftParts(draft,person.id),prior:rows.find(row=>row.contributor_id===person.id)}));
        if(updates.some(({parts})=>!parts.length||parts.length>16||parts.some(p=>p.index>99||p.text.length>6500)||parts.reduce((sum,p)=>sum+p.text.length,0)>25000))return error("Every contributor needs valid speaking parts.");
        if(updates.some(({index,prior})=>index>0&&!prior?.creative_story?.completed))return error("Wait for everyone to submit their memories.",409);
        if(rows.some(row=>Object.keys(row.pending_uploads??{}).length))return error("A recording upload is in progress. Finish it before updating the words.",409);
        // All participants (including the creator) review the exact draft. Preserve
        // guest edits/approval if their assigned text is unchanged and retain tokens.
        for(const {person,index,parts,prior} of updates){
          const unchanged=!!prior&&matchesDraft(prior,parts);
          const approved=index===0?now:unchanged?prior?.script_approved_at??null:null;
          const values={
            script_review_required:true,script_approved_at:approved,
            script_parts:unchanged?prior!.script_parts:parts,
            creative_base_parts:unchanged?prior!.creative_base_parts??parts:parts,
            expires_at:new Date(Date.now()+30*86400*1000).toISOString(),updated_at:now,
          };
          if(prior){
            // A guest could approve from a second device while the creator is sharing.
            // Never overwrite their concurrent edit or approval.
            const query=admin.from("keep_remote_invites").update(values).eq("id",prior.id).eq("token_hash",prior.token_hash).eq("script_parts",JSON.stringify(prior.script_parts)).eq("pending_uploads","{}");
            const {data:changed,error:writeError}=await (prior.script_approved_at?query.eq("script_approved_at",prior.script_approved_at):query.is("script_approved_at",null)).select("id").maybeSingle();
            if(writeError||!changed)return error("Someone updated their words. Refresh and try again.",409);
          }else{
            const {error:writeError}=await admin.from("keep_remote_invites").insert({...values,keep_id:keepId,owner_id:user.id,contributor_id:person.id,contributor_name:person.name,creator_name:people[0].name,recipient_name:small(body.recipientName,80)||"someone special",occasion:small(body.occasion,80),token_hash:await tokenHash(randomToken())});
            if(writeError)return error("Couldn't prepare your review. Refresh and try again.",409);
          }
        }
        return answer({released:true});
      }

      if(action==="owner-create"||action==="owner-release") {
        const contributorId=small(body.contributorId,120);
        const contributorName=small(body.contributorName,60);
        const creatorName=small(body.creatorName,60)||"Someone special";
        const recipientName=small(body.recipientName,80)||"someone special";
        const occasion=small(body.occasion,80);
        const incoming=Array.isArray(body.parts)?body.parts:[];
        const creative=action==="owner-create"&&body.creative===true&&incoming.length===0;
        const release=action==="owner-release";
        if(!contributorId || !contributorName || (!creative&&!incoming.length) || incoming.length>16) return error("Choose the person's name and their script before inviting.");
        let parts:Part[]=incoming.map((p:unknown)=>({index:Number((p as Part)?.index),text:small((p as Part)?.text,6500)}));
        if(parts.some(p=>!Number.isInteger(p.index)||p.index<0||p.index>99||!p.text) || new Set(parts.map(p=>p.index)).size!==parts.length || parts.reduce((n,p)=>n+p.text.length,0)>25000) return error("The script needs valid, nonempty speaking parts.");
        // Owner cannot grant a contributor lines not in their own saved draft.
        const draft=keep.draft_project as {contributors?:{id:string;name:string}[];messageParagraphs?:string[];paragraphSpeakers?:string[]} | null;
        if(!draft?.contributors?.some(c=>c.id===contributorId && c.name.trim()===contributorName) ||
           parts.some(p=>draft.messageParagraphs?.[p.index]?.trim()!==p.text ||
           (draft.paragraphSpeakers?.[p.index] ?? draft.contributors?.[p.index%draft.contributors.length]?.id)!==contributorId)) {
          return error("The contributor or words have changed. Save your Keep and try again.",409);
        }
        const {data:existing}=await admin.from("keep_remote_invites").select("*").eq("keep_id",keepId).eq("contributor_id",contributorId).maybeSingle();
        const prior=existing as Invite|null;
        if(prior?.script_review_required&&!creative){
          if(!matchesDraft(prior,parts))return error("Your script has changed. Return to transcript review first.",409);
          if(release)return answer({released:true});
          if(!await recordingUnlocked(prior))return error("This person needs to approve their own words before recording.",409);
          if(new Date(prior.expires_at).getTime()<=Date.now()){
            const expiresAt=new Date(Date.now()+30*86400*1000).toISOString();
            const {error:renewError}=await admin.from("keep_remote_invites").update({expires_at:expiresAt}).eq("id",prior.id);
            if(renewError)throw renewError;
            return answer({url:await reusableUrl(prior),contributorName,expiresAt});
          }
          return answer({url:await reusableUrl(prior),contributorName,expiresAt:prior.expires_at});
        }
        // Re-sharing an active creative invitation must never replace its
        // original token, script, submitted memories, or uploads.
        if(creative&&prior?.creative_story){
          let expiresAt=prior.expires_at;
          if(new Date(expiresAt).getTime()<=Date.now()){
            // Re-sharing renews the existing link, never changes its token.
            expiresAt=new Date(Date.now()+30*86400*1000).toISOString();
            const {error:renewError}=await admin.from("keep_remote_invites").update({expires_at:expiresAt}).eq("id",prior.id).eq("token_hash",prior.token_hash);
            if(renewError)throw renewError;
          }
          return answer({url:await reusableUrl(prior),contributorName,expiresAt});
        }
        if(creative&&prior?.script_parts?.length){
          const saved=await recordingsFor([prior.id]);
          if(saved.length)return error("This contributor already recorded their message. Keep the original recording or start a new collaborative Keep.",409);
        }
        if(release&&(!prior?.creative_story?.completed||!parts.length))return error("This contributor has not submitted their memories.",409);
        // Publishing the same script again must preserve the guest's own reviewed edits.
        if(release&&equalParts(prior?.creative_base_parts,parts))return answer({released:true});
        const token=randomToken();
        const hash=await tokenHash(token);

        const originalParts=parts;
        if(!creative&&!release&&prior?.creative_base_parts&&equalParts(prior.creative_base_parts,parts))parts=prior.script_parts;
        const scriptChanged=!!existing && !equalParts(prior?.script_parts,parts);
        if(release&&prior?.script_parts?.length&&scriptChanged){
          // Changed creator drafts require an explicit new invite instead of silently replacing a reviewed script.
          return error("The already shared script has changed. Create a fresh recording invitation to publish the changes.",409);
        }
        const inviteValues={
          ...(existing?.id?{id:existing.id}:{}), keep_id:keepId,owner_id:user.id,contributor_id:contributorId,
          contributor_name:contributorName,creator_name:creatorName,recipient_name:recipientName,occasion,
          script_parts:parts,token_hash:release?prior!.token_hash:hash,pending_uploads:{},upload_attempts:0,pending_media:prior?.pending_media??{},media_upload_attempts:prior?.media_upload_attempts??0,
          ...(creative?{creative_story:prior?.creative_story??parseStory({relationship:body.relationship})}:{}),
          ...(!creative&&prior?.creative_story?{creative_base_parts:originalParts}:{}),
          expires_at:new Date(Date.now()+30*86400*1000).toISOString(),
          updated_at:new Date().toISOString(),
          ...(scriptChanged?{email_sent_at:null}:{})
        };
        const {data:invite,error:saveError}=await admin.from("keep_remote_invites").upsert(inviteValues,{onConflict:"keep_id,contributor_id"}).select("id").single();
        if(saveError||!invite) return error("Couldn't prepare that private invitation. Please retry.",500);
        if(scriptChanged) {
          const {error:clearError}=await admin.from("keep_remote_recordings").delete().eq("invite_id",invite.id);
          if(clearError) return error("The old script could not be retired. Try again.",500);
        }
        if(release)return answer({released:true});
        return answer({url:creative?await reusableUrl({id:invite.id,token_hash:hash}):invitationUrl(token),contributorName,expiresAt:inviteValues.expires_at});
      }

      if(action==="owner-revoke") {
        const inviteId=small(body.inviteId,80);
        if(!validUuid(inviteId)) return error("Invalid invitation.");
        const {data:invite}=await admin.from("keep_remote_invites").select("id").eq("id",inviteId).eq("owner_id",user.id).eq("keep_id",keepId).maybeSingle();
        if(!invite) return error("Invitation not found.",404);
        await admin.from("keep_remote_invites").delete().eq("id",invite.id).eq("owner_id",user.id);
        return answer({revoked:true});
      }

      const {data:invites,error:listError}=await admin.from("keep_remote_invites").select("*").eq("owner_id",user.id).eq("keep_id",keepId).order("created_at");
      if(listError) return error("Invitations could not be loaded.",500);
      const rows=(invites??[]) as Invite[];
      const recs=await recordingsFor(rows.map(row=>row.id));
      const media=await mediaFor(rows.map(row=>row.id));
      if(action==="owner-list") return answer({notificationsEnabled:!!(Deno.env.get("RESEND_API_KEY") && Deno.env.get("KEEP_EMAIL_FROM")),invites:await Promise.all(rows.map(async invite=>({
        id:invite.id,contributorId:invite.contributor_id,contributorName:invite.contributor_name,
        total:invite.script_parts.length,completed:completedIndices(invite,recs).length,
        expiresAt:invite.expires_at,emailSent:!!invite.email_sent_at,
        mediaCount:media.filter(item=>item.invite_id===invite.id).length,mediaEmailSent:!!invite.media_email_sent_at,
        reviewRequired:!!invite.script_review_required, approvedAt:invite.script_approved_at??null,
        selfDrafted:!!invite.self_drafted_at, creativeStory:invite.creative_story??null, creativeBaseParts:invite.creative_base_parts??null, parts:invite.script_parts,
        // Only authenticated owners of this Keep receive these private URLs.
        ...((invite.creative_story||invite.script_review_required)&&new Date(invite.expires_at).getTime()>Date.now()?{url:await reusableUrl(invite)}:{})
      })))});
      if(action==="owner-media"){
        const items:unknown[]=[];
        for(const invite of rows){
          for(const row of media.filter(item=>item.invite_id===invite.id)){
            if(!row.file_path.startsWith(user.id+"/remote/"+invite.id+"/moments/"))continue;
            const {data:signed,error:signError}=await admin.storage.from(BUCKET).createSignedUrl(row.file_path,900);
            if(signError||!signed?.signedUrl)return error("Couldn't retrieve contributed media. Try again.",500);
            items.push({
              id:row.id,contributorId:invite.contributor_id,contributorName:invite.contributor_name,
              name:row.original_name,kind:row.kind,mimeType:row.content_type,bytes:row.size_bytes,
              durationSec:row.duration_seconds,purpose:row.purpose??"moment",paragraphIndex:row.paragraph_index??null,framing:normalizeFraming(row.framing),
               signedUrl:signed.signedUrl,uploadedAt:row.uploaded_at
            });
          }
        }
        return answer({media:items});
      }
      if(action==="owner-download") {
        const items:unknown[]=[];
        for(const invite of rows) {
          const complete=completedIndices(invite,recs);
          for(const row of recs.filter(row=>row.invite_id===invite.id && complete.includes(row.paragraph_index))) {
            if(!row.file_path.startsWith(user.id+"/remote/"+invite.id+"/")) continue;
            const {data:signed,error:signError}=await admin.storage.from(BUCKET).createSignedUrl(row.file_path,900);
            if(signError||!signed?.signedUrl) return error("Unable to retrieve one recording. Try again.",500);
            items.push({
              paragraphIndex:row.paragraph_index,contributorId:invite.contributor_id,textFingerprint:row.text_fingerprint,
              signedUrl:signed.signedUrl,durationSec:row.duration_seconds,mimeType:row.content_type,
              originalText:invite.creative_base_parts?.find(part=>part.index===row.paragraph_index)?.text
            });
          }
        }
        return answer({recordings:items});
      }
    }

    const token=small(body.token,100);
    const invite=await loadInvite(token,action==="resolve"||action==="view-finished");
    if(!invite) return error("This private invitation has expired or is no longer available.",404);
    // A completed contributor can revisit a published Keep using their original
    // verified invitation, even after the editing window. Revoked links still
    // fail lookup. Expired invitations can never edit, record, or upload.
    const expired=new Date(invite.expires_at).getTime()<=Date.now();
    const keepForSpace=await ownedKeep(invite.keep_id,invite.owner_id);
    const published=keepForSpace?.status==="ready"&&keepForSpace.published_at?keepForSpace.published_project:undefined;
    const canView=!!published&&publishedMember(published,invite.contributor_id);
    if(!keepForSpace)return error("This Keep is no longer available.",404);
    const draft=keepForSpace.draft_project as CollaborationDraft|null;
    // Finished invitations are view-only, even when their older recording
    // window has not yet expired. Selective revisions still use the existing
    // draft workflow when the creator deliberately changes the saved script.
    if(action!=="resolve"&&action!=="view-finished"&&canView&&collaborationProgress(draft,[],[],invite.contributor_id,published)?.published)
      return error("This Keep is finished. Your contributor link is now for viewing only.",403);
    if(expired&&!canView)return error("This private invitation has expired or is no longer available.",404);
    if(action==="view-finished"){
      if(!canView||!keepForSpace?.recipient_token)return error("Your finished Keep is not available yet.",404);
      // Reuse the existing publication resolver (validates the manifest, signs
      // only its published media, and checks the exact film revision). Never
      // disclose the recipient token or trigger the recipient's first-view event.
      const response=await fetch(endpoint+"/functions/v1/keep-publish",{
        method:"POST",headers:{apikey:publishable,"Content-Type":"application/json"},
        body:JSON.stringify({action:"resolve",token:keepForSpace.recipient_token}),
      });
      if(!response.ok)return error("Your finished Keep could not open. Please try again.",response.status===404?404:503);
      const resolved=await response.json();
      // A concurrent new publication may have removed this contributor.
      if(!publishedMember(resolved.project,invite.contributor_id))return error("This contributor is no longer part of this Keep.",404);
      // Keep the card design accurate without disclosing checkout preferences.
      return answer({project:resolved.project,cardVariant:published?.keepOrder?.tier==="basic"?"basic":"signature"});
    }
    let collaboration=null;
    if(action==="resolve"&&keepForSpace){
      const draft=keepForSpace.draft_project as CollaborationDraft|null;
      if(draft?.collaborativeCreative||canView){
        const {data,error:issue}=await admin.from("keep_remote_invites").select("*").eq("keep_id",invite.keep_id).eq("owner_id",invite.owner_id);
        if(issue)throw issue;
        const rows=(data??[]) as Invite[];
        collaboration=collaborationProgress(expired?null:draft,rows,await recordingsFor(rows.map(row=>row.id)),invite.contributor_id,canView?published:undefined,publishedFilmStatus(canView?published:undefined));
        if(!collaboration)return error("This contributor is no longer part of this Keep.",404);
      }
    }
    if(canView&&(expired||collaboration?.published))return answer({
      creatorName:invite.creator_name,recipientName:invite.recipient_name,occasion:invite.occasion,
      contributorName:invite.contributor_name,expiresAt:invite.expires_at,mediaCount:0,
      parts:[],collaboration,readOnly:true,
    });
    const recordings=await recordingsFor([invite.id]);
    const complete=completedIndices(invite,recordings);
    const guestMedia=await mediaFor([invite.id]);
    if(action==="resolve") {
      // Give invited contributors the same photo/video guidance as the creator.
      // Read only the counts from the saved Keep; never expose other speakers'
      // words or their private media through a contributor token.
      const draft=keepForSpace?.draft_project as {
        independentContributions?:boolean;
        contributors?:{id:string}[]; messageParagraphs?:string[]; paragraphSpeakers?:string[];
        intent?:string; recipientFeelings?:string[]; occasionDetail?:string;
      } | null;
      const paragraphs=draft?.messageParagraphs??[];
      const contributors=draft?.contributors??[];
      const activeSpeakers=new Set(paragraphs.map((paragraph,index)=>{
        if(!paragraph?.trim())return "";
        return draft?.paragraphSpeakers?.[index] || contributors[index % Math.max(1,contributors.length)]?.id || "";
      }).filter(Boolean));
      const allWords=paragraphs.filter(part=>typeof part==="string" && part.trim()).join(" ");
      const fallbackWords=invite.script_parts.map(part=>part.text).join(" ");
      return answer({
        creatorName:invite.creator_name,recipientName:invite.recipient_name,
        occasion:invite.occasion,contributorName:invite.contributor_name,
        expiresAt:invite.expires_at,mediaCount:guestMedia.length,
        ...(collaboration?{collaboration}:{}),
        contributorCount:Math.max(1,draft?.independentContributions?contributors.length:activeSpeakers.size),
        totalWordCount:(allWords||fallbackWords).trim().match(/\S+/gu)?.length??0,
        creativeStory:invite.creative_story??null,
        ...(invite.creative_story ? {sharedIntent:small(draft?.intent,500),sharedFeelings:Array.isArray(draft?.recipientFeelings)?draft.recipientFeelings.filter(f=>typeof f==="string").slice(0,14).map(f=>small(f,40)):[],occasionDetail:small(draft?.occasionDetail,160)} : {}),
        reviewRequired:!!invite.script_review_required, approvedAt:invite.script_approved_at??null, recordingUnlocked:await recordingUnlocked(invite), selfDrafted:!!invite.self_drafted_at, independentContributions:!!draft?.independentContributions, ...(draft?.independentContributions?{lengthGuide:personalLengthGuide(Math.max(1,contributors.length))}:{}),
        parts:invite.script_parts.map(part=>({...part,completed:complete.includes(part.index)}))
      });
    }
    if(action==="save-story"){
      if(!invite.creative_story||invite.script_parts.length)return error("This interview is closed. Your speaking parts may be ready; refresh your invitation.",409);
      if(body.expectedStory&&JSON.stringify(parseStory(body.expectedStory))!==JSON.stringify(parseStory(invite.creative_story)))return error("Your draft changed on another device. Refresh your invitation before saving again.",409);
      const story=parseStory(body.story);
      if(!story.relationship)return error("Tell us your relationship to the recipient.");
      const {data,error:writeError}=await admin.from("keep_remote_invites").update({creative_story:story}).eq("id",invite.id).eq("token_hash",invite.token_hash).eq("script_parts","[]").eq("creative_story",JSON.stringify(invite.creative_story)).select("id").maybeSingle();
      if(writeError||!data)return error("Your words could not be saved. Refresh and try again.",409);
      return answer({story});
    }
    if(action==="self-draft"){
      const ownerDraft=(await ownedKeep(invite.keep_id,invite.owner_id))?.draft_project as CollaborationDraft|null;
      if(!ownerDraft?.independentContributions||!ownerDraft.contributors?.some(p=>p.id===invite.contributor_id))return error("This invitation does not use independent contributions.",409);
      // A contributor's own polished transcript, generated in their sitting.
      const parts=parseSelfDraft(body.parts);
      if(!parts)return error("Your words couldn't be prepared. Please try again; your answers are saved.",422);
      const decision=selfDraftDecision(invite,parts,recordings.length>0,Object.keys(invite.pending_uploads??{}).length>0);
      if(decision==="unchanged")return answer({saved:true});
      if(decision==="locked")return error("Your words are already approved or recorded. Refresh your invitation.",409);
      const {data:changed,error:writeError}=await admin.from("keep_remote_invites").update({
        script_parts:parts,creative_base_parts:parts,script_review_required:true,script_approved_at:null,self_drafted_at:new Date().toISOString(),
      }).eq("id",invite.id).eq("token_hash",invite.token_hash).eq("script_parts",JSON.stringify(invite.script_parts)).is("script_approved_at",null).eq("pending_uploads","{}").select("id").maybeSingle();
      if(writeError||!changed)return error("Your words changed on another device. Refresh and try again.",409);
      return answer({saved:true});
    }
    if(action==="review-parts"){
      if(!invite.creative_base_parts||!invite.script_parts.length)return error("Your words are not ready for review.",409);
      if((recordings.length&&!invite.script_review_required)||Object.keys(invite.pending_uploads??{}).length)return error("Your recording has already started. Ask the creator to update the script.",409);
      if(invite.script_review_required&&invite.script_approved_at)return error("Your words have already been approved. Ask the creator to reopen review if needed.",409);
      // Approve only the exact version that was shown to this contributor.
      if(invite.script_review_required&&(!Array.isArray(body.originalParts)||!equalParts(body.originalParts,invite.script_parts)))return error("Your words have changed. Refresh your invitation and review the latest version.",409);
      const proposed=Array.isArray(body.parts)?body.parts:[];
      const parts:Part[]=proposed.map((p:any)=>({index:Number(p.index),text:small(p.text,6500)}));
      if(parts.length!==invite.script_parts.length||parts.some((p,i)=>p.index!==invite.script_parts[i].index||!p.text)||parts.reduce((sum,p)=>sum+p.text.length,0)>25000)return error("Each speaking part must contain your words.");
      const reviewQuery=admin.from("keep_remote_invites").update({script_parts:parts,...(invite.script_review_required?{script_approved_at:new Date().toISOString()}: {})}).eq("id",invite.id).eq("token_hash",invite.token_hash).eq("script_parts",JSON.stringify(invite.script_parts)).eq("pending_uploads","{}");
      const {data:changed,error:writeError}=await (invite.script_review_required?reviewQuery.is("script_approved_at",null):reviewQuery).select("id").maybeSingle();
      if(writeError||!changed)return error("Your wording could not be saved. Try again.",500);
      return answer({saved:true});
    }
    if(action==="prepare-media"){
      const mime=small(body.mimeType,80).toLowerCase().split(";")[0];
      const format=mediaTypes[mime];
      const size=Number(body.size);
      const kind=small(body.kind,8);
      const name=small(body.fileName,110).replace(/[^a-zA-Z0-9 ._()-]/g,"_")||"Shared moment";
      const duration=kind==="video"?Number(body.durationSec):null;
      const purpose=small(body.purpose,12)==="selfie"?"selfie":"moment";
      const paragraphIndex=purpose==="selfie"?Number(body.paragraphIndex):null;
      if(!format||format.kind!==kind)return error("Please choose a supported photo or short video.",415);
      if(!Number.isFinite(size)||size<100||size>(kind==="video"?41943040:15728640))
        return error(kind==="video"?"Please share a video under 40 MB.":"Please share a photo under 15 MB.");
      if(purpose==="selfie"&&(kind!=="video"||!Number.isInteger(paragraphIndex)||!scriptPart(invite,paragraphIndex!)))
        return error("Selfie videos must belong to one of your assigned speaking parts.",403);
      if(kind==="video"&&(duration===null||!Number.isFinite(duration)||duration>(purpose==="selfie"?300:7200)||duration<=0))
        return error(purpose==="selfie"?"Please keep your selfie recording under five minutes.":"Choose a shorter source video, then trim your favorite 3–5 seconds in Keep.");
      if((invite.media_upload_attempts??0)>=60)return error("This link reached its upload limit. Ask for a fresh invitation.",429);
      if(purpose!=="selfie"&&guestMedia.filter(item=>(item.purpose??"moment")!=="selfie").length>=25)return error("You've shared 25 moments. The creator can add more from their own phone.");
      const mediaId=crypto.randomUUID();
      const filePath=`${invite.owner_id}/remote/${invite.id}/moments/${mediaId}.${format.ext}`;
      const {data:signed,error:signError}=await admin.storage.from(BUCKET).createSignedUploadUrl(filePath);
      if(signError||!signed?.signedUrl)return error("Couldn't prepare this photo or video. Try again.",500);
      const pending={...(invite.pending_media??{}),[mediaId]:{path:filePath,mime,kind:format.kind,name,size,duration,purpose,paragraphIndex,framing:purpose==="moment"?normalizeFraming(body.framing,duration):null,createdAt:Date.now()}};
      const {error:updateError}=await admin.from("keep_remote_invites").update({pending_media:pending,media_upload_attempts:(invite.media_upload_attempts??0)+1}).eq("id",invite.id);
      if(updateError)return error("Couldn't reserve the upload. Please retry.",500);
      return answer({signedUrl:signed.signedUrl,mediaId,path:filePath});
    }
    if(action==="complete-media"){
      const mediaId=small(body.mediaId,45);
      const pending=invite.pending_media?.[mediaId];
      if(!validUuid(mediaId)||!pending||pending.path!==body.path||Date.now()-pending.createdAt>7200000)
        return error("This upload has expired. Select the file again.",409);
      const filename=pending.path.split("/").at(-1)!;
      const folder=pending.path.slice(0,-filename.length-1);
      const {data:objects,error:storageError}=await admin.storage.from(BUCKET).list(folder,{limit:30,search:filename});
      const uploaded=objects?.find(item=>item.name===filename);
      const actualSize=Number(uploaded?.metadata?.size??0);
      if(storageError||!uploaded||actualSize<100||Math.abs(actualSize-pending.size)>1024||actualSize>(pending.kind==="video"?41943040:15728640))
        return error("The uploaded photo or video could not be verified. Try again.",409);
      const {error:writeError}=await admin.from("keep_remote_media").insert({
        id:mediaId,invite_id:invite.id,kind:pending.kind,file_path:pending.path,
        original_name:pending.name,content_type:pending.mime,size_bytes:actualSize,
        duration_seconds:pending.duration,purpose:pending.purpose??"moment",paragraph_index:pending.paragraphIndex??null,framing:normalizeFraming(pending.framing,pending.duration),
         uploaded_at:new Date().toISOString()
      });
      if(writeError)return error("Couldn't save this moment. Please retry.",500);
      const updated={...(invite.pending_media??{})};delete updated[mediaId];
      await admin.from("keep_remote_invites").update({pending_media:updated}).eq("id",invite.id);
      let emailSent=false;
      try{if(!invite.self_drafted_at)emailSent=await notifyOwner(invite,"media");}catch(problem){console.error("Keep media notification failed",problem);}
      return answer({saved:true,mediaId,count:guestMedia.length+1,emailSent});
    }
    if(action==="prepare-upload") {
      if(!await recordingUnlocked(invite))return error("Approve your own words before recording.",409);
      const index=Number(body.paragraphIndex);
      const part=scriptPart(invite,index);
      const size=Number(body.size);
      const mime=small(body.mimeType,100).toLowerCase().split(";")[0];
      if(!part) return error("This speaking part is not on your invitation.",403);
      if(!Number.isFinite(size)||size<100||size>20971520) return error("Choose an audio file under 20 MB.");
      if(!["audio/mp4","audio/x-m4a","audio/mpeg","audio/mp3","audio/wav","audio/x-wav","audio/webm","audio/ogg","audio/aac","application/octet-stream"].includes(mime))
        return error("Choose an audio recording in M4A, MP3, WAV, OGG or WebM format.");
      if(invite.upload_attempts>=40) return error("This link has reached its upload limit. Ask the creator for a new link.",429);
      const extension=mime.includes("webm")?"webm":mime.includes("ogg")?"ogg":mime.includes("wav")?"wav":mime.includes("mpeg")||mime.includes("mp3")?"mp3":"m4a";
      const filePath=`${invite.owner_id}/remote/${invite.id}/${crypto.randomUUID()}.${extension}`;
      const {data:signed,error:signError}=await admin.storage.from(BUCKET).createSignedUploadUrl(filePath);
      if(signError||!signed?.signedUrl) return error("Couldn't prepare your private upload. Please retry.",500);
      const pending={...(invite.pending_uploads??{}),[String(index)]:{path:filePath,mime,createdAt:Date.now(),text:part.text.trim()}};
      const reserve=admin.from("keep_remote_invites").update({pending_uploads:pending,upload_attempts:invite.upload_attempts+1}).eq("id",invite.id).eq("token_hash",invite.token_hash).eq("script_parts",JSON.stringify(invite.script_parts)).eq("pending_uploads",JSON.stringify(invite.pending_uploads??{}));
      const {data:reserved,error:updateError}=await (invite.script_approved_at?reserve.eq("script_approved_at",invite.script_approved_at):reserve.is("script_approved_at",null)).select("id").maybeSingle();
      if(updateError||!reserved) return error("Couldn't reserve upload. Please retry.",500);
      return answer({signedUrl:signed.signedUrl,path:filePath});
    }
    if(action==="complete-upload") {
      if(!await recordingUnlocked(invite))return error("Approve your own words before recording.",409);
      const index=Number(body.paragraphIndex);
      const expected=invite.pending_uploads?.[String(index)];
      const duration=Number(body.durationSec);
      if(!scriptPart(invite,index)||!expected||expected.path!==body.path||Date.now()-expected.createdAt>7200000||(expected.text&&expected.text!==scriptPart(invite,index)?.text.trim())) return error("Your upload needs to be restarted.",409);
      if(!Number.isFinite(duration)||duration<0.25||duration>600) return error("Recording length is invalid.");
      const path=expected.path;
      const filename=path.split("/").at(-1)!;
      const folder=path.slice(0,-filename.length-1);
      const {data:objects,error:storageError}=await admin.storage.from(BUCKET).list(folder,{limit:25,search:filename});
      const uploaded=objects?.find(item=>item.name===filename);
      const size=Number(uploaded?.metadata?.size??0);
      if(storageError||!uploaded||size<100||size>20971520) return error("We couldn't verify the uploaded audio. Please retry.",409);
      const part=scriptPart(invite,index)!;
      const {error:writeError}=await admin.from("keep_remote_recordings").upsert({
        invite_id:invite.id,paragraph_index:index,text_fingerprint:part.text.trim(),file_path:path,
        content_type:expected.mime,size_bytes:size,duration_seconds:duration,uploaded_at:new Date().toISOString()
      },{onConflict:"invite_id,paragraph_index"});
      if(writeError) return error("Couldn't save this recording. Please retry.",500);
      const pending={...(invite.pending_uploads??{})}; delete pending[String(index)];
      await admin.from("keep_remote_invites").update({pending_uploads:pending}).eq("id",invite.id);
      const nowRecorded=await recordingsFor([invite.id]);
      const completeNow=completedIndices(invite,nowRecorded);
      const finished=completeNow.length===invite.script_parts.length;
      let emailSent=false;
      if(finished) {
        try { emailSent=invite.self_drafted_at?await notifyCollaborationComplete(invite):await notifyOwner(invite); } catch (problem) {console.error("Email delivery failed",problem);}
      }
      return answer({saved:true,allFinished:finished,completed:completeNow.length,total:invite.script_parts.length,emailSent});
    }
    return error("Unknown action.",400);
  } catch (e) {
    console.error("keep remote voice endpoint error",e instanceof Error?e.message:"unknown");
    return error("We couldn't complete that request. Please try again.",500);
  }
});
