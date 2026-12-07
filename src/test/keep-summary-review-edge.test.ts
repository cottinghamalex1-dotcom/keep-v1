import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as lengthPolicy from "../../supabase/functions/keep-ai/length-policy";
import * as interviewPolicy from "../../supabase/functions/keep-ai/interview-policy";
function mockEdge(outputs: unknown[]) {
  let handler!: (request: Request) => Promise<Response>;
  const requests: { instructions: string; input: string; text: { format: { name: string; schema?: { properties: Record<string, unknown> } } } }[] = [];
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

describe("ideal-length revision and voice safeguards", () => {
  const words = (n: number) => Array(n).fill("word").join(" ");
  const request = { ...context, action:"revise", scope:"message", instruction:lengthPolicy.KEEP_IDEAL_REVISION_ACTION, paragraphIndex:0 };
  const revision = (paragraphs: string[]) => ({paragraphs,changedIndexes:[0,1],note:"Refined."});
  it("shortens a long transcript toward the sweet spot, retrying once if necessary", async () =>{
    const edge=mockEdge([revision([words(210),words(210)]),revision([words(168),words(167)])]);
    const result=await edge.post({...request,messageParagraphs:[words(350),words(350)]});
    expect(result.status).toBe(200);
    expect((await result.json()).paragraphs).toEqual([words(168),words(167)]);
    expect(edge.requests).toHaveLength(2);
    expect(JSON.parse(edge.requests[0]!.input)).toMatchObject({currentWordCount:700,preferredWordCount:335,validWordRange:[320,350]});
    expect(edge.requests[1]!.instructions).toContain("420 words");
    expect(edge.requests[0]!.text.format.schema?.properties["paragraphs"]).toMatchObject({required:["p0","p1"],additionalProperties:false,properties:{p0:{type:"string",pattern:expect.stringContaining("{0,174}")},p1:{type:"string"}}});
    expect(JSON.parse(edge.requests[1]!.input)).toMatchObject({previousRevision:[words(210),words(210)],paragraphWordTargets:[168,167]});
  });
  it("expands a short transcript when enough real material exists", async () =>{
    const edge=mockEdge([{paragraphs:{p0:words(165),p1:words(170)},changedIndexes:[0,1],note:"Refined."}]);
    const result=await edge.post({...request,messageParagraphs:[words(70),words(80)]});
    expect(result.status).toBe(200);
    expect((await result.json()).paragraphs).toEqual([words(165),words(170)]);
    expect(edge.requests[0]!.instructions).toContain("Never pad, repeat, or invent");
  });
  it("does not rewrite an already ideal transcript", async () =>{
    const edge=mockEdge([]);
    const paragraphs=[words(168),words(167)];
    const result=await edge.post({...request,messageParagraphs:paragraphs});
    expect(await result.json()).toMatchObject({paragraphs,changedIndexes:[],note:expect.stringContaining("already")});
    expect(edge.requests).toHaveLength(0);
  });
  it("does not force thin material or accept a revision farther from the ideal", async () =>{
    const paragraphs=[words(70),words(80)];
    const edge=mockEdge([revision([words(50),words(50)]),revision([words(30),words(30)])]);
    expect(await (await edge.post({...request,messageParagraphs:paragraphs})).json()).toMatchObject({paragraphs,changedIndexes:[]});
  });
  it("respects the total group length, preserves each speaker slot and retries a malformed result", async () =>{
    const edge=mockEdge([revision([words(320)]),revision([words(200),words(200)])]);
    const revisionVoices={paragraphSpeakers:["a","b"],speakers:[{id:"a",name:"Alex",written:"My own story"},{id:"b",name:"Hannah",written:"Her own story"}],independentStories:true};
    const result=await edge.post({...request,messageParagraphs:[words(300),words(270)],revisionVoices});
    expect(await result.json()).toMatchObject({paragraphs:[words(200),words(200)]});
    expect(JSON.parse(edge.requests[0]!.input)).toMatchObject({revisionVoices,revisionScope:"message",preferredWordCount:400,validWordRange:[370,430]});
    expect(edge.requests[0]!.instructions).toContain("Never transfer personal experiences");
  });
  it("leaves original words intact when both model attempts return an invalid structure", async()=>{
    const paragraphs=[words(70),words(80)];
    const edge=mockEdge([revision([words(320)]),revision([words(350)])]);
    const result=await edge.post({...request,messageParagraphs:paragraphs});
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({paragraphs,changedIndexes:[],note:expect.stringContaining("original message is unchanged")});
  });
  it("respects the Basic recommendation rather than expanding to the full-length target", async () => {
    const edge = mockEdge([revision([words(62),words(61)])]);
    const result = await edge.post({...request,packageTier:"basic",messageParagraphs:[words(150),words(150)]});
    expect(await result.json()).toMatchObject({paragraphs:[words(62),words(61)]});
    expect(JSON.parse(edge.requests[0]!.input)).toMatchObject({preferredWordCount:123,validWordRange:[115,130]});
  });
  it("never modifies an unselected paragraph or shifts a blank slot",async()=>{
    const edge=mockEdge([revision(["Changed incorrectly","Changed incorrectly","Better words"])]);
    const result=await edge.post({...request,scope:"section",instruction:"Make this sound more like me",paragraphIndex:2,messageParagraphs:[" Original  words ","","My words"]});
    expect(await result.json()).toMatchObject({paragraphs:[" Original  words ","","Better words"],changedIndexes:[2]});
  });
});
