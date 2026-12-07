import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { newProject, type KeepProject } from "@/lib/keep-project";
import { Route } from "@/routes/index";

const { loadEditableKeep } = vi.hoisted(() => ({ loadEditableKeep: vi.fn() }));

vi.mock("@/lib/keep-editor-quality", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/keep-editor-quality")>();
  return { ...actual, checkEditorQuality: (project: KeepProject, options: Parameters<typeof actual.checkEditorQuality>[1]) =>
    actual.checkEditorQuality(project, { ...options, probes: {
      media: async item => ({ width: 1080, height: 1920, duration: item.videoDurationSec ?? 15 }),
      audio: async (_url, _signal, mood) => ({ duration: mood ? 180 : 10, rms: mood ? .04 : .2, quietRms: .1, clipped: false }),
    } }) };
});
vi.mock("@/lib/keep-cloud", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/keep-cloud")>(),
  activeKeepSession: vi.fn(async () => ({ user: { id: "creator" } })),
  loadEditableKeep,
}));
vi.mock("@/hooks/use-keep-autosave", () => ({
  useKeepAutosave: () => ({ status: "saved", retry: vi.fn(), flush: vi.fn() }),
}));
vi.mock("@/components/keep-notification-settings", () => ({ KeepNotificationSettingsPanel: () => null }));
vi.mock("@/components/keep-player", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/keep-player")>();
  return {
    ...actual,
    KeepPlayer: ({ onExit, onFinish, media, audioUrl, musicMood }: ComponentProps<typeof actual.KeepPlayer>) =>
      <section aria-label="Main film preview">
        <span>{media?.[0]?.url}</span>
        <span>{audioUrl}</span>
        <span>{musicMood}</span>
        <button onClick={onExit}>Exit preview</button>
        <button onClick={onFinish}>Finish film</button>
      </section>,
  };
});

describe("shared creator film preview", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/?edit=test-keep");
    localStorage.clear();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  const modes = [
    ["Solo", "solo", "in_person"],
    ["Together", "together", "in_person"],
    ["Remote", "together", "remote"],
  ] as const;

  it("reviews just the current photo in place and preserves the editor workspace and playhead", async () => {
    const project: KeepProject = {
      ...newProject(), active: true, draftOwnerId: "creator", publicationId: "test-keep",
      stage: "editor", recipientName: "Mom", voiceMode: "solo", creativePrepared: true,
      messageParagraphs: ["Thank you."], finalVoiceRecording: { durationSec: 16, demo: true },
      memories: [
        { id: "one", kind: "image", source: "upload", url: "/first.jpg", displayDurationSec: 8 },
        { id: "two", kind: "image", source: "upload", url: "/second.jpg", displayDurationSec: 8, zoom: 1.1 },
      ],
    };
    loadEditableKeep.mockResolvedValue(project);
    const Creator = Route.options.component!;
    render(<Creator />);
    fireEvent.click(within(await screen.findByRole("navigation", {name:"Editing tools"})).getByRole("button", {name:"Photos"}));
    const selected = screen.getByRole("button", {name:"Select photo 2 of 2"});
    fireEvent.click(selected);
    const workspace = selected.closest(".keep-studio-workspace")!;
    workspace.scrollTop = 110;
    const location = window.location.href;
    fireEvent.click(screen.getByRole("button", {name:"Review photo & video framing"}));
    const dialog = screen.getByRole("dialog", {name:"Review framing"});
    expect(within(dialog).getByRole("img", {name:"Photo 2 framing preview"})).toHaveAttribute("src","/second.jpg");
    fireEvent.click(within(dialog).getByRole("button", {name:"Zoom in"}));
    fireEvent.click(within(dialog).getByRole("button", {name:"Confirm"}));
    expect(window.location.href).toBe(location);
    expect(screen.queryByRole("heading", {name:"Frame your moments."})).not.toBeInTheDocument();
    expect(screen.getByRole("button", {name:"Select photo 2 of 2"})).toBe(selected);
    expect(selected).toHaveAttribute("aria-pressed", "true");
    expect(workspace.scrollTop).toBe(110);
    fireEvent.click(screen.getByRole("button", {name:"Review photo & video framing"}));
    expect(screen.getByRole("slider", {name:"Zoom"})).toHaveValue("115");
    fireEvent.click(screen.getByRole("button", {name:"Confirm"}));
    fireEvent.click(screen.getByRole("button", {name:"Close Photos"}));
    expect(Number((screen.getByRole("slider", {name:"Seek through your Keep"}) as HTMLInputElement).value)).toBeGreaterThanOrEqual(8);
  });

  it.each(modes)("%s published Keep opens editing tools before final touches and can navigate back", async (_, voiceMode, voiceRecordingLocation) => {
    const together = voiceMode === "together";
    const project: KeepProject = {
      ...newProject(),
      active: true, draftOwnerId: "creator", publicationId: "test-keep", publicationToken: "same-link",
      stage: "finalizing", recipientName: "Mom", voiceMode, voiceRecordingLocation,
      creativePrepared: true, openingMessage: "For everything you do.", closingLine: "We love you.",
      cardEngraving: ["MOM", "FROM US", "2026"],
      messageParagraphs: together ? ["Thank you.", "You mean so much."] : ["Thank you."],
      ...(together ? {
        contributors: [{ id: "a", name: "Alex" }, { id: "b", name: "Hannah" }],
        paragraphSpeakers: ["a", "b"],
        voiceParts: [
          { paragraphIndex: 0, contributorId: "a", textFingerprint: "Thank you.", audioId: "voice-a", durationSec: 5 },
          { paragraphIndex: 1, contributorId: "b", textFingerprint: "You mean so much.", audioId: "voice-b", durationSec: 5 },
        ],
        groupVoiceSignature: "a::Thank you.::voice-a\nb::You mean so much.::voice-b",
      } : {}),
      // Previously saved clips may predate the current video-trimming rules.
      memories: [
        { id: "photo", kind: "image", source: "upload", url: "/mom.jpg", displayDurationSec: 4 },
        { id: "legacy-video", kind: "video", source: "upload", url: "/legacy.mp4", videoDurationSec: 15, displayDurationSec: 6, focusX: 63 },
        { id: "legacy-unknown-duration", kind: "video", source: "upload", url: "/older.mp4", displayDurationSec: 3 },
      ],
      finalVoiceRecording: { audioId: "voice", audioUrl: "/voice.wav", durationSec: 10, demo: false },
      captionStyle: "None", musicMood: "Intentional",
      captionCues: [{ text: "Thank you.", start: 0, end: 10 }],
      captionTranscript: "Thank you.",
    };
    loadEditableKeep.mockResolvedValue(project);
    const Creator = Route.options.component!;
    render(<Creator />);

    const tools = await screen.findByRole("navigation", { name: "Editing tools" });
    expect(tools).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open navigation menu" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Keep app navigation" })).not.toBeInTheDocument();
    const help = screen.getByRole("button", { name: "Help" });
    expect(screen.getByRole("button", { name: "Back" }).nextElementSibling).toContainElement(help);
    fireEvent.click(help);
    expect(screen.getByRole("dialog", { name: "Need a hand?" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Keep app navigation" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Something sounds or looks wrong/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close help" }));
    expect(within(tools).getAllByRole("button").map((button) => button.textContent)).toEqual(["Photos", "Captions", "Music", "Voice", "Style"]);
    expect(within(tools).queryByRole("button", { name: "Words" })).not.toBeInTheDocument();
    fireEvent.click(within(tools).getByRole("button", { name: "Captions" }));
    expect(screen.getByRole("region", { name: "Caption editing" })).toBeInTheDocument();
    fireEvent.click(within(tools).getByRole("button", { name: "Voice" }));
    expect(screen.getByRole("region", { name: "Voice editor" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit words" })).not.toBeInTheDocument();
    expect(window.location.search).toBe("?resume=1&local=test-keep");
    expect(screen.queryByRole("textbox", { name: "Custom opening message" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Final touches" }));
    expect(screen.queryByRole("heading", { name: "Frame your moments." })).not.toBeInTheDocument();
    expect(await screen.findByRole("dialog", { name: "Making sure your Keep is just right." })).toBeInTheDocument();
    expect(await screen.findByRole("textbox", { name: "Custom opening message" }, { timeout: 4000 })).toHaveValue(project.openingMessage);
    expect(screen.getByRole("textbox", { name: "Your closing line" })).toHaveValue(project.closingLine);
    expect(screen.getByRole("button", { name: "Save changes & continue" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.getByRole("navigation", { name: "Editing tools" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open navigation menu" })).not.toBeInTheDocument();
  });

  it.each(modes)("%s opens the current film directly and automatically returns to the editor when it finishes", async (_, voiceMode, voiceRecordingLocation) => {
    const project: KeepProject = {
      ...newProject(),
      active: true, draftOwnerId: "creator", publicationId: "test-keep",
      stage: "editor", recipientName: "Mom", voiceMode, voiceRecordingLocation,
      creativeLevel: "detail", creativePrepared: true,
      messageParagraphs: ["Thank you for everything."],
      memories: [{ id: "photo", kind: "image", source: "upload", url: "/mom.jpg", displayDurationSec: 10 }],
      finalVoiceRecording: { audioId: "voice", audioUrl: "/voice.wav", durationSec: 10, demo: false },
      captionCues: [{ text: "Thank you for everything.", start: 0, end: 10 }],
      captionTranscript: "Thank you for everything.",
      musicMood: "Intentional",
      readMemoryOrder: ["photo"],
    };
    loadEditableKeep.mockResolvedValue(project);
    const Creator = Route.options.component!;
    render(<Creator />);

    fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
    const film = screen.getByRole("region", { name: "Main film preview" });
    expect(film).toHaveTextContent("/mom.jpg");
    expect(film).toHaveTextContent("/voice.wav");
    expect(film).toHaveTextContent("Intentional");
    expect(screen.queryByText("Preview your Keep")).not.toBeInTheDocument();
    expect(screen.queryByText("Arrange read-version photos")).not.toBeInTheDocument();
    expect(screen.queryByText("Listen & Read")).not.toBeInTheDocument();

    const editorLocation = window.location.href;
    fireEvent.click(screen.getByRole("button", { name: "Finish film" }));
    expect(screen.getByRole("navigation", { name: "Editing tools" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Main film preview" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Experience it again" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to editor" })).not.toBeInTheDocument();
    expect(window.location.href).toBe(editorLocation);

    // A second preview opens the same film, and the manual exit still works.
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(screen.getByRole("region", { name: "Main film preview" })).toHaveTextContent("/mom.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Exit preview" }));
    expect(screen.getByRole("button", { name: "Preview" })).toBeInTheDocument();
  });
});
