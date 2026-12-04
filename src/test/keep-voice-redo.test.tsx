import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newProject, defaultAudioMix } from "@/lib/keep-project";
import { verifyRedoParts, type RedoRecording } from "@/lib/keep-voice-redo";
import { KeepVoiceEditor } from "@/components/keep-voice-editor";
import { KeepVoiceRedoDialog } from "@/components/keep-voice-redo-dialog";
import { redoStatus } from "@/lib/keep-voice-redo";
vi.mock("@/lib/keep-voice-redo",async original=>({...await original<typeof import("@/lib/keep-voice-redo")>(),redoStatus:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const project={...newProject(),contributors:[{id:"a",name:"Alex"},{id:"c",name:"Chad"}],paragraphSpeakers:["a","c","c"],messageParagraphs:["hi","love you","thank you"],voiceParts:[
  {paragraphIndex:1,contributorId:"c",textFingerprint:"love you",audioId:"old1",durationSec:2},
  {paragraphIndex:2,contributorId:"c",textFingerprint:"thank you",audioId:"old2",durationSec:2},
]};
const takes:RedoRecording[]=[
  {index:1,text:"love you",originalAudioId:"old1",contributorId:"c",signedUrl:"private",durationSec:4,mimeType:"audio/wav"},
  {index:2,text:"thank you",originalAudioId:"old2",contributorId:"c",signedUrl:"private",durationSec:3,mimeType:"audio/wav"},
];
describe("recording-only voice replacement",()=>{
  it("rejects partial, cross-speaker, changed-text and stale recording replacements",()=>{
    expect(()=>verifyRedoParts(project,"c",takes)).not.toThrow();
    expect(()=>verifyRedoParts(project,"c",takes.slice(0,1))).toThrow();
    expect(()=>verifyRedoParts(project,"c",[takes[0]!,takes[0]!])).toThrow();
    expect(()=>verifyRedoParts(project,"c",[{...takes[0]!,contributorId:"a"},takes[1]!])).toThrow();
    expect(()=>verifyRedoParts(project,"c",[{...takes[0]!,originalAudioId:"stale"},takes[1]!])).toThrow();
    expect(()=>verifyRedoParts({...project,messageParagraphs:["hi","changed","thank you"]},"c",takes)).toThrow();
  });
  it("puts presets first, removes main play button, and keeps the two actions side by side",()=>{
    const remote=vi.fn();
    render(<KeepVoiceEditor hasVoice duration={130} playing={false} tone="warm" voiceVolume={60} musicVolume={60} mix={defaultAudioMix} onClose={vi.fn()} onRerecord={vi.fn()} onPlayPreview={vi.fn()} onTone={vi.fn()} onVolume={vi.fn()} onMix={vi.fn()} onRemoteManage={remote} individualVoices={{contributors:[{id:"c",name:"Chad"}],settings:{},onOpen:vi.fn(),onApply:vi.fn(),onPreview:vi.fn()}}/>);
    const presets=screen.getByRole("group",{name:"Natural voice"});
    const individual=screen.getByRole("button",{name:"Individual voice adjustments"});
    const check=screen.getByRole("button",{name:"Check remote recordings"});
    expect(presets.compareDocumentPosition(individual)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(individual.parentElement).toBe(check.parentElement);
    expect(screen.queryByRole("button",{name:"Play voice preview"})).not.toBeInTheDocument();
    fireEvent.click(check);expect(remote).toHaveBeenCalledOnce();
  });
  it("prepares a private text link for the selected contributor without sending it",async()=>{
    vi.mocked(redoStatus).mockResolvedValue({people:[{id:"c",name:"Chad"}],requests:[]});
    const request=vi.fn(async()=>({url:"https://app.mykeepcard.com/contribute?redo=private",id:"request"}));
    render(<KeepVoiceRedoDialog keepId="keep" recipient="Hannah" applied={{}} onClose={vi.fn()} onRequest={request} onRefresh={vi.fn()}/>);
    fireEvent.click(await screen.findByRole("button",{name:"Request new recording"}));
    await waitFor(()=>expect(request).toHaveBeenCalledExactlyOnceWith("c"));
    expect(await screen.findByRole("button",{name:"Text link"})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Copy"})).toBeInTheDocument();
  });
});
