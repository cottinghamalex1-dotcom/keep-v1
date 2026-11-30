import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as lengthPolicy from "../../supabase/functions/keep-ai/length-policy";
import * as interviewPolicy from "../../supabase/functions/keep-ai/interview-policy";
function mockEdge(outputs: unknown[]) {
  let handler!: (request: Request) => Promise<Response>;
  const requests: { instructions: string; input: string; text: { format: { name: string } } }[] = [];
  const fetch = vi.fn(async (_url: string, options: RequestInit) => {
    requests.push(JSON.parse(String(options.body)));
    return new Response(JSON.stringify({ output_text: JSON.stringify(outputs.shift()) }), { status: 200 });
  });
  const source = readFileSync("supabase/functions/keep-ai/index.ts", "utf8");
  const transpiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(transpiled, {
    exports: {}, Request, Response, console, fetch,
    require: (specifier: string) => specifier.includes("length-policy") ? lengthPolicy : specifier.includes("interview-policy") ? interviewPolicy : {},
    Deno: { env: { get: (key: string) => ({ SUPABASE_PUBLISHABLE_KEYS: '{"test":"local-test-key"}', OPENAI_API_KEY: "mock-only" } as Record<string, string>)[key] }, serve: (fn: typeof handler) => { handler = fn; } },
  });
  const post = (body: unknown) => handler(new Request("http://localhost/keep-ai", { method: "POST", headers: { "Content-Type": "application/json", apikey: "local-test-key" }, body: JSON.stringify(body) }));
  return { post, requests, fetch };
}
const context = { answers: [{ question: "What matters?", transcript: "A kind friend who helped at work." }] };
const original = "Celebrate kindness and help at work.";
const approved = "Celebrate kindness.";
describe("reviewed summary edge handler (mocked model, no network)", () => {
  it("validates the adjustment and returns a proposed summary only", async () => {
    const edge = mockEdge([{ summary: approved }]);
    const response = await edge.post({ ...context, action: "refine_summary", summary: original, instruction: "Remove work." });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ summary: approved });
    expect(JSON.parse(edge.requests[0]!.input)).toMatchObject({ currentSummary: original, adjustment: "Remove work." });
    expect(edge.requests[0]!.instructions).toContain("Change only the words, sentences, facts, or emphasis necessary");
    expect((await edge.post({ action: "refine_summary", summary: original, instruction: "" })).status).toBe(400);
    expect(edge.fetch).toHaveBeenCalledTimes(1);
  });
  it("passes explicit deletions into drafting and subsequent short-draft expansion", async () => {
    const edge = mockEdge([{ paragraphs: [approved] }, { paragraphs: [approved] }]);
    const response = await edge.post({ ...context, action: "draft", approvedSummary: approved, originalSummary: original });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ paragraphs: [approved] });
    expect(edge.requests.map(request => request.text.format.name)).toEqual(["keep_message_draft", "keep_message_expanded"]);
    expect(JSON.parse(edge.requests[0]!.input)).toMatchObject({ ...context, approvedSummary: approved, originalSummary: original });
    expect(JSON.parse(edge.requests[1]!.input).context).toMatchObject({ approvedSummary: approved, originalSummary: original });
    for (const request of edge.requests) expect(request.instructions).toContain("Do not resurrect corrected, removed, or rejected themes");
  });
});
