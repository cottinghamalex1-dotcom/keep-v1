import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepIndividualVoiceDialog } from "@/components/keep-individual-voice-dialog";
import { KeepVoiceEditor } from "@/components/keep-voice-editor";
import { defaultAudioMix, loadDraft, newProject, projectBlobIds, saveDraft } from "@/lib/keep-project";
import { CLEARER_VOICE, DEFAULT_INDIVIDUAL_VOICE } from "@/lib/keep-individual-voice";

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

function mockVoicePlayback() {
  const source = { buffer: null, onended: null as (()=>void)|null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() };
  const context = { state: "running", resume: vi.fn(async()=>{}), close: vi.fn(async()=>{}), destination: {},
    decodeAudioData: vi.fn(async()=>({ duration: 3 })), createBufferSource: vi.fn(()=>source) };
  vi.stubGlobal("AudioContext", vi.fn(function () { return context; }));
  const sample = { arrayBuffer: async () => new ArrayBuffer(44) } as Blob;
  return {source, context, sample};
}
function renderVoicePreview(onPreview: (id: string, settings: typeof CLEARER_VOICE) => Promise<Blob>) {
  const onApply=vi.fn(async()=>{});
  const result = render(<KeepIndividualVoiceDialog controls={{
    contributors:[{id:"a",name:"Alex"},{id:"c",name:"Chad"},{id:"k",name:"Kristen"}],settings:{},onOpen:vi.fn(),onApply,onPreview,
  }} onClose={vi.fn()} />);
  return {...result,onApply};
}
describe("individual voice editor pop-up",()=>{
  it("persists the settings, immutable master and edited source while retaining the caption clock",()=>{
    const project = {
      ...newProject(),active:true,publicationId:"keep-voice-test",
      finalVoiceRecording:{audioId:"adjusted-master",audioUrl:"blob:adjusted",originalAudioId:"original-master",
        durationSec:10,demo:false,speakerHandoffs:[4],voiceSpans:[{contributorId:"a",start:0,end:3.7},{contributorId:"c",start:4,end:10}],
        individualVoiceSettings:{c:CLEARER_VOICE}},
      captionCues:[{text:"A special memory",start:5,end:6}],
    };
    expect(saveDraft(project)).toBe(true);
    const restored=loadDraft()!;
    expect(restored.finalVoiceRecording).toMatchObject({audioId:"adjusted-master",originalAudioId:"original-master",
      durationSec:10,speakerHandoffs:[4],individualVoiceSettings:{c:CLEARER_VOICE}});
    expect(restored.captionCues).toEqual(project.captionCues);
    expect(projectBlobIds(restored)).toEqual(expect.arrayContaining(["original-master","adjusted-master"]));
  });
  it("pins one-tap playback before the sliders, unlocks audio on the tap and previews the latest unsaved settings",async()=>{
    const {source,context,sample}=mockVoicePlayback();
    let resolve!: (blob:Blob)=>void;
    const onPreview=vi.fn(()=>new Promise<Blob>(r=>{resolve=r;}));
    const {onApply,unmount}=renderVoicePreview(onPreview);
    const session={type:"auto"};
    vi.stubGlobal("navigator",{audioSession:session});
    const controls=screen.getByRole("group",{name:"Voice preview controls"});
    const volume=screen.getByRole("slider",{name:"Voice volume"});
    expect(controls.compareDocumentPosition(volume)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(controls.parentElement).not.toContainElement(volume);
    fireEvent.change(screen.getByRole("combobox",{name:"Contributor to enhance"}),{target:{value:"c"}});
    fireEvent.click(screen.getByRole("button",{name:"Clearer voice preset"}));
    fireEvent.change(volume,{target:{value:"10"}});
    fireEvent.click(within(controls).getByRole("button",{name:"Play preview"}));
    expect(context.resume).toHaveBeenCalledOnce();
    expect(session.type).toBe("playback");
    expect(context.resume.mock.invocationCallOrder[0]!).toBeLessThan(onPreview.mock.invocationCallOrder[0]!);
    expect(onPreview).toHaveBeenCalledExactlyOnceWith("c",{...CLEARER_VOICE,gainDb:10});
    expect(onApply).not.toHaveBeenCalled();
    expect(source.start).not.toHaveBeenCalled();
    await act(async()=>resolve(sample));
    await waitFor(()=>expect(source.start).toHaveBeenCalledOnce());
    expect(within(controls).getByRole("button",{name:"Stop preview"})).toBeInTheDocument();
    expect(screen.queryByText("Press play")).not.toBeInTheDocument();
    fireEvent.change(volume,{target:{value:"12"}});
    expect(source.stop).toHaveBeenCalledOnce();
    expect(session.type).toBe("auto");
    expect(within(controls).getByRole("button",{name:"Play preview"})).toBeInTheDocument();
    fireEvent.click(within(controls).getByRole("button",{name:"Original"}));
    expect(onPreview).toHaveBeenLastCalledWith("c",DEFAULT_INDIVIDUAL_VOICE);
    await act(async()=>resolve(sample));
    await waitFor(()=>expect(source.start).toHaveBeenCalledTimes(2));
    fireEvent.click(within(controls).getByRole("button",{name:"Stop original"}));
    expect(source.stop).toHaveBeenCalledTimes(2);
    expect(session.type).toBe("auto");
    unmount();
    expect(context.close).toHaveBeenCalledOnce();
  });
  it("never plays a stale sample when the contributor or controls change during loading",async()=>{
    const {source,sample}=mockVoicePlayback();
    let resolve!: (blob:Blob)=>void;
    const onPreview=vi.fn(()=>new Promise<Blob>(r=>{resolve=r;}));
    renderVoicePreview(onPreview);
    fireEvent.click(screen.getByRole("button",{name:"Play preview"}));
    expect(screen.getByRole("button",{name:"Cancel preview"})).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox",{name:"Contributor to enhance"}),{target:{value:"k"}});
    await act(async()=>resolve(sample));
    expect(source.start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Play preview"}));
    expect(onPreview).toHaveBeenLastCalledWith("k",DEFAULT_INDIVIDUAL_VOICE);
    await act(async()=>resolve(sample));
    await waitFor(()=>expect(source.start).toHaveBeenCalledOnce());
  });
  it("keeps the main panel clean and applies settings only to the chosen contributor",async()=>{
    const onApply=vi.fn(async()=>{}),onOpen=vi.fn();
    render(<KeepVoiceEditor hasVoice duration={120} playing={false} tone="natural" voiceVolume={60} musicVolume={60} mix={defaultAudioMix}
      onClose={vi.fn()} onRerecord={vi.fn()} onPlayPreview={vi.fn()} onTone={vi.fn()} onVolume={vi.fn()} onMix={vi.fn()}
      individualVoices={{contributors:[{id:"a",name:"Alex"},{id:"c",name:"Chad"},{id:"k",name:"Kristen"}],settings:{},onOpen,onApply,onPreview:vi.fn()}} />);
    expect(screen.queryByRole("slider",{name:"Speech clarity (EQ)"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Individual voice adjustments"}));
    expect(onOpen).toHaveBeenCalledOnce();
    const dialog=screen.getByRole("dialog",{name:"Individual voice adjustments"});
    fireEvent.change(within(dialog).getByRole("combobox",{name:"Contributor to enhance"}),{target:{value:"c"}});
    fireEvent.click(within(dialog).getByRole("button",{name:"Clearer voice preset"}));
    expect(within(dialog).getByRole("slider",{name:"Voice volume"})).toHaveValue("6");
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button",{name:"Apply to Chad"}));
    await waitFor(()=>expect(onApply).toHaveBeenCalledExactlyOnceWith("c",CLEARER_VOICE));
    await waitFor(()=>expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button",{name:"Individual voice adjustments"}));
    fireEvent.click(screen.getByRole("button",{name:"Clearer voice preset"}));
    fireEvent.click(screen.getByRole("button",{name:"Reset to original"}));
    expect(screen.getByRole("slider",{name:"Voice volume"})).toHaveValue(String(DEFAULT_INDIVIDUAL_VOICE.gainDb));
    fireEvent.click(screen.getByRole("button",{name:"Cancel"}));
    expect(onApply).toHaveBeenCalledOnce();
  });
});
