import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const endpoint = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(endpoint, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const auth = createClient(endpoint, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
const bucket = admin.storage.from("keep-draft-media");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization,apikey,content-type", "Access-Control-Allow-Methods": "POST,OPTIONS" };
const response = (data: unknown, status = 200) => Response.json(data, { status, headers: { ...cors, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
const fail = (message: string, status = 400) => response({ error: message }, status);
const hex = (bytes: Uint8Array) => Array.from(bytes, v => v.toString(16).padStart(2,"0")).join("");
const hash = async (token: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
type Part = { index: number; text: string; originalAudioId: string };
type Take = { path: string; mime: string; durationSec: number };
type Pending = { path: string; mime: string; time: number };
type Redo = {
  id: string; keep_id: string; owner_id: string; contributor_id: string; contributor_name: string; recipient_name: string;
  token_hash: string; parts: Part[]; pending: Record<string, Pending>; recordings: Record<string, Take>;
  expires_at: string; completed_at: string | null; attempts: number;
};
type Draft = {
  contributors?: { id: string; name: string }[]; recipientName?: string; voiceRecordingLocation?: string;
  messageParagraphs?: string[]; paragraphSpeakers?: string[];
  voiceParts?: { paragraphIndex: number; textFingerprint: string; contributorId: string; audioId: string }[];
};
function partsFor(draft: Draft, id: string): Part[] {
  const people = draft.contributors ?? [];
  return (draft.messageParagraphs ?? []).flatMap((text, index) => {
    const speaker = draft.paragraphSpeakers?.[index] || people[index % Math.max(1,people.length)]?.id;
    if (speaker !== id || !text.trim()) return [];
    const take = draft.voiceParts?.find(p => p.paragraphIndex === index && p.contributorId === id && p.textFingerprint === text.trim());
    return [{ index, text: text.trim(), originalAudioId: take?.audioId ?? "" }];
  });
}
const sameParts = (a: Part[], b: Part[]) => a.length === b.length && a.every((p,i) => p.index === b[i]?.index && p.text === b[i]?.text && p.originalAudioId === b[i]?.originalAudioId);
const detail = (row: Redo) => ({ contributorName: row.contributor_name, recipientName: row.recipient_name,
  parts: row.parts.map(p => ({ index: p.index, text: p.text, completed: !!row.recordings[String(p.index)] })),
  finished: !!row.completed_at });
const status = (row: Redo) => ({ id: row.id, contributorId: row.contributor_id, contributorName: row.contributor_name,
  completed: !!row.completed_at, expiresAt: row.expires_at, count: Object.keys(row.recordings).length, total: row.parts.length });

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return fail("Method not allowed.",405);
  try {
    const body = await req.json();
    if (["owner-create","owner-status","owner-download"].includes(body.action)) {
      const bearer = req.headers.get("Authorization");
      if (!bearer?.startsWith("Bearer ")) return fail("Sign in to Keep first.",401);
      const { data: { user }, error: authError } = await auth.auth.getUser(bearer.slice(7));
      if (authError || !user) return fail("Sign in to Keep first.",401);
      const { data: keep, error: keepError } = await admin.from("keeps").select("id,draft_project").eq("id",body.keepId).eq("owner_id",user.id).maybeSingle();
      if (keepError || !keep) return fail("This Keep could not be found in your account.",404);
      const draft = keep.draft_project as Draft | null;
      if (!draft || draft.voiceRecordingLocation !== "remote") return fail("This is not a remote collaborative Keep.",409);
      const { data: rows, error: rowError } = await admin.from("keep_voice_redo").select("*").eq("keep_id",keep.id).eq("owner_id",user.id);
      if (rowError) throw rowError;
      const requests = (rows ?? []) as Redo[];
      const { data: invited, error: inviteError } = await admin.from("keep_remote_invites").select("contributor_id").eq("keep_id",keep.id).eq("owner_id",user.id);
      if (inviteError) throw inviteError;
      const people = (draft.contributors ?? []).slice(1).filter(p => invited?.some(i => i.contributor_id === p.id) && partsFor(draft,p.id).length && partsFor(draft,p.id).every(part => part.originalAudioId));
      if (body.action === "owner-status") return response({ people, requests: requests.map(status) });
      if (body.action === "owner-download") {
        const row = requests.find(r => r.id === body.requestId && r.completed_at);
        if (!row) return fail("The replacement is not finished.",409);
        if (!sameParts(row.parts,partsFor(draft,row.contributor_id))) return fail("The contributor's saved words or recording changed. Request a fresh take.",409);
        const recordings = await Promise.all(row.parts.map(async p => {
          const take = row.recordings[String(p.index)];
          if (!take) throw new Error("Missing completed take");
          const { data, error } = await bucket.createSignedUrl(take.path, 900);
          if (error || !data?.signedUrl) throw new Error("Unable to retrieve replacement take");
          return { ...p, contributorId: row.contributor_id, signedUrl: data.signedUrl, durationSec: take.durationSec, mimeType: take.mime };
        }));
        return response({ request: status(row), recordings });
      }
      const person = people.find(p => p.id === body.contributorId);
      if (!person) return fail("This contributor has no saved remote voice to replace.",409);
      const parts = partsFor(draft,person.id);
      const token = hex(crypto.getRandomValues(new Uint8Array(32)));
      const id = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + 7*86400000).toISOString();
      const { error } = await admin.from("keep_voice_redo").upsert({
        id, keep_id: keep.id, owner_id: user.id, contributor_id: person.id, contributor_name: person.name, recipient_name: draft.recipientName || "your loved one",
        token_hash: await hash(token), parts, pending: {}, recordings: {}, attempts: 0, completed_at: null, expires_at: expiresAt
      }, {onConflict:"keep_id,contributor_id"});
      if (error) throw error;
      return response({ url: "https://app.mykeepcard.com/contribute?redo=" + token, expiresAt, id });
    }
    // This separate capability can only read its speaker's exact script and
    // upload replacement audio. It cannot access collaboration/photos/accounts.
    if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token)) return fail("This recording link is invalid.",403);
    const { data, error: lookupError } = await admin.from("keep_voice_redo").select("*").eq("token_hash",await hash(body.token)).maybeSingle();
    if (lookupError) throw lookupError;
    const row = data as Redo | null;
    if (!row || Date.parse(row.expires_at) <= Date.now()) return fail("This recording link has expired. Ask the creator for a new one.",410);
    if (body.action === "resolve") return response(detail(row));
    const index = Number(body.paragraphIndex);
    const part = row.parts.find(p => p.index === index);
    if (!part) return fail("This part is not on your recording link.",403);
    if (row.completed_at || row.recordings[String(index)]) return fail("This recording is already saved.",409);
    if (body.action === "prepare") {
      const size = Number(body.size), mime = String(body.mimeType ?? "").split(";")[0].toLowerCase();
      if (!Number.isFinite(size) || size < 100 || size > 20971520 || !["audio/mp4","audio/x-m4a","audio/mpeg","audio/mp3","audio/wav","audio/x-wav","audio/webm","audio/ogg","audio/aac","application/octet-stream"].includes(mime)) return fail("Choose an audio recording under 20 MB.");
      if (row.attempts >= 80) return fail("This link reached its upload limit. Ask for a new one.",429);
      const ext = mime.includes("webm") ? "webm" : mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : mime.includes("mp3") || mime.includes("mpeg") ? "mp3" : "m4a";
      const path = `${row.owner_id}/remote/redo/${row.id}/${crypto.randomUUID()}.${ext}`;
      const { data: signed, error } = await bucket.createSignedUploadUrl(path);
      if (error || !signed?.signedUrl) return fail("Couldn't prepare your private recording. Retry.",500);
      const pending = { ...row.pending, [String(index)]: { path, mime, time: Date.now() } };
      const { data: updated, error: writeError } = await admin.from("keep_voice_redo").update({ pending, attempts: row.attempts+1 }).eq("id",row.id).eq("token_hash",row.token_hash).eq("attempts",row.attempts).eq("recordings",JSON.stringify(row.recordings)).is("completed_at",null).select("id").maybeSingle();
      if (writeError || !updated) return fail("The recording changed. Retry the upload.",409);
      return response({ signedUrl: signed.signedUrl, path });
    }
    if (body.action === "complete") {
      const expected = row.pending[String(index)], durationSec = Number(body.durationSec);
      if (!expected || expected.path !== body.path || Date.now()-expected.time > 7200000 || !Number.isFinite(durationSec) || durationSec < .25 || durationSec > 600) return fail("This upload needs to be restarted.",409);
      const filename = expected.path.split("/").at(-1)!;
      const { data: files, error } = await bucket.list(expected.path.slice(0,-filename.length-1), { limit: 25, search: filename });
      const size = Number(files?.find(f => f.name === filename)?.metadata?.size ?? 0);
      if (error || size < 100 || size > 20971520) return fail("The audio wasn't fully uploaded. Retry.",409);
      const recordings = { ...row.recordings, [String(index)]: { path: expected.path, mime: expected.mime, durationSec } };
      const pending = { ...row.pending }; delete pending[String(index)];
      const completed_at = row.parts.every(p => !!recordings[String(p.index)]) ? new Date().toISOString() : null;
      const { data: saved, error: writeError } = await admin.from("keep_voice_redo").update({ recordings, pending, completed_at }).eq("id",row.id).eq("token_hash",row.token_hash).eq("attempts",row.attempts).eq("recordings",JSON.stringify(row.recordings)).is("completed_at",null).select("*").maybeSingle();
      if (writeError || !saved) return fail("Couldn't save the take. Retry.",409);
      return response(detail(saved as Redo));
    }
    return fail("Unknown recording action.");
  } catch (error) {
    console.error("keep voice redo", error instanceof Error ? error.message : "request failed");
    return fail("Keep couldn't complete that request. Please try again.",500);
  }
});
