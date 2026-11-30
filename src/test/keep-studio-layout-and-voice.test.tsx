import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepStudioResize, constrainPreviewSize, DEFAULT_PREVIEW_SIZE } from "@/components/keep-studio-resize";
import { KeepVoiceEditor } from "@/components/keep-voice-editor";
import { KeepPhotosEditor } from "@/components/keep-photos-editor";
import { KeepMusicEditor } from "@/components/keep-music-editor";
import { KeepStyleEditor } from "@/components/keep-style-editor";
import { KEEP_VOICE_CHOICES, KEEP_VOICE_PROFILES, KEEP_VOICE_GROUPS, getVoiceProfile, recipientVoiceMix, publicationVoiceMix } from "@/lib/keep-voice-profiles";
import { defaultAudioMix } from "@/lib/keep-project";

afterEach(() => {cleanup();vi.restoreAllMocks();});

describe("resizable studio editing layout", () => {
  it("shows an unlabeled grip and supports keyboard resizing within safe bounds", () => {
    const change = vi.fn();
    render(<KeepStudioResize size={DEFAULT_PREVIEW_SIZE} onSize={change} />);
    const grip = screen.getByRole("separator", { name: "Preview height" });
    expect(grip).toHaveAttribute("aria-valuenow", "46");
    expect(grip).toHaveAttribute("aria-valuetext", "46% preview height");
    expect(grip).toHaveTextContent(/^$/);
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    fireEvent.keyDown(grip, { key: "ArrowDown" });
    expect(change).toHaveBeenLastCalledWith(47);
    fireEvent.keyDown(grip, { key: "ArrowUp" });
    expect(change).toHaveBeenLastCalledWith(45);
    fireEvent.keyDown(grip, { key: "Home" });
    expect(change).toHaveBeenLastCalledWith(26);
    fireEvent.keyDown(grip, { key: "End" });
    expect(change).toHaveBeenLastCalledWith(67);
    expect(constrainPreviewSize(-20)).toBe(26);
    expect(constrainPreviewSize(100)).toBe(67);
  });

  it("resizes by dragging up and down, clamps at the limits, and stops on release", () => {
    const change = vi.fn();
    render(<div><KeepStudioResize size={DEFAULT_PREVIEW_SIZE} onSize={change} /></div>);
    const grip = screen.getByRole("separator", { name: "Preview height" });
    vi.spyOn(grip.parentElement!, "getBoundingClientRect").mockReturnValue({
      height: 800,
    } as DOMRect);
    grip.setPointerCapture = vi.fn();
    const pointer = (type: string, y: number, id = 1) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { clientY: y, pointerId: id, button: 0 });
      fireEvent(grip, event);
    };

    pointer("pointerdown", 400);
    expect(grip.setPointerCapture).toHaveBeenCalledWith(1);
    expect(change).not.toHaveBeenCalled();
    pointer("pointermove", 480);
    expect(change).toHaveBeenLastCalledWith(56);
    pointer("pointermove", 320);
    expect(change).toHaveBeenLastCalledWith(36);
    pointer("pointermove", 320, 2);
    expect(change).toHaveBeenCalledTimes(2);
    pointer("pointermove", 0);
    expect(change).toHaveBeenLastCalledWith(26);
    pointer("pointermove", 800);
    expect(change).toHaveBeenLastCalledWith(67);
    pointer("pointerup", 800);
    pointer("pointermove", 400);
    expect(change).toHaveBeenCalledTimes(4);

    pointer("pointerdown", 400);
    pointer("pointercancel", 400);
    pointer("pointermove", 480);
    expect(change).toHaveBeenCalledTimes(4);
  });
});

describe("automatic voice polish", () => {
  it("offers three natural and three creative effects, without selecting retired sounds", () => {
    const {natural,warm,soft,vintage,radio,dreamscape} = KEEP_VOICE_PROFILES;
    expect(KEEP_VOICE_GROUPS.map(group => group.choices.map(c => c.key))).toEqual([
      ["natural","warm","soft"], ["vintage","radio","dreamscape"],
    ]);
    expect(KEEP_VOICE_CHOICES).toHaveLength(6);
    expect(natural).toEqual({highpassHz:70,lowShelfDb:0,lowMidDb:-1,presenceHz:2850,presenceDb:1,highShelfDb:0,deEssDb:-1.5,lowpassHz:15000,compressorThreshold:-24,compressorRatio:2.3,compressorAttack:0.016,compressorRelease:0.24,makeUp:1.04});
    expect(getVoiceProfile("vintage",1)).toEqual({highpassHz:280,lowShelfDb:-5,lowMidDb:2,presenceHz:1450,presenceDb:4.5,highShelfDb:-5,deEssDb:-3,lowpassHz:4400,compressorThreshold:-30,compressorRatio:4.2,compressorAttack:0.006,compressorRelease:0.20,makeUp:1.23});
    expect(warm.lowShelfDb).toBeGreaterThan(getVoiceProfile("warm",1).lowShelfDb);
    expect(warm.presenceDb).toBeLessThan(getVoiceProfile("warm",1).presenceDb);
    expect(soft.highShelfDb).toBeLessThan(getVoiceProfile("soft",1).highShelfDb);
    expect(soft.deEssDb).toBeLessThan(getVoiceProfile("soft",1).deEssDb);
    expect(vintage.highpassHz).toBeLessThan(100);
    expect(vintage.lowShelfDb).toBeGreaterThan(0);
    expect(vintage.lowpassHz).toBeGreaterThan(7000);
    expect(vintage.saturationMix).toBeGreaterThan(0);
    expect(radio.saturationMix).toBeGreaterThan(vintage.saturationMix!);
    expect(radio.compressorRatio).toBeGreaterThan(vintage.compressorRatio);
    expect(KEEP_VOICE_CHOICES.find(c => c.key === "vintage")?.description).not.toMatch(/radio/i);
    expect(radio.lowpassHz).toBeLessThan(vintage.lowpassHz);
    expect(radio.highpassHz).toBeGreaterThan(vintage.highpassHz);
    expect(dreamscape.roomMix).toBeGreaterThan(0);
    for (const tone of ["natural","warm","soft","vintage","radio","clear","studio"] as const) {
      expect(getVoiceProfile(tone).roomMix).toBeUndefined();
    }
  });
  it("preserves existing published Warm, Soft, Vintage and Radio and marks new publications as enhanced", () => {
    for (const tone of ["warm", "soft", "vintage", "radio"] as const) {
      const old = {...defaultAudioMix,voiceTone:tone};
      expect(recipientVoiceMix(old)?.voiceTreatmentVersion).toBe(1);
      expect(publicationVoiceMix(old)?.voiceTreatmentVersion).toBe(2);
      expect(recipientVoiceMix(publicationVoiceMix(old))?.voiceTreatmentVersion).toBe(2);
      expect(getVoiceProfile(tone,1)).not.toEqual(getVoiceProfile(tone,2));
    }
    expect(publicationVoiceMix(defaultAudioMix)).toEqual(defaultAudioMix);
  });
  it("makes voice profiles the essentials, and advanced volume options optional", () => {
    const onTone = vi.fn();
    render(<KeepVoiceEditor hasVoice duration={132} playing={false} tone="natural" voiceVolume={60} musicVolume={60} mix={defaultAudioMix}
      onClose={vi.fn()} onRerecord={vi.fn()} onPlayPreview={vi.fn()} onTone={onTone}
      onVolume={vi.fn()} onMix={vi.fn()} />);
    expect(screen.getByText(/Enhanced automatically/)).toBeTruthy();
    for (const choice of KEEP_VOICE_CHOICES) {
      fireEvent.click(screen.getByRole("button",{name:new RegExp(choice.title)}));
      expect(onTone).toHaveBeenLastCalledWith(choice.key);
    }
    const more = screen.getByText("More voice & music settings").closest("details");
    expect(more).not.toBeNull();
    expect(more!.open).toBe(false);
    more!.open = true;
    expect(screen.queryByRole("button", { name: "Edit words" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Re-record" })).toBeInTheDocument();
  });
});

describe("progressive studio effects", () => {
  it("leaves the primary photo controls visible and extra controls collapsed", () => {
    const onTransition=vi.fn();
    render(<KeepPhotosEditor moments={[
      {id:"a",kind:"image",source:"upload",url:"/a.jpg"},
      {id:"b",kind:"image",source:"upload",url:"/b.jpg"},
    ]} selectedIndex={0} onClose={vi.fn()} onSelect={vi.fn()} onAdd={vi.fn()} onReplace={vi.fn()}
      onMove={vi.fn()} onTransition={onTransition} onPreviewTransition={vi.fn()} onRemove={vi.fn()}/>);
    expect(screen.getByRole("button",{name:"Add moments"})).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Fade"}));
    expect(onTransition).toHaveBeenCalledWith("fade");
    expect(screen.getByText("More photo tools").closest("details")?.open).toBe(false);
  });
  it("keeps music preview available while hiding detailed mixing by default", () => {
    const sample=vi.fn();
    render(<KeepMusicEditor tracks={[
      {name:"Warm + Nostalgic",note:"Gentle",group:"Warm"},
      {name:"Intentional",note:"Reflective",group:"Warm"},
      {name:"Joyful",note:"Bright",group:"Light"},
    ]} selected="Intentional" sampling="" voiceVolume={60} musicVolume={60} mix={defaultAudioMix}
      onClose={vi.fn()} onSample={sample} onSelect={vi.fn()} onSetVolume={vi.fn()} onSetMix={vi.fn()} onHearWithVoice={vi.fn()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Listen to Intentional"}));
    expect(sample).toHaveBeenCalledWith("Intentional");
    expect(screen.getByText("More music & mixing").closest("details")?.open).toBe(false);
  });
  it("offers a compact film-look chooser", () => {
    const onLook=vi.fn();
    render(<KeepStyleEditor looks={[{name:"Natural",note:"Original"},{name:"Warm",note:"Golden"},{name:"Film",note:"Classic"},{name:"Modern",note:"Sharp"}]}
      currentLook="Natural" moment={{id:"a",kind:"image",url:"/a.jpg"}}
      compareOriginal={false} onLook={onLook} onCompare={vi.fn()} onClose={vi.fn()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Warm"}));
    expect(onLook).toHaveBeenCalledWith("Warm");
  });
});
