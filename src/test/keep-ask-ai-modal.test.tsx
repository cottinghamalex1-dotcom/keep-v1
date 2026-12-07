import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KeepAskAIModal } from "@/components/keep-ask-ai-modal";
import { KEEP_IDEAL_REVISION_ACTION } from "@/lib/keep-length";
import { fetchRevision } from "@/lib/keep-ai";
const paragraph = (n: number) => Array(n).fill("word").join(" ");
function modal(overrides: Partial<Parameters<typeof KeepAskAIModal>[0]> = {}) {
  const props = {paragraphs:[paragraph(300),paragraph(260)],activeParagraph:1,
    speakerNames:["Alex","Hannah"],onParagraph:vi.fn(),busy:false,error:"",
    suggestion:null,instruction:"",scope:"message" as const,onAction:vi.fn(),
    onApply:vi.fn(),onBackToChoices:vi.fn(),onDismiss:vi.fn(),...overrides};
  render(<KeepAskAIModal {...props} />);
  return props;
}
describe("Ask Keep AI options and review", () => {
  it("offers ideal length as a whole-message action, not a paragraph action", () => {
    const props=modal();
    const button=screen.getByRole("button",{name:/Make it the ideal length/});
    expect(button).toBeVisible();
    expect(screen.getByText(/all voices/)).toBeVisible();
    fireEvent.click(button);
    expect(props.onAction).toHaveBeenCalledWith(KEEP_IDEAL_REVISION_ACTION,"message");
    fireEvent.click(screen.getByRole("button",{name:"One paragraph"}));
    expect(screen.queryByRole("button",{name:/Make it the ideal length/})).toBeNull();
    expect(screen.getByRole("option",{name:/Hannah · Paragraph 2/})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:/Shorten this section/}));
    expect(props.onAction).toHaveBeenLastCalledWith("Shorten this section","section");
  });
  it("shows estimated timing and requires a choice to apply or discard", () => {
    const props=modal({suggestion:{paragraphs:[paragraph(160),paragraph(160)],changedIndexes:[0,1],note:"Trimmed."}});
    expect(screen.getByText("3:02")).toBeVisible();
    expect(screen.getByText("1:50")).toBeVisible();
    expect(screen.getByText("Hannah · Paragraph 2 · updated")).toBeVisible();
    expect(props.onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Use this version"}));
    expect(props.onApply).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button",{name:"Keep original"}));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button",{name:"Back to editing options"}));
    expect(props.onBackToChoices).toHaveBeenCalledTimes(1);
  });
  it("explains an already ideal message without requiring an empty apply", () => {
    const props=modal({paragraphs:["My words"],suggestion:{paragraphs:["My words"],changedIndexes:[],note:"Your message is already a lovely length."}});
    expect(screen.getByText("Your message is already a lovely length.")).toBeVisible();
    expect(screen.queryByRole("button",{name:"Use this version"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Back to editing options"}));
    expect(props.onBackToChoices).toHaveBeenCalledTimes(1);
  });
  it("offers a visible retry for a failed edit", () => {
    const props=modal({error:"Your original message is safe.",instruction:KEEP_IDEAL_REVISION_ACTION});
    expect(screen.getByRole("alert")).toBeVisible();
    fireEvent.click(screen.getByRole("button",{name:"Try again"}));
    expect(props.onAction).toHaveBeenCalledWith(KEEP_IDEAL_REVISION_ACTION,"message");
  });
});
describe("revision client safety", () => {
  const context={recipientName:"Friend",relationship:"Friend",occasion:"Birthday",intent:"Thanks",answers:[]};
  it("retains non-selected paragraphs and sends speaker metadata",async()=>{
    const voices={paragraphSpeakers:["a","b","a"],speakers:[{id:"a",name:"Alex"},{id:"b",name:"Hannah"}],independentStories:true};
    const mock=vi.fn(async (_url:string,_init:RequestInit)=>new Response(JSON.stringify({paragraphs:["Unexpected change","Better words",""],changedIndexes:[0,1,2]})));
    vi.stubGlobal("fetch",mock);
    try {
      const result=await fetchRevision(context,[" Original words ","My words",""],1,"Make it better","section",voices);
      expect(result.paragraphs).toEqual([" Original words ","Better words",""]);
      expect(result.changedIndexes).toEqual([1]);
      expect(JSON.parse(String(mock.mock.calls[0]![1].body))).toMatchObject({revisionVoices:voices,scope:"section",paragraphIndex:1});
    } finally {vi.unstubAllGlobals();}
  });
  it("rejects a response that would lose or shift a paragraph",async()=>{
    vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify({paragraphs:["Only one"]}))));
    try {await expect(fetchRevision(context,["One","Two"],0,KEEP_IDEAL_REVISION_ACTION,"message")).rejects.toThrow("Invalid revision");}
    finally {vi.unstubAllGlobals();}
  });
});
