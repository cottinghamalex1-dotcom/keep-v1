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
  it("allows sliding preview/control allocation without exceeding safe bounds", () => {
    const change = vi.fn();
    render(<KeepStudioResize size={DEFAULT_PREVIEW_SIZE} onSize={change} />);
    const range = screen.getByRole("slider",{name:"Preview height"});
    expect(range).toHaveValue("46");
    expect(range).toHaveAttribute("aria-valuetext", "46% preview height");
    expect(screen.getAllByRole("slider")).toHaveLength(1);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("Effects")).toBeInTheDocument();
    expect(screen.getByText("Preview")).toBeInTheDocument();
    fireEvent.change(range,{target:{value:"59"}});
    expect(change).toHaveBeenCalledWith(59);
    fireEvent.change(range,{target:{value:"26"}});
    expect(change).toHaveBeenLastCalledWith(26);
    fireEvent.change(range,{target:{value:"67"}});
    expect(change).toHaveBeenLastCalledWith(67);
    expect(constrainPreviewSize(-20)).toBe(26);
    expect(constrainPreviewSize(100)).toBe(67);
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
      onClose={vi.fn()} onEditWords={vi.fn()} onRerecord={vi.fn()} onPlayPreview={vi.fn()} onTone={onTone}
      onVolume={vi.fn()} onMix={vi.fn()} />);
    expect(screen.getByText(/Enhanced automatically/)).toBeTruthy();
    for (const choice of KEEP_VOICE_CHOICES) {
      fireEvent.click(screen.getByRole("button",{name:new RegExp(choice.title)}));
      expect(onTone).toHaveBeenLastCalledWith(choice.key);
    }
    const more = screen.getByText("More voice & music settings").closest("details");
    expect(more).not.toBeNull();
    expect(more!.open).toBe(false);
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
