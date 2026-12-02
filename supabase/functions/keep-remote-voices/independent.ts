// Independent contribution rules (V2). Every contributor finishes their own
// words, approval and recording in one sitting. Nobody waits on anyone else.
// Pure functions only: shared by the edge function and the browser tests.
export type Part = { index: number; text: string };
export type IndependentInvite = {
  id: string; contributor_id: string; script_parts: Part[];
  creative_base_parts?: Part[] | null; script_review_required?: boolean;
  script_approved_at?: string | null; self_drafted_at?: string | null;
  creative_story?: { completed?: boolean } | null;
};
export type SourceRecording = { invite_id: string; paragraph_index: number; text_fingerprint: string; duration_seconds?: number };

const same = (a: Part[] | null | undefined, b: Part[]) => !!a && a.length === b.length &&
  a.every((p, i) => p.index === b[i]?.index && p.text.trim() === b[i]?.text.trim());

/** Recording opens as soon as THIS person approved their own current words. */
export function ownRecordingUnlocked(invite: IndependentInvite, assignedFromDraft: Part[]): boolean {
  if (!invite.script_review_required) return true;
  if (!invite.script_approved_at || !invite.script_parts.length) return false;
  // Self-drafted words are authoritative for that contributor; legacy invites
  // must still match the creator's assigned draft so stale words can't record.
  if (invite.self_drafted_at) return true;
  return assignedFromDraft.length > 0 && (same(invite.creative_base_parts, assignedFromDraft) || same(invite.script_parts, assignedFromDraft));
}

/** A contributor is done when every approved part has audio of exactly that text. */
export function contributionComplete(invite: IndependentInvite, recordings: SourceRecording[]): boolean {
  if (!invite.script_parts.length) return false;
  if (invite.script_review_required && !invite.script_approved_at) return false;
  return invite.script_parts.every(part => recordings.some(r =>
    r.invite_id === invite.id && r.paragraph_index === part.index && r.text_fingerprint === part.text.trim()));
}

/** Validate a personal transcript before storing it. Never accepts raw Q&A. */
export function parseSelfDraft(value: unknown): Part[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 6) return null;
  const parts = value.map((p, index) => ({ index, text: typeof p?.text === "string" ? p.text.trim() : "" }));
  if (parts.some(p => !p.text || p.text.length > 6500 || /^(q|question|a|answer)\s*[:\-]/im.test(p.text))) return null;
  if (parts.reduce((n, p) => n + p.text.length, 0) > 20000) return null;
  return parts;
}

/** Whether a self-draft may (re)write this invite. Idempotent for the same text. */
export function selfDraftDecision(invite: IndependentInvite, parts: Part[], hasRecordings: boolean, hasPendingUploads: boolean):
  "write" | "unchanged" | "locked" {
  if (same(invite.script_parts, parts) && invite.self_drafted_at) return "unchanged";
  if (!invite.creative_story?.completed) return "locked";
  // Recorded or approved words are never replaced by a new generation.
  if (hasRecordings || hasPendingUploads || invite.script_approved_at) return "locked";
  if (invite.script_parts.length && !invite.self_drafted_at) return "locked"; // creator-assigned legacy words
  return "write";
}

/** Gentle, non-destructive length guidance for a 1.5–2 minute group Keep. */
export function personalLengthGuide(people: number) {
  const n = Math.max(1, Math.floor(people));
  return n === 1 ? {minSeconds:105,maxSeconds:120} : n === 2 ? {minSeconds:55,maxSeconds:65} : n === 3 ? {minSeconds:40,maxSeconds:50} : n === 4 ? {minSeconds:35,maxSeconds:45} : {minSeconds:30,maxSeconds:40};
}

export type CompletionSummary = { completed: number; total: number; allComplete: boolean };
export function completionSummary(flags: boolean[]): CompletionSummary {
  const completed = flags.filter(Boolean).length;
  return { completed, total: flags.length, allComplete: flags.length > 1 && completed === flags.length };
}

// ---- Assembly: ordering references to real recordings, never new words ----
export type AssemblySource = { contributorId: string; inviteId?: string; index: number; text: string; audioRef: string; durationSec: number };
export type AssemblyPlan = { order: { contributorId: string; index: number }[] };
export type AssembledSegment = AssemblySource;

/**
 * Turns an ordering plan into segments. Every segment is an exact source
 * recording with its own text, so captions stay aligned to real audio.
 * Unknown, duplicated or rewritten references are rejected; sources the plan
 * forgot are appended (never silently dropped). Removal is a separate,
 * explicit creator action (`removeSegments`).
 */
export function assembleFromSources(sources: AssemblySource[], plan: AssemblyPlan | null): AssembledSegment[] {
  const key = (s: { contributorId: string; index: number }) => s.contributorId + "#" + s.index;
  const byKey = new Map(sources.map(s => [key(s), s]));
  const seen = new Set<string>();
  const out: AssembledSegment[] = [];
  for (const ref of plan?.order ?? []) {
    const k = key(ref);
    const source = byKey.get(k);
    if (!source || seen.has(k)) continue;
    seen.add(k); out.push(source);
  }
  for (const s of sources) if (!seen.has(key(s))) { seen.add(key(s)); out.push(s); }
  return out;
}
export function removeSegments(segments: AssembledSegment[], remove: { contributorId: string; index: number }[]) {
  const drop = new Set(remove.map(r => r.contributorId + "#" + r.index));
  return segments.filter(s => !drop.has(s.contributorId + "#" + s.index));
}
/** Stable signature so repeated assembly requests are idempotent. */
export const assemblySignature = (segments: AssembledSegment[]) =>
  segments.map(s => [s.contributorId, s.index, s.audioRef, s.text.trim()].join("::")).join("\n");
