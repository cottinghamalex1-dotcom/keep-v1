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

  it("resets every More section on tab changes and editor re-entry without changing saved settings", async () => {
    const { tools } = await openEditor({ ...project(), visualStyle: "Cool" });
    fireEvent.click(screen.getByRole("button", { name: "Open editing tools" }));
    const panels = [
      ["Photos", "More photo tools"],
      ["Captions", "More caption tools"],
      ["Music", "More music & mixing"],
      ["Voice", "More voice & music settings"],
      ["Style", "Explore 4 more looks"],
    ] as const;
    const visit = (panel: string, label: string) => {
      fireEvent.click(within(tools).getByRole("button", { name: panel }));
      const summary = screen.getByText(label).closest("summary")!;
      const details = summary.closest("details")!;
      expect(details.open).toBe(false);
      expect(summary.nextElementSibling).not.toHaveClass("border-t");
      return { summary, details };
    };
    for (const [panel, label] of panels) {
      const { summary, details } = visit(panel, label);
      fireEvent.click(summary);
      expect(details.open).toBe(true);
      fireEvent.click(summary);
      expect(details.open).toBe(false);
      fireEvent.click(summary);
      expect(details.open).toBe(true);
    }
    for (const [panel, label] of panels) {
      const { summary, details } = visit(panel, label);
      fireEvent.click(summary);
      expect(details.open).toBe(true);
      if (panel === "Style") {
        expect(screen.getByRole("button", { name: "Cool", exact: true })).toHaveAttribute("aria-pressed", "true");
        fireEvent.click(screen.getByRole("button", { name: "Vintage", exact: true }));
        expect(details.open).toBe(true);
      }
    }
    fireEvent.click(screen.getByRole("button", { name: "Hide editing tools" }));
    fireEvent.click(screen.getByRole("button", { name: "Open editing tools" }));
    expect(screen.getByText("More photo tools").closest("details")?.open).toBe(false);
    const { summary } = visit("Style", "Explore 4 more looks");
    fireEvent.click(summary);
    expect(screen.getByRole("button", { name: "Vintage", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps Play above Close in a single right-side control group on all five tabs, including Photos", async () => {
    const { tools, audio } = await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Open editing tools" }));
    const group = screen.getByRole("group", { name: "Editor preview controls" });
    const canvas = document.querySelector(".keep-studio-canvas")!;
    const play = within(group).getByRole("button", { name: "Play video preview" });
    const close = within(group).getByRole("button", { name: "Hide editing tools" });
    expect(within(group).getAllByRole("button")).toEqual([play, close]);
    expect(canvas.nextElementSibling).toBe(group);
    expect(canvas.querySelector("button")).toBeNull();

    fireEvent.click(within(tools).getByRole("button", { name: "Photos" }));
    fireEvent.click(play);
    expect(within(group).getByRole("button", { name: "Pause video preview" })).toBe(play);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    audio.currentTime = 11;
    fireEvent.timeUpdate(audio);
    expect(screen.getByRole("button", { name: "Select photo 2 of 3" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(play);
    expect(play).toHaveAttribute("aria-label", "Play video preview");

    for (const panel of ["Captions", "Music", "Voice", "Style", "Photos"]) {
      fireEvent.click(within(tools).getByRole("button", { name: panel }));
      expect(screen.getByRole("group", { name: "Editor preview controls" })).toBe(group);
      expect(within(group).getAllByRole("button")).toEqual([play, close]);
      expect(play).toHaveAttribute("aria-label", "Play video preview");
    }
    fireEvent.click(close);
    expect(screen.queryByRole("group", { name: "Editor preview controls" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open editing tools" })).toBeInTheDocument();
  });

  it("keeps the paused caption preview clear of playback and close controls at every caption position", async () => {
    const { tools } = await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Open editing tools" }));
    fireEvent.click(within(tools).getByRole("button", { name: "Captions" }));
    const canvas = document.querySelector(".keep-studio-canvas")!;
    const editor = screen.getByRole("region", { name: "Caption editing" });
    const slider = within(editor).getByRole("slider", { name: "Caption size" });
    const play = screen.getByRole("button", { name: "Play video preview" });
    const close = screen.getByRole("button", { name: "Hide editing tools" });
    expect(canvas).not.toContainElement(play);
    expect(canvas).not.toContainElement(close);
    expect(canvas.querySelector("button")).toBeNull();

    fireEvent.change(slider, { target: { value: "80" } });
    const caption = canvas.querySelector<HTMLElement>(".keep-caption-visible")!;
    expect(caption).toHaveTextContent("You are my best friend.");
    expect(slider).toHaveValue("80");
    fireEvent.change(slider, { target: { value: "130" } });
    expect(slider).toHaveValue("130");
    const captionPositions = new Set<string>();
    for (const position of ["top", "middle", "bottom"]) {
      const button = within(editor).getByRole("button", { name: position, exact: true });
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-pressed", "true");
      expect(canvas).toContainElement(caption);
      captionPositions.add(caption.parentElement!.style.top);
      expect(canvas.querySelector("button")).toBeNull();
    }
    expect(captionPositions.size).toBe(3);
    fireEvent.click(play);
    expect(canvas).not.toContainElement(screen.getByRole("button", { name: "Pause video preview" }));
    fireEvent.click(close);
    expect(screen.queryByRole("region", { name: "Caption editing" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open editing tools" })).toBeInTheDocument();
  });

  it("demonstrates the outgoing photo transition in place without playing or moving the film", async () => {
    const { tools, audio } = await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Open editing tools" }));
    fireEvent.click(within(tools).getByRole("button", { name: "Photos" }));
    const group = screen.getByRole("group", { name: "Transition" });
    const photo = screen.getByRole("button", { name: "Select photo 1 of 3" });
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    play.mockClear();
    const time = audio.currentTime;
    vi.useFakeTimers();
    const fade = within(group).getByRole("button", { name: "Fade" });
    fireEvent.click(fade);
    const preview = screen.getByTestId("photo-transition-preview");
    expect(preview).toHaveAttribute("data-transition", "fade");
    expect(preview.querySelector("img")).toHaveAttribute("src", "/b.jpg");
    expect(fade).toHaveAttribute("aria-pressed", "true");
    expect(photo).toHaveAttribute("aria-pressed", "true");
    expect(preview).toHaveStyle({ opacity: "0", transition: "opacity 570ms ease-in-out" });
    fireEvent.load(preview.querySelector("img")!);
    act(() => vi.advanceTimersByTime(250));
    expect(preview).toHaveStyle({ opacity: "1" });
    act(() => vi.advanceTimersByTime(1220));
    expect(screen.queryByTestId("photo-transition-preview")).not.toBeInTheDocument();
    expect(photo).toHaveAttribute("aria-pressed", "true");
    expect(audio.currentTime).toBe(time);
    expect(play).not.toHaveBeenCalled();

    // Even a tap on the already selected option replays the demonstration.
    fireEvent.click(fade);
    expect(screen.getByTestId("photo-transition-preview")).not.toBe(preview);
    const pending = screen.getByTestId("photo-transition-preview");
    fireEvent.load(pending.querySelector("img")!);
    const dissolve = within(group).getByRole("button", { name: "Dissolve" });
    fireEvent.click(dissolve);
    const slow = screen.getByTestId("photo-transition-preview");
    expect(slow).toHaveStyle({ opacity: "0", transition: "opacity 830ms ease-in-out" });
    act(() => vi.advanceTimersByTime(250));
    expect(slow).toHaveStyle({ opacity: "0" }); // stale fade timer cannot reveal it
    const cut = within(group).getByRole("button", { name: "Cut" });
    fireEvent.click(cut);
    const instant = screen.getByTestId("photo-transition-preview");
    expect(instant).toHaveStyle({ opacity: "0", transition: "none" });
    fireEvent.load(instant.querySelector("img")!);
    act(() => vi.advanceTimersByTime(250));
    expect(instant).toHaveStyle({ opacity: "1" });
    fireEvent.click(screen.getByRole("button", { name: "Select photo 3 of 3" }));
    expect(screen.queryByTestId("photo-transition-preview")).not.toBeInTheDocument();
    expect(cut).toBeDisabled();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole("button", { name: "Select photo 3 of 3" })).toHaveAttribute("aria-pressed", "true");
    expect(play).not.toHaveBeenCalled();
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

  it("paints fractional scrubber progress on animation frames without waiting for native timeupdate or route renders", async () => {
    const { audio } = await openEditor();
    const scrubber = screen.getByRole("slider", { name: "Seek through your Keep" }) as HTMLInputElement;
    vi.useFakeTimers();
    fireEvent.change(scrubber, { target: { value: "12" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Play preview" })); });
    for (const time of [12.02, 12.04, 12.06, 12.08, 12.10, 12.12, 12.14, 12.16, 13, 14, 15]) {
      audio.currentTime = time;
      // Safari may dispatch timeupdate infrequently. The native clock is
      // still sampled every paint, including between editor state commits.
      act(() => vi.advanceTimersByTime(20));
      expect(Number(scrubber.value)).toBeCloseTo(time, 2);
    }
    expect(screen.getByLabelText("Preview playback")).toHaveTextContent("0:15 / 0:30");

    // Genuine buffering must not make a synthetic clock run ahead.
    fireEvent.waiting(audio);
    act(() => vi.advanceTimersByTime(500));
    expect(scrubber).toHaveValue("15");

    // A pause and manual seek take effect immediately, with no stale repaint.
    fireEvent.click(screen.getByRole("button", { name: "Pause preview" }));
    fireEvent.change(scrubber, { target: { value: "4.25" } });
    act(() => vi.advanceTimersByTime(100));
    expect(audio.currentTime).toBe(4.25);
    expect(scrubber).toHaveValue("4.25");
    expect(screen.getByLabelText("Preview playback")).toHaveTextContent("0:04 / 0:30");
  });

  it("keeps the scrubber under the finger and only seeks the narration when released", async () => {
    const { audio } = await openEditor();
    const slider = screen.getByRole("slider", { name: "Seek through your Keep" }) as HTMLInputElement;
    vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({ left: 20, width: 324 } as DOMRect);
    const pointer = (type: string, clientX: number, pointerId = 1) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button: 0 });
      Object.defineProperties(event, { pointerId: { value: pointerId }, isPrimary: { value: pointerId === 1 } });
      fireEvent(slider, event);
    };

    fireEvent.change(slider, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Play preview" }));
    pointer("pointerdown", 82); // 5 seconds
    expect(screen.getByRole("button", { name: "Play preview" })).toBeInTheDocument();
    pointer("pointermove", 182); // 15 seconds
    expect(slider).toHaveValue("15");
    expect(screen.getByLabelText("Preview playback")).toHaveTextContent("0:15 / 0:30");
    expect(audio.currentTime).toBe(5);
    // A queued playback event and incidental second touch cannot pull it back.
    audio.currentTime = 5.1;
    fireEvent.timeUpdate(audio);
    pointer("pointermove", 332, 2);
    expect(slider).toHaveValue("15");
    pointer("pointermove", 282); // 25 seconds
    expect(slider).toHaveValue("25");
    expect(audio.currentTime).toBe(5.1);
    pointer("pointerup", 282);
    expect(audio.currentTime).toBe(25);
    expect(slider).toHaveValue("25");
    pointer("lostpointercapture", 0);
    expect(audio.currentTime).toBe(25);
    fireEvent.click(screen.getByRole("button", { name: "Play preview" }));
    expect(audio.currentTime).toBe(25);
    fireEvent.click(screen.getByRole("button", { name: "Pause preview" }));

    // Tap anywhere on the track, move outside it, or lose the gesture.
    pointer("pointerdown", 132);
    pointer("pointerup", 132);
    expect(audio.currentTime).toBe(10);
    pointer("pointerdown", 132);
    pointer("pointermove", -20);
    expect(slider).toHaveValue("0");
    pointer("pointercancel", -20);
    expect(audio.currentTime).toBe(0);
    pointer("pointerdown", 132);
    pointer("pointerup", 500);
    expect(audio.currentTime).toBe(30);
    expect(slider).toHaveValue("30");

    // Native keyboard/assistive-technology changes still use the same transport.
    fireEvent.change(slider, { target: { value: "12.5" } });
    expect(audio.currentTime).toBe(12.5);
  });

  it("plays directly from a scrambled mobile gesture, without another silent prime or the opening lead", async () => {
    const mix = {
      unlock: vi.fn(async () => {}), prepare: vi.fn(async () => {}),
      primeNarration: vi.fn(async () => true), cancelNarrationPrime: vi.fn(),
      releaseNarration: vi.fn(), play: vi.fn(async () => {}), pause: vi.fn(async () => {}),
      stop: vi.fn(async () => {}), seekNarration: vi.fn(), setLevels: vi.fn(),
      setNarrationDuration: vi.fn(), setTrackMutes: vi.fn(), setVoiceTone: vi.fn(),
      restartMusic: vi.fn(), musicPosition: vi.fn(() => 0),
    };
    createMix.mockReturnValue(mix);
    const { audio } = await openEditor();
    const slider = screen.getByRole("slider", { name: "Seek through your Keep" }) as HTMLInputElement;
    vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({ left: 20, width: 324 } as DOMRect);
    const pointer = (type: string, clientX: number) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button: 0 });
      Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
      fireEvent(slider, event);
    };
    let finishPrime!: (ok: boolean) => void;
    mix.primeNarration.mockImplementationOnce(() => new Promise<boolean>(resolve => { finishPrime = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Play preview" }));
    expect(mix.primeNarration).toHaveBeenCalledOnce();

    // Drop pointerup (mobile browser lost capture), then tap Play anyway.
    pointer("pointerdown", 132);
    pointer("pointermove", 252); // 22 seconds
    expect(slider).toHaveValue("22");
    const nativePlay = vi.mocked(HTMLMediaElement.prototype.play);
    nativePlay.mockClear();
    let finishPlay!: () => void;
    nativePlay.mockImplementationOnce(() => new Promise<void>(resolve => { finishPlay = resolve; }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Play preview" }));
      expect(nativePlay).toHaveBeenCalledOnce(); // native request in original tap
      expect(audio.currentTime).toBe(22);
      expect(mix.primeNarration).toHaveBeenCalledOnce();
      expect(mix.releaseNarration).toHaveBeenCalledOnce();
      finishPrime(false); // obsolete authorization must not stop the new playback
      finishPlay();
    });
    expect(mix.play).toHaveBeenCalled();
    expect(mix.seekNarration).toHaveBeenLastCalledWith(22);
    expect(screen.getByRole("button", { name: "Pause preview" })).toBeInTheDocument();
    expect(document.querySelector(".keep-studio-canvas")).toHaveTextContent("Happy birthday.");
    audio.currentTime = 23;
    fireEvent.timeUpdate(audio);
    expect(slider).toHaveValue("23");

    // A second seek while the previous play request is pending must not be
    // cancelled by the old request rejecting, and must resume its own time.
    fireEvent.click(screen.getByRole("button", { name: "Pause preview" }));
    pointer("pointerdown", 152);
    pointer("pointerup", 152);
    let rejectOld!: (error: Error) => void;
    nativePlay.mockImplementationOnce(() => new Promise<void>((_, reject) => { rejectOld = reject; }));
    fireEvent.click(screen.getByRole("button", { name: "Play preview" }));
    pointer("pointerdown", 232);
    pointer("pointerup", 232);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Play preview" }));
      rejectOld(new Error("Superseded"));
    });
    expect(audio.currentTime).toBe(20);
    expect(mix.seekNarration).toHaveBeenLastCalledWith(20);
    expect(screen.getByRole("button", { name: "Pause preview" })).toBeInTheDocument();
  });

  it("times out an unresolved mid-film play attempt instead of leaving the editor stuck", async () => {
    const { audio } = await openEditor();
    const slider = screen.getByRole("slider", { name: "Seek through your Keep" });
    fireEvent.change(slider, { target: { value: "20" } });
    vi.useFakeTimers();
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(() => new Promise<void>(() => {}));
    fireEvent.click(screen.getByRole("button", { name: "Play preview" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(8050); });
    expect(screen.getByRole("button", { name: "Play preview" })).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Play preview" })); });
    expect(audio.currentTime).toBe(20);
    expect(screen.getByRole("button", { name: "Pause preview" })).toBeInTheDocument();
  });

  it("defaults new Keeps to one-line short captions", async () => {
    const fresh = project();
    expect(fresh.captionLines).toBe(1);
    expect(fresh.captionWordsPerCue).toBe(3);
    const { tools } = await openEditor(fresh);
    fireEvent.click(screen.getByRole("button", { name: "Open editing tools" }));
    fireEvent.click(within(tools).getByRole("button", { name: "Captions" }));
    fireEvent.click(screen.getByText("More caption tools"));
    expect(screen.getByRole("combobox", { name: "Maximum caption lines" })).toHaveValue("1");
    expect(screen.getByRole("button", { name: "Short", exact: true })).toHaveAttribute("aria-pressed", "true");

  });

  it("preserves explicit saved caption line and length choices", async () => {
    const old = { ...project(), captionLines: 3, captionWordsPerCue: 8 };
    const reopened = await openEditor(old);
    fireEvent.click(screen.getByRole("button", { name: "Open editing tools" }));
    fireEvent.click(within(reopened.tools).getByRole("button", { name: "Captions" }));
    fireEvent.click(screen.getByText("More caption tools"));
    expect(screen.getByRole("combobox", { name: "Maximum caption lines" })).toHaveValue("3");
    expect(screen.getByRole("button", { name: "Long", exact: true })).toHaveAttribute("aria-pressed", "true");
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
