import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { newProject, type KeepProject } from "@/lib/keep-project";
import { Route } from "@/routes/index";

const { loadEditableKeep } = vi.hoisted(() => ({ loadEditableKeep: vi.fn() }));

vi.mock("@/lib/keep-cloud", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/keep-cloud")>(),
  activeKeepSession: vi.fn(async () => ({ user: { id: "creator" } })),
  loadEditableKeep,
}));
vi.mock("@/hooks/use-keep-autosave", () => ({
  useKeepAutosave: () => ({ status: "saved", retry: vi.fn(), flush: vi.fn() }),
}));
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

  it.each(modes)("%s opens the current film directly, replays it, and returns to the editor", async (_, voiceMode, voiceRecordingLocation) => {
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

    fireEvent.click(screen.getByRole("button", { name: "Finish film" }));
    fireEvent.click(screen.getByRole("button", { name: "Experience it again" }));
    expect(screen.getByRole("region", { name: "Main film preview" })).toBeInTheDocument();
    expect(screen.queryByText("Listen & Read")).not.toBeInTheDocument();
    expect(screen.queryByText("Read", { exact: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Exit preview" }));
    expect(screen.getByRole("button", { name: "Preview" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish film" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to editor" }));
    expect(screen.getByRole("button", { name: "Preview" })).toBeInTheDocument();
  });
});
