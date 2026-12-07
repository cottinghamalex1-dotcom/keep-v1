import { describe, expect, it, vi } from "vitest";
import { runKeepRepair } from "@/lib/keep-ai-repair";
import type { QualityIssue } from "@/lib/keep-editor-quality";

const captions: QualityIssue = {
  id: "caption-sync",
  category: "Captions",
  title: "Captions need another sync",
  detail: "",
  blocking: true,
  fix: "captions",
};
const voice: QualityIssue = {
  id: "voice-quiet",
  category: "Voice",
  title: "Some voice levels may be hard to hear",
  detail: "",
  fix: "voiceLevel",
};
const restore: QualityIssue = {
  id: "voice-read",
  category: "Voice",
  title: "Voice could not be checked",
  detail: "",
  blocking: true,
  fix: "restore",
};
const clipping: QualityIssue = {
  id: "voice-clipping",
  category: "Voice",
  title: "Voice may be distorted",
  detail: "",
};
function harness(initial: QualityIssue[], remaining: QualityIssue[] = []) {
  return {
    category: "all" as const,
    scan: vi.fn().mockResolvedValueOnce(initial).mockResolvedValue(remaining),
    fix: vi.fn().mockResolvedValue(true),
    canRebuildCaptions: vi.fn(() => true),
    save: vi.fn().mockResolvedValue(undefined),
    report: vi.fn().mockResolvedValue(undefined),
    onProgress: vi.fn(),
  };
}
describe("automatic repair orchestrator", () => {
  it("diagnoses, repairs, verifies the changed project, then saves", async () => {
    const o = harness([captions, voice]);
    o.scan.mockReset().mockResolvedValueOnce([captions, voice]).mockResolvedValueOnce([captions]).mockResolvedValue([]);
    expect(await runKeepRepair(o)).toEqual({
      status: "repaired",
      applied: ["Adjusted measured voice level", "Re-aligned captions to the recording"],
      remaining: [],
    });
    expect(o.scan).toHaveBeenCalledTimes(3);
    expect(o.fix.mock.calls).toEqual([[voice], [captions]]);
    expect(o.report.mock.calls.flat()).toEqual([
      "scan", "detected:caption-sync", "detected:voice-quiet",
      "repairing:voice-quiet", "applied:voice-quiet", "recheck",
      "repairing:caption-sync", "applied:caption-sync",
      "verified:voice-quiet", "verified:caption-sync", "saving", "saved",
    ]);
    expect(o.fix.mock.invocationCallOrder[1]).toBeLessThan(o.scan.mock.invocationCallOrder[2]!);
    expect(o.scan.mock.invocationCallOrder[2]).toBeLessThan(o.save.mock.invocationCallOrder[0]!);
  });
  it("does not change a clean Keep or create a support case for a general check", async () => {
    const o = harness([]);
    expect(await runKeepRepair(o)).toEqual({ status: "checked", applied: [], remaining: [] });
    expect(o.fix).not.toHaveBeenCalled();
    expect(o.save).not.toHaveBeenCalled();
  });
  it("restores originals before attempting caption alignment and deduplicates alignment", async () => {
    const o = harness([restore]);
    o.scan.mockReset().mockResolvedValueOnce([restore]).mockResolvedValueOnce([captions, { ...captions, id: "voice-clock" }]).mockResolvedValue([]);
    await runKeepRepair(o);
    expect(o.fix.mock.calls).toEqual([[restore], [captions]]);
  });
  it("escalates a repair that returned success but failed verification", async () => {
    const o = harness([captions], [captions]);
    expect((await runKeepRepair(o)).status).toBe("escalated");
    expect(o.report).toHaveBeenCalledWith("unresolved:caption-sync");
  });
  it("uses the actual recording when a customer says captions are off even if metadata passes", async () => {
    const o = { ...harness([]), category: "captions" as const };
    expect((await runKeepRepair(o)).status).toBe("repaired");
    expect(o.fix).toHaveBeenCalledWith(
      expect.objectContaining({ id: "caption-rebuild", fix: "captions" }),
    );
  });
  it("preserves intentionally disabled captions", async () => {
    const o = { ...harness([]), category: "captions" as const, canRebuildCaptions: () => false };
    expect((await runKeepRepair(o)).status).toBe("escalated");
    expect(o.fix).not.toHaveBeenCalled();
  });
  it("does not claim to fix audio distortion or unmeasurable symptoms", async () => {
    const o = { ...harness([clipping]), category: "voice" as const };
    expect((await runKeepRepair(o)).status).toBe("escalated");
    expect(o.fix).not.toHaveBeenCalled();
  });
  it("does not edit other settings during a targeted caption repair", async () => {
    const o = { ...harness([captions, voice], [voice]), category: "captions" as const };
    expect((await runKeepRepair(o)).status).toBe("repaired");
    expect(o.fix.mock.calls).toEqual([[captions]]);
  });
  it("escalates unsuccessful fixes without saving a claimed change", async () => {
    const o = harness([captions], [captions]);
    o.fix.mockRejectedValue(new Error("private data"));
    expect((await runKeepRepair(o)).status).toBe("escalated");
    expect(o.save).not.toHaveBeenCalled();
    expect(o.report).toHaveBeenCalledWith("failed:caption-sync");
    expect(JSON.stringify(o.report.mock.calls)).not.toContain("private data");
  });
  it("does not apply anything without an audit record", async () => {
    const o = harness([captions]);
    o.report.mockRejectedValue(new Error("offline"));
    await expect(runKeepRepair(o)).rejects.toThrow("offline");
    expect(o.fix).not.toHaveBeenCalled();
  });
  it("does not use an unrelated correction as proof that device playback was fixed", async () => {
    const o = { ...harness([voice]), category: "playback" as const };
    const result = await runKeepRepair(o);
    expect(result.status).toBe("escalated");
    expect(result.applied).toEqual(["Adjusted measured voice level"]);
  });
  it("does not loop on successful-looking fixes that leave the same fault", async () => {
    const o = harness([voice], [voice]);
    const result = await runKeepRepair(o);
    expect(result).toMatchObject({status:"escalated",applied:[]});
    expect(o.fix).toHaveBeenCalledTimes(1);
    expect(o.report).not.toHaveBeenCalledWith("verified:voice-quiet");
  });
  it("restores a missing source for a targeted caption complaint before aligning", async () => {
    const o = { ...harness([restore]), category: "captions" as const };
    o.scan.mockReset().mockResolvedValueOnce([restore]).mockResolvedValueOnce([captions]).mockResolvedValue([]);
    expect((await runKeepRepair(o)).status).toBe("repaired");
    expect(o.fix.mock.calls).toEqual([[restore], [captions]]);
  });
  it("does not unnecessarily re-transcribe locally recovered captions", async () => {
    const cached = {...captions, fix:"captionRestore" as const};
    const o = {...harness([cached]), category:"captions" as const};
    expect((await runKeepRepair(o)).status).toBe("repaired");
    expect(o.fix.mock.calls).toEqual([[cached]]);
  });
  it("can repair account backup without editing media or captions", async () => {
    const o = {...harness([]), category:"backup" as const};
    expect(await runKeepRepair(o)).toMatchObject({status:"repaired",applied:["Confirmed your draft is saved to your account"]});
    expect(o.fix).not.toHaveBeenCalled();
    expect(o.save).toHaveBeenCalledTimes(1);
    expect(o.report).toHaveBeenCalledWith("verified:backup");
  });
  it("will not save an incomplete draft even on an explicit backup request", async () => {
    const o = {...harness([restore]), category:"backup" as const};
    expect((await runKeepRepair(o)).status).toBe("escalated");
    expect(o.save).not.toHaveBeenCalled();
  });
  it("does not report a verified repair when cloud backup fails", async () => {
    const o = harness([captions]);
    o.save.mockRejectedValue(new Error("conflict"));
    await expect(runKeepRepair(o)).rejects.toThrow("conflict");
    expect(o.report).not.toHaveBeenCalledWith("saved");
  });
});
