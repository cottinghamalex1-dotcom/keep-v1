import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newProject, type KeepProject } from "@/lib/keep-project";
import { KEEP_MUSIC_LEAD_SECONDS, KEEP_MUSIC_TAIL_SECONDS } from "@/lib/keep-audio";
import { Route } from "@/routes/index";

const { loadEditableKeep, createMix } = vi.hoisted(() => ({
  loadEditableKeep: vi.fn(),
  createMix: vi.fn(),
}));
vi.mock("@/lib/keep-cloud", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/keep-cloud")>(),
  activeKeepSession: vi.fn(async () => ({ user: { id: "creator" } })),
  loadEditableKeep,
}));
vi.mock("@/hooks/use-keep-autosave", () => ({
  useKeepAutosave: () => ({ status: "saved", retry: vi.fn(), flush: vi.fn() }),
}));
vi.mock("@/components/keep-notification-settings", () => ({ KeepNotificationSettingsPanel: () => null }));
vi.mock("@/lib/keep-audio", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/keep-audio")>(),
  createKeepVoiceMix: createMix,
}));

const project = (): KeepProject => ({
  ...newProject(),
  active: true, draftOwnerId: "creator", publicationId: "test-keep", publicationToken: "same-link",
  stage: "editor", recipientName: "Hannah", voiceMode: "together", voiceRecordingLocation: "remote",
  creativePrepared: true,
  contributors: [{ id: "a", name: "Alex" }, { id: "b", name: "Diane" }, { id: "c", name: "Mark" }],
  paragraphSpeakers: ["a", "b", "c"],
  messageParagraphs: ["You are my best friend.", "We love you so much.", "Happy birthday."],
  voiceParts: [
    { paragraphIndex: 0, contributorId: "a", textFingerprint: "You are my best friend.", audioId: "voice-a", durationSec: 10 },
    { paragraphIndex: 1, contributorId: "b", textFingerprint: "We love you so much.", audioId: "voice-b", durationSec: 10 },
    { paragraphIndex: 2, contributorId: "c", textFingerprint: "Happy birthday.", audioId: "voice-c", durationSec: 10 },
  ],
  groupVoiceSignature: "a::You are my best friend.::voice-a\nb::We love you so much.::voice-b\nc::Happy birthday.::voice-c",
  memories: [
    { id: "a-photo", kind: "image", source: "upload", url: "/a.jpg", displayDurationSec: 10, contributorId: "a" },
    { id: "b-photo", kind: "image", source: "upload", url: "/b.jpg", displayDurationSec: 10, contributorId: "b" },
    { id: "c-photo", kind: "image", source: "upload", url: "/c.jpg", displayDurationSec: 10, contributorId: "c" },
  ],
  finalVoiceRecording: { audioId: "voice", audioUrl: "/voice.wav", durationSec: 30, demo: false },
  captionStyle: "Story",
  captionCues: [
    { text: "You are my best friend.", start: 0, end: 10 },
    { text: "We love you so much.", start: 10, end: 20 },
    { text: "Happy birthday.", start: 20, end: 30 },
  ],
  captionTranscript: "You are my best friend. We love you so much. Happy birthday.",
});

async function openEditor(saved = project()) {
  loadEditableKeep.mockResolvedValue(saved);
  const Creator = Route.options.component!;
  const { container } = render(<Creator />);
  const tools = await screen.findByRole("navigation", { name: "Editing tools" });
  const audio = container.querySelector("audio")!;
  expect(audio).toBeTruthy();
  return { tools, audio };
}

describe("inline editor full-film transport", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/?edit=test-keep");
    localStorage.clear();
    createMix.mockReset().mockReturnValue(null);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("restarts a complete collaborative film after inspecting and resizing a later caption, then continues across all contributors", async () => {
    const { tools, audio } = await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Open editing tools" }));
    fireEvent.click(within(tools).getByRole("button", { name: "Captions" }));
    const editor = screen.getByRole("region", { name: "Caption editing" });
    fireEvent.click(within(editor).getByRole("button", { name: "Next" }));
    expect(audio.currentTime).toBeCloseTo(10.02);
    fireEvent.change(within(editor).getByRole("slider", { name: "Caption size" }), { target: { value: "130" } });
    expect(within(editor).getByRole("slider", { name: "Caption size" })).toHaveValue("130");

    fireEvent.click(screen.getByRole("button", { name: "Play video preview" }));
    expect(audio.currentTime).toBe(0);
    expect(screen.getByRole("button", { name: "Pause video preview" })).toBeInTheDocument();
    expect(within(editor).getByRole("textbox", { name: "Caption 1 text" })).toHaveValue("You are my best friend.");

    audio.currentTime = 11;
    fireEvent.timeUpdate(audio);
    expect(within(editor).getByRole("textbox", { name: "Caption 2 text" })).toHaveValue("We love you so much.");
    expect(screen.getByRole("button", { name: "Pause video preview" })).toBeInTheDocument();
    audio.currentTime = 21;
    fireEvent.timeUpdate(audio);
    expect(within(editor).getByRole("textbox", { name: "Caption 3 text" })).toHaveValue("Happy birthday.");
    expect(screen.getByRole("button", { name: "Pause video preview" })).toBeInTheDocument();

    // Pausing the full preview normally is not a new caption inspection.
    fireEvent.click(screen.getByRole("button", { name: "Pause video preview" }));
    fireEvent.click(screen.getByRole("button", { name: "Play video preview" }));
    expect(audio.currentTime).toBe(21);
    expect(within(editor).getByRole("slider", { name: "Caption size" })).toHaveValue("130");
  });

  it("does not let a queued native time update overwrite a direct caption jump while paused", async () => {
    const { tools, audio } = await openEditor();
    fireEvent.click(screen.getByRole("button", {name:"Open editing tools"}));
    fireEvent.click(within(tools).getByRole("button", {name:"Captions"}));
    fireEvent.click(screen.getByRole("button", {name:"Browse all captions"}));
    fireEvent.click(screen.getByRole("button", {name:/#3.*Happy birthday/}));
    expect(screen.getByRole("textbox", {name:"Caption 3 text"})).toHaveValue("Happy birthday.");
    // iOS can dispatch an old timeupdate after a new seek.
    audio.currentTime = .25;
    fireEvent.timeUpdate(audio);
    expect(screen.getByRole("textbox", {name:"Caption 3 text"})).toHaveValue("Happy birthday.");
    fireEvent.click(screen.getByRole("button", {name:"Previous"}));
    expect(screen.getByRole("textbox", {name:"Caption 2 text"})).toHaveValue("We love you so much.");
    expect(audio.currentTime).toBeCloseTo(10.02);
  });

  it("uses the actual recording duration rather than prematurely ending on stale saved timing", async () => {
    const saved = project();
    saved.finalVoiceRecording = { ...saved.finalVoiceRecording!, durationSec: 12 };
    const { audio } = await openEditor(saved);
    Object.defineProperty(audio, "duration", { configurable: true, value: 30 });
    fireEvent.loadedMetadata(audio);
    const scrubber = screen.getByRole("slider", { name: "Seek through your Keep" });
    expect(scrubber).toHaveAttribute("max", "30");
    fireEvent.change(scrubber, { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Play preview" }));
    expect(audio.currentTime).toBe(15);
    audio.currentTime = 25;
    fireEvent.timeUpdate(audio);
    expect(scrubber).toHaveValue("25");

    vi.useFakeTimers();
    audio.currentTime = 30;
    fireEvent.ended(audio);
    act(() => vi.advanceTimersByTime(KEEP_MUSIC_TAIL_SECONDS * 1000 + 100));
    expect(screen.getByRole("button", { name: "Play preview" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play preview" }));
    expect(audio.currentTime).toBe(0);
  });

  it("authorizes the actual narration element in the tap and does not pause at the music-to-voice handoff", async () => {
    const audioPlay = vi.mocked(HTMLMediaElement.prototype.play);
    const mix = {
      unlock: vi.fn(async () => {}),
      primeNarration: vi.fn(async () => true),
      releaseNarration: vi.fn(),
      play: vi.fn(async () => {}),
      pause: vi.fn(async () => {}),
      stop: vi.fn(async () => {}),
      seekNarration: vi.fn(),
      setLevels: vi.fn(),
      setNarrationDuration: vi.fn(),
      setTrackMutes: vi.fn(),
      setVoiceTone: vi.fn(),
      restartMusic: vi.fn(),
      musicPosition: vi.fn(() => 0),
    };
    createMix.mockReturnValue(mix);
    const { audio } = await openEditor();
    mix.primeNarration.mockImplementation(async () => {
      // This is the implementation's real silent native play/pause/rewind.
      await audio.play();
      audio.pause();
      audio.currentTime = 0;
      return true;
    });
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Play video preview" }));
      expect(mix.unlock).toHaveBeenCalledTimes(1);
      expect(mix.primeNarration).toHaveBeenCalledTimes(1);
      expect(audioPlay).toHaveBeenCalledTimes(1);
    });
    expect(mix.play).toHaveBeenCalled();
    expect(mix.releaseNarration).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(KEEP_MUSIC_LEAD_SECONDS * 1000 + 50); });
    expect(mix.releaseNarration).not.toHaveBeenCalled(); // wall clock alone cannot release voice
    mix.musicPosition.mockReturnValue(KEEP_MUSIC_LEAD_SECONDS);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(mix.releaseNarration).toHaveBeenCalledTimes(1);
    expect(audioPlay).toHaveBeenCalledTimes(2);
    audio.currentTime = 12;
    fireEvent.timeUpdate(audio);
    expect(screen.getByRole("button", { name: "Pause video preview" })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Seek through your Keep" })).toHaveValue("12");
  });
});
