import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepMusicEditor } from "@/components/keep-music-editor";
import { defaultAudioMix } from "@/lib/keep-project";

afterEach(cleanup);

const tracks = [
  { name: "Intentional", note: "Reflective", group: "Warm" },
  { name: "Joyful", note: "Bright", group: "Light" },
  { name: "Piano", note: "Gentle", group: "Warm" },
  { name: "Acoustic", note: "Soft", group: "Warm" },
];

function renderMusic(advanced?: boolean) {
  const onSetVolume = vi.fn();
  const onSetMix = vi.fn();
  const onSelect = vi.fn();
  const onSample = vi.fn();
  render(<KeepMusicEditor advanced={advanced} tracks={tracks}
    selected="Intentional" sampling="" voiceVolume={60} musicVolume={45}
    mix={defaultAudioMix} onClose={vi.fn()} onSample={onSample}
    onSelect={onSelect} onSetVolume={onSetVolume} onSetMix={onSetMix}
    onHearWithVoice={vi.fn()} />);
  return { onSetVolume, onSetMix, onSelect, onSample };
}

describe("music editor audio balance", () => {
  it.each([true, undefined])("shows volume and ducking before soundtracks (advanced=%s)", (advanced) => {
    const { onSetVolume, onSetMix, onSelect, onSample } = renderMusic(advanced);
    const balance = screen.getByRole("group", { name: "Audio balance" });
    const voice = screen.getByRole("slider", { name: "Voice volume" });
    const music = screen.getByRole("slider", { name: "Music volume" });
    const ducking = screen.getByRole("checkbox", { name: "Automatically lower music while speaking" });
    const chooserHeading = screen.getByRole("heading", { name: "Choose music" });

    expect(balance).toContainElement(voice);
    expect(balance).toContainElement(music);
    expect(balance).toContainElement(ducking);
    expect(balance.closest("details")).toBeNull();
    expect(balance.compareDocumentPosition(chooserHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(voice).toHaveValue("60");
    expect(music).toHaveValue("45");
    fireEvent.change(voice, { target: { value: "74" } });
    fireEvent.change(music, { target: { value: "32" } });
    expect(onSetVolume).toHaveBeenNthCalledWith(1, "voice", 74);
    expect(onSetVolume).toHaveBeenNthCalledWith(2, "music", 32);
    fireEvent.click(ducking);
    expect(onSetMix).toHaveBeenCalledWith({ ducking: !defaultAudioMix.ducking });

    fireEvent.click(screen.getByRole("button", { name: "Use Joyful" }));
    expect(onSelect).toHaveBeenCalledWith("Joyful");
    fireEvent.click(screen.getByRole("button", { name: "Listen to Intentional" }));
    expect(onSample).toHaveBeenCalledWith("Intentional");
  });

  it("retains the music-only mode when mixing is disabled", () => {
    renderMusic(false);
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use Intentional" })).toBeVisible();
  });
});
