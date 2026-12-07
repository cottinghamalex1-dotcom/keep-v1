import type { KeepSession } from "./keep-cloud";
import { keepCommerceRequest } from "./keep-commerce-client";
import type { QualityIssue } from "./keep-editor-quality";

export const REPAIR_CATEGORIES = [
  { value: "all", label: "Check my entire Keep" },
  { value: "captions", label: "Captions are missing or out of sync" },
  { value: "voice", label: "Voice sounds wrong or is too quiet" },
  { value: "music", label: "Music or sound balance" },
  { value: "memories", label: "Photos, videos or framing" },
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
export function repairRequest(session: KeepSession, body: RepairRequest) {
  return keepCommerceRequest<RepairRecord>("/rest/v1/rpc/keep_ai_repair", session, {
    method: "POST",
    body: JSON.stringify(body),
  });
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
  const { category, report, onProgress } = o;
  const relevant = (issue: QualityIssue) =>
    category === "all" ||
    category === "playback" ||
    (category === "memories"
      ? ["Memories", "Style"].includes(issue.category)
      : issue.category.toLowerCase() === category);
  const scan = async (code: string) => {
    await report(code);
    onProgress(code === "scan" ? "Checking your Keep…" : "Verifying the repairs…");
    return o.scan();
  };
  const initial = await scan("scan");
  for (const i of initial) await report("detected:" + i.id);
  const candidates = initial.filter((i) => relevant(i) && i.fix);
  // A creator may hear a synchronization issue even when metadata passes.
  // Re-align from the original recording only on an explicit caption request.
  if (
    category === "captions" &&
    o.canRebuildCaptions() &&
    !candidates.some((i) => i.fix === "captions")
  ) {
    candidates.push({
      id: "caption-rebuild",
      category: "Captions",
      title: "Re-align captions to your voice",
      detail: "",
      fix: "captions",
    });
  }
  // Restore sources before asking the caption/audio engine to read them.
  candidates.sort((a, b) => Number(b.fix === "restore") - Number(a.fix === "restore"));
  const seen = new Set<string>();
  const applied: QualityIssue[] = [];
  let failed = false;
  for (const i of candidates) {
    const key = i.fix === "restore" ? i.id : i.fix!;
    if (seen.has(key)) continue;
    seen.add(key);
    await report("repairing:" + i.id);
    onProgress(i.title + "…");
    let ok = false;
    try {
      ok = await o.fix(i);
    } catch {
      /* No raw errors or personal data in audit history. */
    }
    if (ok) applied.push(i);
    else failed = true;
    await report((ok ? "applied:" : "failed:") + i.id);
  }
  // Check the actual committed result, not just the success return value.
  const remaining = candidates.length ? await scan("recheck") : initial;
  for (const i of remaining) await report("unresolved:" + i.id);
  if (applied.length) {
    await report("saving");
    onProgress("Saving your repaired Keep…");
    await o.save();
    await report("saved");
  }
  // User-reported symptoms we cannot measure must not be marked as fixed.
  const stillNeedsHelp = new Set([
    "silent-voice",
    "voice-clipping",
    "voice-uneven",
    "voice-quiet",
    "balance",
  ]);
  const needsHelp =
    failed ||
    remaining.some(
      (i) =>
        i.blocking ||
        (category === "all" && stillNeedsHelp.has(i.id)) ||
        (category !== "all" && relevant(i)),
    ) ||
    (category !== "all" && applied.length === 0);
  return {
    status: needsHelp ? "escalated" : applied.length ? "repaired" : "checked",
    applied: applied
      .filter(
        (i) =>
          !remaining.some((r) => r.id === i.id || (i.fix === "captions" && r.fix === "captions")),
      )
      .map((i) => i.title),
    remaining,
  };
}
