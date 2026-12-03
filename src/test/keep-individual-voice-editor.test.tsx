import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepVoiceEditor } from "@/components/keep-voice-editor";
import { defaultAudioMix, loadDraft, newProject, projectBlobIds, saveDraft } from "@/lib/keep-project";
import { CLEARER_VOICE, DEFAULT_INDIVIDUAL_VOICE } from "@/lib/keep-individual-voice";

afterEach(() => { cleanup(); localStorage.clear(); });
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
