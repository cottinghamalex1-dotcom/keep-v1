import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { KeepReadingMusic } from "@/components/keep-reading-music";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("uses a Web Audio gain on iPhones so the Read-only music slider changes audible volume", async () => {
  const setTargetAtTime = vi.fn();
  const connect = vi.fn();
  const start = vi.fn();
  const disconnect = vi.fn();
  const resume = vi.fn().mockResolvedValue(undefined);
  const close = vi.fn().mockResolvedValue(undefined);
  class FakeAudioContext {
    currentTime = 12;
    sampleRate = 44100;
    state = "suspended";
    decodeAudioData = async () => ({duration:180.035917,sampleRate:44100,numberOfChannels:2,length:7938000});
    createBufferSource() { return {connect,disconnect,playbackRate:{value:0},detune:{value:0},start,stop:vi.fn()}; }
    destination = {};
    createMediaElementSource() { return { connect }; }
    createGain() { return { gain: { value: 0, setTargetAtTime, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect, disconnect }; }
    resume = async () => { await resume(); this.state = "running"; };
    close = close;
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("fetch", vi.fn(async (path: string) => ({ok:true,arrayBuffer:async()=>Uint8Array.from(readFileSync("public" + path)).buffer})));
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});

  render(<KeepReadingMusic musicMood="Warm + Nostalgic" />);
  expect(screen.queryByRole("button", { name: "Play background music" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Music" }));
  fireEvent.click(screen.getByRole("button", { name: "Play background music" }));
  await waitFor(() => expect(resume).toHaveBeenCalled());
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  expect(screen.getByRole("button", { name: "Pause background music" })).toBeTruthy();
  const slider = screen.getByRole("slider", { name: "Background music volume" });
  fireEvent.change(slider, { target: { value: "80" } });
  expect(screen.getByText("80%")).toBeTruthy();
  await waitFor(() => expect(setTargetAtTime).toHaveBeenCalledWith(0.8, 12, 0.015));
  fireEvent.change(slider, { target: { value: "0" } });
  await waitFor(() => expect(setTargetAtTime).toHaveBeenCalledWith(0, 12, 0.015));
});
