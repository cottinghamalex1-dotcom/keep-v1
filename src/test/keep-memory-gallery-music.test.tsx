import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { KeepMemoryGallery } from "@/components/keep-memory-gallery";

const props = {
  media: [{ kind: "image" as const, url: "/first.jpg" }, { kind: "image" as const, url: "/second.jpg" }],
  musicMood: "Piano",
  onClose: vi.fn(),
};

function audioHarness() {
  const start = vi.fn(), stop = vi.fn(), close = vi.fn().mockResolvedValue(undefined);
  const setTargetAtTime = vi.fn();
  const contexts: Context[] = [];
  const param = () => ({ value: 0, setTargetAtTime, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const decode = vi.fn(async () => ({ duration: 180.035917, sampleRate: 44100, numberOfChannels: 2, length: 7938000 }));
  const resume = vi.fn(async () => {});
  class Context extends EventTarget {
    state = "suspended";
    currentTime = 1;
    sampleRate = 44100;
    destination = node();
    constructor() { super(); contexts.push(this); }
    createGain = () => ({ ...node(), gain: param() });
    createBufferSource = () => ({ ...node(), playbackRate: param(), detune: param(), start, stop });
    resume = async () => { await resume(); this.state = "running"; };
    close = close;
    decodeAudioData = decode;
  }
  const fetcher = vi.fn(async (path: string) => ({ ok: true, arrayBuffer: async () => Uint8Array.from(readFileSync("public" + path)).buffer }));
  vi.stubGlobal("AudioContext", Context);
  vi.stubGlobal("fetch", fetcher);
  return { start, stop, close, setTargetAtTime, contexts, fetcher, resume };
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const openMusic = () => fireEvent.click(screen.getByRole("button", { name: "Music" }));

it("starts collapsed, prepares silently, then shows pause only when the original source starts; volume and browsing are independent", async () => {
  const { start, close, setTargetAtTime, resume } = audioHarness();
  let unlock!: () => void;
  resume.mockImplementationOnce(() => new Promise<void>(resolve => { unlock = resolve; }));
  const { unmount } = render(<KeepMemoryGallery {...props} />);
  expect(screen.queryByRole("slider")).toBeNull();
  openMusic();
  const slider = screen.getByRole("slider", { name: "Background music volume" });
  expect(slider).toHaveValue("40");
  fireEvent.click(screen.getByRole("button", { name: "Play background music" }));
  expect(screen.getByRole("button", { name: "Cancel music loading" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Pause background music" })).toBeNull();
  fireEvent.change(slider, { target: { value: "73" } });
  expect(screen.getByText("73%")).toBeTruthy();
  expect(setTargetAtTime).toHaveBeenCalledWith(.73, 1, .015);
  await act(async () => unlock());
  await waitFor(() => expect(screen.getByRole("button", { name: "Pause background music" })).toBeTruthy());
  expect(start).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(slider, { key: "ArrowRight" });
  expect(screen.getByText("Moment 1 of 2")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Next memory" }));
  expect(screen.getByText("Moment 2 of 2")).toBeTruthy();
  expect(start).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: /Music.*Playing/ }));
  expect(screen.queryByRole("slider")).toBeNull();
  expect(close).not.toHaveBeenCalled();
  unmount();
  expect(close).toHaveBeenCalledTimes(1);
});

it("shows a retry after a rejected unlock and recreates the audio context on the next tap", async () => {
  const { resume, contexts, start, close } = audioHarness();
  resume.mockRejectedValueOnce(new Error("blocked"));
  render(<KeepMemoryGallery {...props} />);
  openMusic();
  fireEvent.click(screen.getByRole("button", { name: "Play background music" }));
  await screen.findByRole("alert");
  expect(start).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Play background music" }));
  await screen.findByRole("button", { name: "Pause background music" });
  expect(contexts).toHaveLength(2);
  expect(start).toHaveBeenCalledTimes(1);
  act(() => {
    contexts[1]!.state = "interrupted";
    contexts[1]!.dispatchEvent(new Event("statechange"));
  });
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Play background music" })).toBeTruthy();
});

it("does not revive pending music after the recipient cancels", async () => {
  const { resume, start, close } = audioHarness();
  let unlock!: () => void;
  resume.mockImplementationOnce(() => new Promise<void>(resolve => { unlock = resolve; }));
  render(<KeepMemoryGallery {...props} />);
  openMusic();
  fireEvent.click(screen.getByRole("button", { name: "Play background music" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel music loading" }));
  await act(async () => unlock());
  expect(start).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Play background music" })).toBeTruthy();
});
