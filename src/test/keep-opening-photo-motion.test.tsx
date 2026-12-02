import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepPlayer } from "@/components/keep-player";
import { KEEP_OPENING_PHOTO_FADE_SECONDS, keepOpeningLeadSeconds } from "@/lib/keep-opening-timing";
import { cameraMotion } from "../../supabase/functions/keep-render/composition";

const mixer = vi.hoisted(() => {
  let startedAt: number | undefined;
  let position = 0;
  return {
  prepare: vi.fn(async () => {}),
  musicPosition: vi.fn(() => startedAt === undefined ? position : position + (Date.now() - startedAt) / 1000),
  play: vi.fn(async () => { startedAt ??= Date.now(); }),
  pause: vi.fn(async () => { if (startedAt !== undefined) position += (Date.now() - startedAt) / 1000; startedAt = undefined; }),
  stop: vi.fn(async () => { startedAt = undefined; position = 0; }),
  setLevels: vi.fn(), setMuted: vi.fn(), setNarrationDuration: vi.fn(), restartMusic: vi.fn(),
  setTrackMutes: vi.fn(), setVoiceTone: vi.fn(),
  };
});
vi.mock("@/lib/keep-audio", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/keep-audio")>(),
  createKeepVoiceMix: () => mixer,
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("opening photo camera continuity", () => {
  it.each([true, false])("never restarts or reverses the first photo at voice onset (recipient=%s)", async recipient => {
    for (const motion of ["in", "out", "left", "right"] as const) {
      const item = { url: "/first-photo.jpg", kind: "image" as const, motion, focusX: 40, zoom: 1.2, displayDurationSec: 7 };
      const { container, unmount } = render(<KeepPlayer name="Mom" from="Alex" year="2026" onExit={() => {}}
        recipient={recipient} media={[item, {url:"/next.jpg",kind:"image",displayDurationSec:7}]}
        audioUrl="blob:opening-motion" audioDuration={14} openingMessage="You are loved." />);
      const photo = container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
      const audio = container.querySelector("audio")!;
      Object.defineProperty(audio, "duration", { value: 14, configurable: true });
      const {from, to} = cameraMotion(item, 0);
      const scale = () => Number(photo.style.transform.match(/scale\(([^)]+)\)/)?.[1]);
      expect(photo.style.animation).toBe("none");
      expect(scale()).toBeCloseTo(from, 8);
      // First-frame decoding opens the music clock. Do not let a slow download
      // pre-advance the camera behind the dedication.
      await act(async () => { await vi.advanceTimersByTimeAsync(200); fireEvent.load(photo); });
      const intro = keepOpeningLeadSeconds("You are loved.", recipient);
      const lead = recipient ? KEEP_OPENING_PHOTO_FADE_SECONDS : intro;
      await act(async () => { await vi.advanceTimersByTimeAsync((intro - 0.2) * 1000); });
      const beforeVoice = scale();
      expect(Math.abs(beforeVoice - from)).toBeGreaterThan(0);
      await act(async () => { await vi.advanceTimersByTimeAsync(201); });
      const atVoice = scale();
      expect(atVoice).toBeCloseTo(from+(to-from)*lead/(7+lead), 8);
      expect((atVoice-beforeVoice)*Math.sign(to-from)).toBeGreaterThanOrEqual(0);
      expect(Math.abs(atVoice-beforeVoice)).toBeLessThan(0.005);
      expect(photo.style.animation).toBe("none");
      expect(photo.style.transition).toBe("transform 100ms linear");
      expect(container.querySelector('img[decoding="async"]')).toBe(photo);
      audio.currentTime = 0.5;
      fireEvent.timeUpdate(audio);
      expect((scale()-atVoice)*Math.sign(to-from)).toBeGreaterThan(0);
      unmount();
    }
  });

  it("holds the opening video until narration begins instead of seeking it backward", async () => {
    const {container} = render(<KeepPlayer name="Mom" from="Alex" year="2026" onExit={() => {}}
      recipient audioUrl="blob:video-voice" audioDuration={14} media={[{url:"/first.mp4",kind:"video"}]} />);
    const video = container.querySelector("video")!;
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.instances).not.toContain(video);
    await act(async () => { await vi.advanceTimersByTimeAsync(200); fireEvent.loadedData(video); });
    await act(async () => { await vi.advanceTimersByTimeAsync(keepOpeningLeadSeconds(undefined,true)*1000+1); });
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.instances).toContain(video);
  });

  it("holds the dedication clock during slow audio startup, then plays music while opening words reveal before narration", async () => {
    let ready!: () => void;
    const pending = new Promise<void>(resolve => { ready = resolve; });
    const start = mixer.play.getMockImplementation()!;
    mixer.play.mockImplementationOnce(async () => { await pending; await start(); });
    const progress = vi.fn();
    const { container } = render(<KeepPlayer name="Hannah" from="Alex" year="2026" onExit={() => {}}
      recipient externalCinematicOpening onOpeningProgress={progress}
      audioUrl="blob:opening-voice" audioDuration={105} openingMessage="You are loved."
      media={[{url:"/first-photo.jpg",kind:"image"}]} />);
    const photo = container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
    const voice = container.querySelector("audio")!;
    await act(async () => { fireEvent.load(photo); await vi.advanceTimersByTimeAsync(10000); });
    expect(progress.mock.calls.every(([seconds]) => seconds === 0)).toBe(true);
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.instances).not.toContain(voice);

    await act(async () => { ready(); await vi.advanceTimersByTimeAsync(1600); });
    expect(progress.mock.calls.at(-1)![0]).toBeGreaterThan(1.3);
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.instances).not.toContain(voice);

    await act(async () => { await vi.advanceTimersByTimeAsync(keepOpeningLeadSeconds("You are loved.", true)*1000); });
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.instances).toContain(voice);
  });
});
