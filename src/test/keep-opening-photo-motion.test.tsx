import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepPlayer } from "@/components/keep-player";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import { keepOpeningLeadSeconds } from "@/lib/keep-opening-timing";
import { LIVE_OPENING_PHOTO_HOLD_SECONDS } from "@/lib/keep-live-camera";
import { cameraMotion } from "../../supabase/functions/keep-render/composition";

const mixer = vi.hoisted(() => {
  let startedAt: number | undefined;
  let position = 0;
  return {
  prepare: vi.fn(async () => {}),
  unlock: vi.fn(async () => {}),
  releaseNarration: vi.fn(),
  primeNarration: vi.fn(async (element: HTMLMediaElement) => { await element.play(); element.pause(); element.currentTime = 0; return true; }),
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
  createKeepVoiceMix: (element: HTMLMediaElement) => ({ ...mixer, primeNarration: () => mixer.primeNarration(element) }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  // jsdom never downloads media; represent a fully buffered narration in
  // existing timing tests. The slow-start regression overrides this per element.
  const ready = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "readyState")!.get!;
  const buffered = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "buffered")!.get!;
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockImplementation(function(this: HTMLMediaElement) {
    return this.tagName === "AUDIO" ? 4 : ready.call(this);
  });
  vi.spyOn(HTMLMediaElement.prototype, "buffered", "get").mockImplementation(function(this: HTMLMediaElement) {
    return this.tagName === "AUDIO" ? { length: 1, start: () => 0, end: () => 200 } : buffered.call(this);
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("opening photo camera continuity", () => {
  it("keeps the music and spoken opening at zero until the opening narration is buffered", async () => {
    const progress = vi.fn();
    const report = vi.fn();
    mixer.play.mockClear();
    const { container } = render(<KeepPlayer name="Hannah" from="Alex" year="2026" onExit={() => {}}
      recipient externalCinematicOpening onOpeningProgress={progress} onPlaybackStarted={report}
      audioUrl="blob:slow-opening-voice" audioDuration={60} openingMessage="You are loved."
      media={[{url:"/first-photo.jpg",kind:"image"}]} />);
    const voice = container.querySelector("audio")!;
    const photo = container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
    let bufferedUntil = 2;
    Object.defineProperty(voice, "buffered", { configurable: true, get: () => ({
      length: 1, start: () => 0, end: () => bufferedUntil,
    }) });
    await act(async () => { fireEvent.load(photo); await vi.advanceTimersByTimeAsync(3000); });
    expect(mixer.play).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
    expect(voice.currentTime).toBe(0);
    expect(progress.mock.calls.every(([seconds]) => seconds === 0)).toBe(true);
    await act(async () => { bufferedUntil = 15; fireEvent.progress(voice); await vi.advanceTimersByTimeAsync(100); });
    expect(mixer.play).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
    expect(voice.currentTime).toBe(0);
  });

  it.each([true, false])("holds the first photo perfectly still through voice onset, then eases into motion (recipient=%s)", async recipient => {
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
      const initialTransform = photo.style.transform;
      await act(async () => { await vi.advanceTimersByTimeAsync((intro - 0.2) * 1000); });
      expect(photo.style.transform).toBe(initialTransform);
      await act(async () => { await vi.advanceTimersByTimeAsync(201); });
      expect(photo.style.transform).toBe(initialTransform);
      expect(photo.style.animation).toBe("none");
      expect(photo.style.transition).toBe("");
      expect(container.querySelector('img[decoding="async"]')).toBe(photo);
      audio.currentTime = LIVE_OPENING_PHOTO_HOLD_SECONDS / 2;
      fireEvent.timeUpdate(audio);
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
      expect(photo.style.transform).toBe(initialTransform);
      audio.currentTime = 1.75;
      fireEvent.timeUpdate(audio);
      await act(async () => { await vi.advanceTimersByTimeAsync(750); });
      expect((scale()-from)*Math.sign(to-from)).toBeGreaterThan(0);
      expect(Math.abs(scale()-from)).toBeLessThan(0.01);
      unmount();
    }
  });

  it("keeps the selected first-photo cover and the real browser film at exactly the same framing throughout the dissolve", async () => {
    const message = "You are loved.";
    const item = {url:"/opening.jpg",kind:"image" as const,focusX:30,focusY:70,zoom:1.22,motion:"out" as const,displayDurationSec:4};
    const {container} = render(<KeepRecipientExperience name="Hannah" from="Alex" year="2026"
      visitId="live-camera-handoff" persistVisit={false} coverPhotoUrl={item.url} coverPhotoIndex={0}
      audioUrl="blob:cover-narration" audioDuration={8} openingMessage={message}
      media={[item,{url:"/second.jpg",kind:"image",displayDurationSec:4}]} />);
    const cover = container.querySelector<HTMLImageElement>(".keep-first-play__cover")!;
    const initial = cover.style.transform;
    const photo = container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
    expect(photo.style.transform).toBe(initial);
    expect(photo.style.objectPosition).toBe(cover.style.objectPosition);
    await act(async () => { fireEvent.load(photo); });
    await act(async () => { fireEvent.click(screen.getByRole("button",{name:"Experience your Keep"})); });
    const lead = keepOpeningLeadSeconds(message,true);
    await act(async () => { await vi.advanceTimersByTimeAsync((lead - .4)*1000); });
    expect(cover.style.transform).toBe(initial);
    expect(photo.style.transform).toBe(initial);
    const audio = container.querySelector("audio")!;
    Object.defineProperty(audio,"duration",{value:6,configurable:true});
    fireEvent.loadedMetadata(audio); // Older saved metadata may differ from the actual voice.
    expect(photo.style.transform).toBe(initial);
    await act(async () => { await vi.advanceTimersByTimeAsync(450); });
    expect(photo.style.transform).toBe(initial);
    expect(container.querySelector('img[decoding="async"]')).toBe(photo);
  });

  it("keeps captions and pre-decoded photos aligned across the first three boundaries of a 78-caption, 29-moment draft", async () => {
    // Anonymized reproduction of real timing metadata, not the customer's words or media.
    const duration = 98.6013125;
    const firstScene = 3.478472896937636;
    const media = Array.from({length:29}, (_,i) => ({kind:"image" as const,url:`/test-photo-${i}.jpg`,displayDurationSec:i<5?firstScene:(duration-5*firstScene)/24}));
    const ranges = [[.62,1.68],[1.68,2.74],[3.18,3.9685714286],[3.9685714286,4.56],[4.56,5.46],[5.46,6.36],[6.47,8.28],[8.07,8.66],[9.16,10.090909],[10.090909,11.021818],[11.021818,11.72]];
    const captions = Array.from({length:78}, (_,i) => {
      const [start,end] = ranges[i] ?? [12+(i-11)*1.28,Math.min(duration,13.1+(i-11)*1.28)];
      return {text:`Spoken phrase ${i+1}`,start,end};
    });
    const {container} = render(<KeepPlayer name="Friend" from="Creator" year="2026" onExit={()=>{}} audioUrl="blob:timing-repro" audioDuration={duration} media={media} captionCues={captions}/>);
    const voice = container.querySelector("audio")!;
    Object.defineProperty(voice,"duration",{value:duration,configurable:true});
    const photo = (i:number) => container.querySelector<HTMLImageElement>(`img[src="/test-photo-${i}.jpg"]`);
    const currentCaption = () => container.querySelector(".keep-caption-visible")?.textContent;
    const first = photo(0)!;
    const second = photo(1)!;
    expect(second).not.toBeNull(); // actual DOM layer is staged before narration
    expect(second.parentElement?.style.opacity).toBe("0");
    await act(async()=>{fireEvent.load(first);fireEvent.load(second);});
    await act(async()=>{await vi.advanceTimersByTimeAsync(keepOpeningLeadSeconds(undefined,false)*1000+100);});
    voice.currentTime = 3.45;
    fireEvent.timeUpdate(voice);
    expect(currentCaption()).toBe("Spoken phrase 3");
    expect(second.parentElement?.style.opacity).toBe("0");
    voice.currentTime = 4.05;
    fireEvent.timeUpdate(voice);
    expect(currentCaption()).toBe("Spoken phrase 4");
    expect(photo(1)).toBe(second); // no remount or second decode at the first boundary
    expect(second.parentElement?.style.opacity).toBe("1");
    await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});
    const third = photo(2)!;
    expect(third).not.toBeNull();
    fireEvent.load(third);
    voice.currentTime = 7.02;
    fireEvent.timeUpdate(voice);
    expect(currentCaption()).toBe("Spoken phrase 7");
    expect(photo(2)).toBe(third);
    expect(third.parentElement?.style.opacity).toBe("1");
    await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});
    const fourth = photo(3)!;
    fireEvent.load(fourth);
    voice.currentTime = 10.45;
    fireEvent.timeUpdate(voice);
    expect(currentCaption()).toBe("Spoken phrase 10");
    expect(photo(3)).toBe(fourth);
    expect(fourth.parentElement?.style.opacity).toBe("1");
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

  it("rewinds a 22-second narration position restored during the actual recipient's opening before releasing voice or captions", async () => {
    const report = vi.fn();
    const {container} = render(<KeepRecipientExperience name="Trevor" from="Alex" year="2026"
      visitId="trevor-recipient-zero" persistVisit={false} preferOnline
      coverPhotoUrl="/first-photo.jpg" openingMessage="A special message for you."
      audioUrl="/voice.wav" audioDuration={60} onFirstExperience={report}
      media={[{url:"/first-photo.jpg",kind:"image"},{url:"/next-photo.jpg",kind:"image"}]} />);
    const voice = container.querySelector("audio")!;
    const photo = container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
    const nativePlay = vi.mocked(HTMLMediaElement.prototype.play);
    mixer.releaseNarration.mockClear();
    await act(async () => { fireEvent.load(photo); fireEvent.click(screen.getByRole("button", {name:"Experience your Keep"})); await vi.advanceTimersByTimeAsync(100); });
    expect(nativePlay.mock.instances.filter(el => el === voice)).toHaveLength(1);
    let position = 22, seeking = false;
    Object.defineProperties(voice, {
      currentTime: { configurable:true, get:()=>position, set:(value:number)=>{position=value;seeking=true;} },
      seeking: { configurable:true, get:()=>seeking },
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(keepOpeningLeadSeconds("A special message for you.",true)*1000+100); });
    expect(position).toBe(0);
    expect(mixer.releaseNarration).not.toHaveBeenCalled();
    expect(nativePlay.mock.instances.filter(el => el === voice)).toHaveLength(1);
    expect(report).not.toHaveBeenCalled();
    await act(async () => { seeking=false; fireEvent.seeked(voice); });
    expect(mixer.releaseNarration).toHaveBeenCalledOnce();
    expect(nativePlay.mock.instances.filter(el => el === voice)).toHaveLength(2);
    expect(voice.currentTime).toBe(0);
    fireEvent.playing(voice);
    expect(report).toHaveBeenCalledOnce();
  });

  it("rejects a late native narration playback event at 22 seconds, then starts at zero without restarting a normal resume", async () => {
    const report = vi.fn();
    const {container} = render(<KeepRecipientExperience name="Trevor" from="Alex" year="2026"
      visitId="trevor-native-start" persistVisit={false} preferOnline
      coverPhotoUrl="/first-photo.jpg" openingMessage="A special message for you."
      audioUrl="/voice.wav" audioDuration={60} onFirstExperience={report}
      media={[{url:"/first-photo.jpg",kind:"image"},{url:"/next-photo.jpg",kind:"image"}]} />);
    const voice = container.querySelector("audio")!;
    const photo = container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
    const positions: number[] = [];
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(function(this: HTMLMediaElement) {
      if (this === voice) {
        positions.push(this.currentTime);
        if (positions.length === 2) this.currentTime = 22;
        fireEvent.playing(this);
      }
      return Promise.resolve();
    });
    await act(async () => {
      fireEvent.load(photo);
      fireEvent.click(screen.getByRole("button", {name:"Experience your Keep"}));
      await vi.advanceTimersByTimeAsync(keepOpeningLeadSeconds("A special message for you.",true)*1000+500);
    });
    expect(report).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(positions).toEqual([0,0,0]);
    expect(voice.currentTime).toBe(0);
    expect(report).toHaveBeenCalledOnce();
    voice.currentTime=22;
    fireEvent.playing(voice);
    expect(voice.currentTime).toBe(22);
    expect(positions).toHaveLength(3);
  });

  it("authorizes the same narration element in the original tap and crosses the dedication without another gesture", async () => {
    const unlockAudioRef = { current: null as (() => void) | null };
    const progress = vi.fn();
    const report = vi.fn();
    const props = {name:"Hannah", from:"Alex", year:"2026", onExit:()=>{}, recipient:true,
      externalCinematicOpening:true, audioUrl:"blob:gesture-required", audioDuration:105,
      openingMessage:"You are loved.", media:[{url:"/first-photo.jpg",kind:"image" as const}],
      unlockAudioRef, onOpeningProgress:progress, onPlaybackStarted:report};
    const {container, rerender, queryByRole} = render(<KeepPlayer {...props} startRequested={false} />);
    const voice = container.querySelector("audio")!;
    const photo = container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
    let gesture = false, authorized = false;
    let finishPriming!: () => void;
    const ready = new Promise<void>(resolve => { finishPriming = resolve; });
    const nativePlay = vi.mocked(HTMLMediaElement.prototype.play);
    nativePlay.mockImplementation(function(this: HTMLMediaElement) {
      if (this !== voice) return Promise.resolve();
      if (!authorized && !gesture) return Promise.reject(new DOMException("Please tap again", "NotAllowedError"));
      if (!authorized) {
        authorized = true;
        this.currentTime = 0.08;
        fireEvent.play(this);
        fireEvent.playing(this); // Silent preflight must not report a real viewing.
        return ready;
      }
      fireEvent.play(this);
      fireEvent.playing(this);
      return Promise.resolve();
    });
    await act(async () => { fireEvent.load(photo); await vi.advanceTimersByTimeAsync(1000); });
    expect(nativePlay.mock.instances).not.toContain(voice);
    mixer.play.mockClear();
    mixer.releaseNarration.mockClear();
    await act(async () => {
      gesture = true;
      unlockAudioRef.current!();
      gesture = false;
      rerender(<KeepPlayer {...props} startRequested />);
    });
    expect(authorized).toBe(true);
    expect(nativePlay.mock.instances.filter(element => element === voice)).toHaveLength(1);
    expect(report).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(mixer.play).not.toHaveBeenCalled();
    expect(progress.mock.calls.every(([seconds]) => seconds === 0)).toBe(true);
    await act(async () => { finishPriming(); await vi.advanceTimersByTimeAsync(1700); });
    expect(voice.currentTime).toBe(0);
    expect(mixer.play).toHaveBeenCalled();
    expect(progress.mock.calls.at(-1)![0]).toBeGreaterThan(1.3);
    expect(report).not.toHaveBeenCalled();
    const pauses = mixer.pause.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(keepOpeningLeadSeconds(props.openingMessage,true)*1000); });
    expect(nativePlay.mock.instances.filter(element => element === voice)).toHaveLength(2);
    expect(mixer.releaseNarration).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
    expect(mixer.pause.mock.calls.length).toBe(pauses);
    expect(queryByRole("button", { name: "Tap to start your Keep" })).not.toBeInTheDocument();
  });
});
