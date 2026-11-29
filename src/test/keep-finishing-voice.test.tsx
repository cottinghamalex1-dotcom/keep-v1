import { fireEvent, render, screen, within, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { KeepFinishingChoices } from "@/components/keep-finishing-choices";
import { KEEP_VOICE_CHOICES } from "@/lib/keep-voice-profiles";
import { encodeVoiceWav } from "@/lib/keep-voice-render";

afterEach(cleanup);
it("offers all six sounds with separate sample and selection actions and a premium build button", () => {
  const onVoice = vi.fn(), onVoiceSample = vi.fn(), onCreate = vi.fn();
  render(<KeepFinishingChoices captionStyle="Reel" musicMood="" visualStyle="Natural" voiceTone="warm"
    tracks={[]} looks={[]} musicSampling="" voiceSampling={null} hasVoice={true}
    onCaption={vi.fn()} onMusic={vi.fn()} onSample={vi.fn()} onStyle={vi.fn()}
    onVoice={onVoice} onVoiceSample={onVoiceSample} onCreate={onCreate} />);
  const section = within(screen.getByRole("region",{name:"Your voice"}));
  expect(within(section.getByRole("group",{name:"Natural voice"})).getAllByRole("button")).toHaveLength(6);
  expect(within(section.getByRole("group",{name:"Creative voice"})).getAllByRole("button")).toHaveLength(6);
  expect(section.queryByRole("button",{name:/^Clear/})).toBeNull();
  expect(section.queryByRole("button",{name:/^Studio/})).toBeNull();
  for (const preset of KEEP_VOICE_CHOICES) {
    fireEvent.click(section.getByRole("button",{name:new RegExp("^"+preset.title)}));
    expect(onVoice).toHaveBeenLastCalledWith(preset.key);
    fireEvent.click(section.getByRole("button",{name:"Play "+preset.title+" voice sample"}));
    expect(onVoiceSample).toHaveBeenLastCalledWith(preset.key);
  }
  expect(section.getByRole("button",{name:/^Warm/})).toHaveAttribute("aria-pressed","true");
  const build = screen.getByRole("button",{name:"Build My Keep"});
  expect(build).toHaveClass("keep-home-create-cta");
  fireEvent.click(build);
  expect(onCreate).toHaveBeenCalledOnce();
});
it("encodes a mono WAV with unchanged sample count and bounded peaks", async () => {
  const audio = encodeVoiceWav(new Float32Array([-2,-.5,0,.5,2]),24000);
  expect(audio.type).toBe("audio/wav");
  expect(audio.size).toBe(54);
  const bytes = await new Promise<ArrayBuffer>((resolve,reject) => {
    const reader=new FileReader(); reader.onload=()=>resolve(reader.result as ArrayBuffer); reader.onerror=reject; reader.readAsArrayBuffer(audio);
  });
  const view = new DataView(bytes);
  expect(view.getUint32(24,true)).toBe(24000);
  expect(view.getUint32(40,true)).toBe(10);
  expect(view.getInt16(44,true)).toBe(-32768);
  expect(view.getInt16(52,true)).toBe(32767);
});
