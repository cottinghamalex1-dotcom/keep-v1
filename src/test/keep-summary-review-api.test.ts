import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchDraft, fetchSummaryRefinement } from "@/lib/keep-ai";
const context = {
  recipientName: "Example", relationship: "Friend", occasion: "Birthday", intent: "Celebrate a friend",
  answers: [{ question: "What matters?", transcript: "Kindness and help at work." }],
};
const mockResponse = (value: unknown) => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(value), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
afterEach(() => vi.unstubAllGlobals());
describe("summary review AI requests", () => {
  it("passes both the approved direction and original summary alongside the untouched interview", async () => {
    const fetch = mockResponse({ paragraphs: ["I admire your kindness."] });
    await expect(fetchDraft({ ...context, approvedSummary: "Celebrate kindness.", originalSummary: "Celebrate kindness and work." })).resolves.toEqual(["I admire your kindness."]);
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({ action: "draft", ...context, approvedSummary: "Celebrate kindness.", originalSummary: "Celebrate kindness and work." });
  });
  it("asks for a targeted refinement of the current summary, not a new interview", async () => {
    const fetch = mockResponse({ summary: "  Celebrate kindness.  " });
    await expect(fetchSummaryRefinement(context, "Celebrate kindness and work.", "Remove work.")).resolves.toBe("Celebrate kindness.");
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({ action: "refine_summary", ...context, summary: "Celebrate kindness and work.", instruction: "Remove work." });
  });
  it("rejects an empty suggestion", async () => {
    mockResponse({ summary: "  " });
    await expect(fetchSummaryRefinement(context, "Celebrate kindness.", "Remove something.")).rejects.toThrow();
  });
});
