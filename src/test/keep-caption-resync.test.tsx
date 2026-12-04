import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { KeepFilmCaption } from "@/components/keep-film-caption";
import { KeepCaptionEditor } from "@/components/keep-caption-editor";
import type { CaptionCue } from "@/lib/keep-project";

const cues: CaptionCue[] = [{ text: "The words we share", start: 0.1, end: 2.4 }];
const callbacks = () => ({
  onClose: vi.fn(),
  onSeek: vi.fn(),
  onChangeCaption: vi.fn(),
  onChangeCaptionTime: vi.fn(),
  onChangeStyle: vi.fn(),
  onChangePosition: vi.fn(),
  onChangeLines: vi.fn(),
  onChangeSize: vi.fn(),
  onRegroup: vi.fn(),
  onRestore: vi.fn(),
  onRetrySync: vi.fn(),
  onResync: vi.fn(),
  onTroubleshoot: vi.fn(),
});
const editor = (cb: ReturnType<typeof callbacks>, options: { cues?: CaptionCue[]; syncing?: boolean; syncError?: boolean; hasVoice?: boolean; timingEstimated?: boolean; hasSplitPhraseTiming?: boolean; captionSize?: number; syncErrorMessage?: string; syncProgress?: {completed:number;total:number} } = {}) =>
  <KeepCaptionEditor
    cues={options.cues ?? cues} time={0} style="Clean" position="bottom" maxLines={2} captionSize={options.captionSize} wordsPerCue={5}
    syncing={options.syncing ?? false} syncError={options.syncError ?? false}
    timingEstimated={options.timingEstimated ?? false} hasSplitPhraseTiming={options.hasSplitPhraseTiming} hasVoice={options.hasVoice ?? true}
    syncErrorMessage={options.syncErrorMessage} syncProgress={options.syncProgress}
    canRestore={true} {...cb}
  />;

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("caption-to-voice synchronization controls", () => {
  it("allows resizing without changing style or re-syncing, and restores default size", () => {
    const cb = callbacks();
    const { rerender } = render(editor(cb));
    const slider = screen.getByRole("slider", {name: "Caption size"});
    expect(slider).toHaveValue("100");
    expect(slider).toHaveAttribute("min", "50");
    expect(slider).toHaveAttribute("max", "150");
    expect(slider).toHaveAttribute("step", "1");
    for (const captionSize of [50, 70, 71, 73, 110, 149, 150, 87]) {
      fireEvent.change(slider, {target: {value: String(captionSize)}});
      expect(cb.onChangeSize).toHaveBeenLastCalledWith(captionSize);
      rerender(editor(cb, {captionSize}));
      expect(slider).toHaveValue(String(captionSize));
      expect(slider).toHaveAttribute("aria-valuetext", `${captionSize}% of original`);
      expect(screen.getByText(`${captionSize}%`)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", {name: "Reset size"}));
    expect(cb.onChangeSize).toHaveBeenLastCalledWith(100);
    expect(cb.onChangeStyle).not.toHaveBeenCalled();
    expect(cb.onResync).not.toHaveBeenCalled();
  });
  it("updates preview typography proportionally without changing caption text, font or position", () => {
    // jsdom does not support container-query units, but React emits them for the real browser.
    const original = renderToStaticMarkup(<KeepFilmCaption text="Our words" style="Story" position="top" />);
    const larger = renderToStaticMarkup(<KeepFilmCaption text="Our words" style="Story" position="top" captionSize={150} />);
    const originalSize = Number(original.match(/font-size:([\d.]+)cqw/)?.[1]);
    const largerSize = Number(larger.match(/font-size:([\d.]+)cqw/)?.[1]);
    expect(originalSize).toBeGreaterThan(0);
    expect(largerSize).toBeCloseTo(originalSize * 1.5);
    expect(larger.replace(/font-size:[\d.]+cqw/, "font-size:SIZE")).toBe(original.replace(/font-size:[\d.]+cqw/, "font-size:SIZE"));
  });
  it("prioritizes style, size, position and readable editing before recovery", () => {
    const cb = callbacks();
    const first = {text:"This is a longer opening caption. All of its words should remain visible and editable.",start:0,end:5};
    const next = {text:"Next spoken words",start:6,end:8};
    render(editor(cb,{cues:[first,next]}));
    const textarea = screen.getByRole("textbox",{name:"Caption 1 text"});
    const recovery = screen.getByLabelText("Caption voice synchronization");
    for (const control of [screen.getByLabelText("Caption styles"),screen.getByRole("slider",{name:"Caption size"}),
      screen.getByLabelText("Caption position"),textarea]) {
      expect(control.compareDocumentPosition(recovery) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(Number(textarea.getAttribute("rows"))).toBeGreaterThan(1);
    expect(textarea).toHaveValue(first.text);
    expect(textarea).toHaveClass("text-base");
    fireEvent.change(textarea,{target:{value:"Corrected opening caption."}});
    expect(cb.onChangeCaption).toHaveBeenCalledWith(0,"Corrected opening caption.");
    fireEvent.click(screen.getByRole("button",{name:"Next"}));
    expect(cb.onSeek).toHaveBeenLastCalledWith(6.02);
    fireEvent.click(screen.getByRole("button",{name:"top"}));
    expect(cb.onChangePosition).toHaveBeenCalledWith("top");
    expect(cb.onResync).not.toHaveBeenCalled();
  });
  it("finds and edits the last of 78 sections in one selection, without changing other captions", () => {
    const phrases = Array.from({length:78}, (_,i) => ({text:i === 77 ? "Trevor, thank you for being my friend." : `Spoken phrase ${i+1}`, start:i*1.1,end:i*1.1+1}));
    const cb = callbacks();
    function Harness() {
      const [time,setTime] = useState(0);
      const [items,setItems] = useState(phrases);
      return <KeepCaptionEditor cues={items} time={time} style="Clean" position="bottom" maxLines={2} wordsPerCue={5}
        syncing={false} syncError={false} timingEstimated={false} hasVoice canRestore {...cb}
        onSeek={t=>{cb.onSeek(t);setTime(t);}} onChangeCaption={(i,text)=>{cb.onChangeCaption(i,text);setItems(prev=>prev.map((cue,j)=>i===j?{...cue,text}:cue));}} />;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button",{name:"Browse all captions"}));
    const dialog=screen.getByRole("dialog",{name:"Find a caption"});
    expect(within(dialog).getAllByRole("button").length).toBe(79); // 78 sections + Close
    fireEvent.change(within(dialog).getByRole("searchbox"),{target:{value:"Trevor"}});
    fireEvent.click(within(dialog).getByRole("button",{name:/#78.*Trevor/}));
    expect(cb.onSeek).toHaveBeenCalledWith(phrases[77]!.start+.02);
    const textbox=screen.getByRole("textbox",{name:"Caption 78 text"});
    fireEvent.change(textbox,{target:{value:"Trevor, thanks for being my friend."}});
    expect(cb.onChangeCaption).toHaveBeenCalledWith(77,"Trevor, thanks for being my friend.");
    expect(screen.getByRole("button",{name:"Next"})).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Previous"}));
    expect(screen.getByRole("textbox",{name:"Caption 77 text"})).toHaveValue("Spoken phrase 77");
    fireEvent.click(screen.getByRole("button",{name:"Browse all captions"}));
    fireEvent.change(screen.getByRole("searchbox"),{target:{value:"#2"}});
    fireEvent.click(screen.getByRole("button",{name:/#2.*Spoken phrase 2$/}));
    expect(screen.getByRole("textbox",{name:"Caption 2 text"})).toHaveValue("Spoken phrase 2");
    expect(cb.onResync).not.toHaveBeenCalled();
  });
  it("always offers a true re-sync for a completed recording", () => {
    const cb = callbacks();
    render(editor(cb));
    expect(screen.getByRole("status")).toHaveTextContent("Captions aligned to your voice");
    fireEvent.click(screen.getByRole("button", { name: "Re-sync captions to voice" }));
    expect(screen.getByRole("group", { name: "Confirm caption re-sync" })).toBeInTheDocument();
    expect(cb.onResync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Re-sync now" }));
    expect(cb.onResync).toHaveBeenCalledOnce();
    expect(within(screen.getByLabelText("Caption voice synchronization")).queryByRole("button", { name: "Preview" })).not.toBeInTheDocument();
  });
  it("always puts the primary re-sync above secondary troubleshooting, with no separate sync preview", () => {
    const cb = callbacks();
    const { rerender } = render(editor(cb));
    for (const options of [{}, {syncError: true}, {timingEstimated: true}, {hasSplitPhraseTiming: true}, {cues: []}]) {
      rerender(editor(cb, options));
      const panel = within(screen.getByLabelText("Caption voice synchronization"));
      const resync = panel.getByRole("button", {name: "Re-sync captions to voice"});
      const troubleshoot = panel.getByRole("button", {name: "Troubleshoot captions"});
      expect(panel.getAllByRole("button")).toEqual([resync, troubleshoot]);
      expect(resync).toHaveClass("w-full", "bg-[#E6D5BF]", "text-[#2C2219]");
      expect(troubleshoot).toHaveClass("w-full", "border-[#8E7C69]", "text-[#F2E5D4]");
      expect(troubleshoot).not.toHaveClass("bg-[#E6D5BF]");
      expect(panel.queryByRole("button", {name: "Preview"})).not.toBeInTheDocument();
      fireEvent.click(troubleshoot);
    }
    expect(cb.onTroubleshoot).toHaveBeenCalledTimes(5);
    expect(cb.onResync).not.toHaveBeenCalled();
    expect(cb.onRetrySync).not.toHaveBeenCalled();
  });
  it("allows cancelling a re-sync without replacing a saved recording or captions", () => {
    const cb = callbacks();
    render(editor(cb, { timingEstimated: true }));
    fireEvent.click(screen.getByRole("button", { name: "Re-sync captions to voice" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cb.onResync).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "Confirm caption re-sync" })).toBeNull();
  });
  it("displays recovery progress and a useful failure when needed", () => {
    const cb = callbacks();
    const { rerender } = render(editor(cb, { syncing: true, syncProgress: {completed:2,total:6} }));
    expect(screen.getByRole("status")).toHaveTextContent("section 2 of 6 completed");
    rerender(editor(cb, {syncError: true, syncErrorMessage:"Voice backup couldn't be downloaded"}));
    expect(screen.getByRole("alert")).toHaveTextContent("Voice backup couldn't be downloaded");
  });
  it("retries initial or failed caption sync when no cues are present", () => {
    const cb = callbacks();
    render(editor(cb, { cues: [], syncError: true }));
    expect(screen.getByRole("status")).toHaveTextContent("Caption sync needs attention");
    fireEvent.click(screen.getByRole("button", { name: "Re-sync captions to voice" }));
    expect(cb.onRetrySync).toHaveBeenCalledOnce();
    expect(cb.onResync).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Preview" })).not.toBeInTheDocument();
  });
  it("disables duplicate requests while syncing", () => {
    const cb = callbacks();
    render(editor(cb, { syncing: true }));
    expect(screen.getByRole("button", { name: "Syncing…" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Preview" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Troubleshoot captions" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Preparing your saved voice");
  });
  it("clearly indicates when caption timings are estimated", () => {
    const cb = callbacks();
    render(editor(cb, { timingEstimated: true }));
    expect(screen.getByRole("status")).toHaveTextContent("estimated");
  });
  it("does not show synchronization when a real voice was not recorded", () => {
    const cb = callbacks();
    render(editor(cb, { hasVoice: false }));
    expect(screen.queryByRole("button", { name: "Re-sync captions to voice" })).not.toBeInTheDocument();
  });
});
