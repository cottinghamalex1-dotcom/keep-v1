import type { KeepSession } from "./keep-cloud";
import { keepCommerceRequest } from "./keep-commerce-client";
import type { QualityIssue } from "./keep-editor-quality";

export const REPAIR_CATEGORIES = [
  { value: "all", label: "Check my entire Keep" },
  { value: "captions", label: "Captions are missing or out of sync" },
  { value: "voice", label: "Voice sounds wrong or is too quiet" },
  { value: "music", label: "Music or sound balance" },
  { value: "memories", label: "Photos, videos or framing" },
  { value: "backup", label: "Saving or account backup" },
  { value: "playback", label: "Playback or something else" },
] as const;
export type RepairCategory = (typeof REPAIR_CATEGORIES)[number]["value"];
export type RepairStatus = "running" | "checked" | "repaired" | "escalated" | "interrupted";
export type RepairEvent = { at: string; code: string };
export type RepairRecord = {
  id: string;
  keep_id: string | null;
  owner_id: string | null;
  category: RepairCategory;
  stage: string;
  status: RepairStatus;
  events: RepairEvent[];
  ticket_id: string | null;
  created_at: string;
  updated_at: string;
};
export type RepairOutcome = {
  status: Exclude<RepairStatus, "running" | "interrupted">;
  applied: string[];
  remaining: QualityIssue[];
  /** Confirmed case reference, populated only after the server acknowledges it. */
  ticketId?: string;
};
export const repairCategoryLabel = (category: RepairCategory) =>
  REPAIR_CATEGORIES.find((c) => c.value === category)?.label ?? "Keep check";
export const repairStatusLabel = (status: RepairStatus) =>
  ({
    running: "In progress",
    checked: "Checked",
    repaired: "Repaired",
    escalated: "Needs support",
    interrupted: "Interrupted",
  })[status];
export const repairEventLabel = (code: string) => {
  const [action, detail] = code.split(":");
  const labels: Record<string, string> = {
    started: "Repair requested",
    scan: "Diagnosing saved Keep",
    recheck: "Re-checking after repairs",
    saving: "Backing up changes",
    saved: "Draft saved to account",
    error: "Repair could not finish",
    checked: "Checks completed",
    repaired: "Repair verified",
    escalated: "Escalated to support",
    interrupted: "Repair interrupted",
    "caption-rebuild": "Caption re-alignment requested",
    detected: "Detected",
    repairing: "Attempting",
    applied: "Applied",
    unresolved: "Still needs review",
    verified: "Verified correction",
    failed: "Could not repair",
  };
  return (labels[action!] ?? "Update") + (detail ? " · " + detail.replace(/-/g, " ") : "");
};
type RepairRequest = {
  p_action: "start" | "event" | "finish";
  p_id: string;
  p_keep_id?: string;
  p_category?: RepairCategory;
  p_stage?: string;
  p_value?: string;
};
export async function repairRequest(session: KeepSession, body: RepairRequest) {
  // Requests are idempotent on the server. Retry transient disconnects and
  // ambiguous timeouts with the same repair UUID, never a new support case.
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      return await keepCommerceRequest<RepairRecord>("/rest/v1/rpc/keep_ai_repair", session, {
        method: "POST",
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      if (attempt >= 2 || (!(error instanceof TypeError) &&
          !(error instanceof Error && /abort|network|fetch|timeout|gateway|temporar/i.test(error.message)))) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    } finally {
      clearTimeout(timeout);
    }
  }
}

type RepairOptions = {
  category: RepairCategory;
  scan: () => Promise<QualityIssue[]>;
  fix: (issue: QualityIssue) => Promise<boolean>;
  canRebuildCaptions: () => boolean;
  save: () => Promise<void>;
  report: (code: string) => Promise<void>;
  onProgress: (message: string) => void;
};

/** Only the existing measured, allow-listed repairs can run. No generated
 * instructions, arbitrary edits, media substitution, or publication. */
export async function runKeepRepair(o: RepairOptions): Promise<RepairOutcome> {
  const { category, onProgress } = o;
  const logged = new Set<string>();
  const report = async (code: string) => {
    // One event per distinct finding/action, plus a bounded set of rechecks.
    if (logged.has(code)) return;
    await o.report(code);
    logged.add(code);
  };
  const relevant = (issue: QualityIssue) =>
    category === "all" || category === "playback" ||
    (category === "memories" ? ["Memories", "Style"].includes(issue.category)
      : issue.category.toLowerCase() === category ||
        (category === "captions" && (issue.id === "voice-clock" || (issue.category === "Voice" && issue.fix === "restore"))) ||
        (category === "voice" && issue.id === "levels"));
  const scan = async (first: boolean) => {
    await report(first ? "scan" : "recheck");
    onProgress(first ? "Checking your Keep…" : "Verifying repairs and checking for related issues…");
    const issues = await o.scan();
    for (const i of issues) await report("detected:" + i.id);
    return issues;
  };
  let remaining = await scan(true);
  // A backup request explicitly authorizes saving the current complete draft.
  // The same optimistic revision check prevents a second device's edits from
  // being overwritten. Never write a draft with unresolved blocking faults.
  if (category === "backup") {
    if (remaining.some(i => i.blocking)) {
      for (const issue of remaining) await report("unresolved:" + issue.id);
      return {status: "escalated", applied: [], remaining};
    }
    await report("repairing:backup");
    onProgress("Checking your account backup…");
    remaining = await scan(false);
    if (remaining.some(i => i.blocking)) {
      for (const issue of remaining) await report("unresolved:" + issue.id);
      return {status: "escalated", applied: [], remaining};
    }
    await report("saving");
    await o.save();
    await report("saved");
    await report("applied:backup");
    await report("verified:backup");
    return {status: "repaired", applied: ["Confirmed your draft is saved to your account"], remaining};
  }
  const attempted = new Set<string>();
  const applied: QualityIssue[] = [];
  const failed: QualityIssue[] = [];
  const keyFor = (i: QualityIssue) => i.fix === "restore" ? i.id : i.fix!;
  // Sources and measured clocks are dependencies of downstream fixes. Scan
  // again after recovery before deciding which other corrections are needed.
  const priority = (i: QualityIssue) => i.fix === "restore" ? 0
    : ["videoMetadata", "voiceClock", "levels", "captionStyle", "voiceLevel"].includes(i.fix!) ? 1 : 2;
  let captionHandled = false;
  for (let pass = 0; pass < 5; pass++) {
    const candidates = remaining.filter(i => relevant(i) && i.fix && !attempted.has(keyFor(i)));
    // A targeted caption complaint permits a real audio alignment even if
    // existing metadata passes. Do it once, after restoring sources/clocks.
    if (category === "captions" && !captionHandled && o.canRebuildCaptions() &&
        !candidates.some(i => i.fix === "captions" || i.fix === "captionRestore")) {
      candidates.push({ id: "caption-rebuild", category: "Captions",
        title: "Re-align captions to your voice", detail: "", fix: "captions" });
    }
    if (!candidates.length) break;
    const minPriority = Math.min(...candidates.map(priority));
    const batch = candidates.filter(i => priority(i) === minPriority);
    for (const i of batch) {
      const key = keyFor(i);
      if (attempted.has(key)) continue;
      attempted.add(key);
      if (i.fix === "captions" || i.fix === "captionRestore") captionHandled = true;
      await report("repairing:" + i.id);
      onProgress(i.title + "…");
      let ok = false;
      try { ok = await o.fix(i); } catch { /* Do not log raw user data. */ }
      (ok ? applied : failed).push(i);
      await report((ok ? "applied:" : "failed:") + i.id);
    }
    remaining = await scan(false);
  }
  const stillPresent = (i: QualityIssue) => remaining.some(r =>
    r.id === i.id || (i.fix === "captions" && r.fix === "captions"));
  const verified = applied.filter(i => !stillPresent(i));
  for (const i of verified) await report("verified:" + i.id);
  for (const i of remaining) await report("unresolved:" + i.id);
  if (applied.length) {
    await report("saving");
    onProgress("Saving your repaired Keep…");
    await o.save();
    await report("saved");
  }
  const stillNeedsHelp = new Set([
    "silent-voice", "voice-clipping", "voice-uneven", "voice-quiet", "balance", "media-unverified",
  ]);
  const needsHelp =
    failed.some(stillPresent) ||
    applied.some(stillPresent) ||
    remaining.some(i => i.blocking || (category === "all" && stillNeedsHelp.has(i.id)) ||
      (category !== "all" && relevant(i))) ||
    // A device playback complaint needs human/user confirmation. A corrected
    // crop or volume alone cannot prove the reported playback symptom is gone.
    category === "playback" ||
    (category !== "all" && verified.length === 0) ||
    (failed.length > 0 && !verified.length);
  const repairedLabel: Partial<Record<NonNullable<QualityIssue["fix"]>, string>> = {
    restore: "Restored original media", captions: "Re-aligned captions to the recording",
    captionRestore: "Restored missing captions from saved word timing",
    voiceClock: "Corrected recording and film duration", videoMetadata: "Corrected video clip timing",
    voiceLevel: "Adjusted measured voice level", balance: "Balanced music and voice",
    framing: "Corrected invalid framing and timing", levels: "Corrected unsupported sound settings",
    style: "Restored a supported visual style", captionStyle: "Corrected caption layout",
  };
  return {
    status: needsHelp ? "escalated" : verified.length ? "repaired" : "checked",
    applied: [...new Set(verified.map(i => repairedLabel[i.fix!] ?? i.title))],
    remaining,
  };
}
