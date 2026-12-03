import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepFinishingChoices } from "@/components/keep-finishing-choices";
import { defaultAudioMix, newProject, type KeepProject, type MediaItem } from "@/lib/keep-project";
import { nextAfterVoice, resumeKeepRecordingFlow } from "@/lib/keep-recording-flow";
import { prepareKeepStory, personalStoryMoments, missingReviewedMoments } from "@/lib/keep-story-layout";
import { VISUAL_STYLE_CHOICES } from "../../supabase/functions/keep-render/composition";
import { readFileSync } from "node:fs";

afterEach(cleanup);
const photo: MediaItem = { id: "photo", kind: "image", source: "upload", url: "/photo.jpg", focusX: 64 };
const tracks = [{ name: "Warm + Nostalgic", note: "Warm", group: "For You" }, { name: "Piano", note: "Just your words", group: "For You" }];
const recording = { audioId: "voice", audioUrl: "/voice.webm", durationSec: 60, demo: false };
const modes = ["solo", "together", "remote"] as const;

function Finishes({ initial, onBuild }: { initial: KeepProject; onBuild: (project: KeepProject) => void }) {
  const [project, setProject] = useState(initial);
  const patch = (change: Partial<KeepProject>) => setProject(previous => ({ ...previous, ...change }));
  return <KeepFinishingChoices
    captionStyle={project.captionStyle} musicMood={project.musicMood}
    visualStyle={project.visualStyle} voiceTone={project.audioMix?.voiceTone ?? "natural"}
    tracks={tracks} looks={VISUAL_STYLE_CHOICES} previewMoments={personalStoryMoments(project)}
    musicSampling="" voiceSampling={null} hasVoice={true} disabled={project.restoreIncomplete}
    onCaption={captionStyle => patch({ captionStyle })} onMusic={musicMood => patch({ musicMood })}
    onStyle={visualStyle => patch({ visualStyle })} onVoice={voiceTone => patch({ audioMix: { ...defaultAudioMix, ...project.audioMix, voiceTone } })}
    onSample={() => {}} onVoiceSample={() => {}}
    onCreate={() => onBuild({ ...project, ...prepareKeepStory(project, [photo], "memories") })}
  />;
}

describe("restored finishing touches", () => {
  it.each(modes)("uses the same finishing page for %s and honors all selections when building", mode => {
    const initial: KeepProject = {
      ...newProject(), active: true, stage: "storyStyle", creativeLevel: "beautiful",
      voiceMode: mode === "solo" ? "solo" : "together",
      voiceRecordingLocation: mode === "remote" ? "remote" : "in_person",
      recordingVisualMode: "photos", finalVoiceRecording: recording, memories: [photo],
      messageParagraphs: ["Thank you for everything."],
    };
    expect(nextAfterVoice(initial)).toBe("storyStyle");
    expect(resumeKeepRecordingFlow(initial)).toBe("storyStyle");
    const build = vi.fn();
    render(<Finishes initial={initial} onBuild={build} />);
    expect(screen.getByRole("heading", { name: "The finishing touches." })).toBeInTheDocument();
    expect(screen.queryByText("Fine-tune the details")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Caption style: Clean/ }));
    fireEvent.click(within(screen.getByRole("region", { name: "Music" })).getByRole("button", { name: /Piano Just your words/ }));
    fireEvent.click(within(screen.getByRole("region", { name: "Film style" })).getByRole("button", { name: /^Warm / }));
    fireEvent.click(within(screen.getByRole("region", { name: "Your voice" })).getByRole("button", { name: /^Warm / }));
    fireEvent.click(screen.getByRole("button", { name: "Build My Keep" }));
    expect(build).toHaveBeenCalledWith(expect.objectContaining({
      captionStyle: "Clean", musicMood: "Piano", visualStyle: "Warm",
      audioMix: expect.objectContaining({ voiceTone: "warm" }),
      memories: [expect.objectContaining({ id: photo.id, focusX: 64 })],
      finalVoiceRecording: recording, messageParagraphs: initial.messageParagraphs,
      creativePrepared: true,
    }));
  });
  it("retains an already assembled timeline and blocks building during incomplete restores", () => {
    const initial = { ...newProject(), creativePrepared: true, memories: [{...photo, displayDurationSec: 24}], restoreIncomplete: true };
    expect(prepareKeepStory(initial, [photo], "memories")).toEqual({});
    const build = vi.fn();
    render(<Finishes initial={initial} onBuild={build} />);
    expect(screen.getByRole("button", { name: "Build My Keep" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Build My Keep" }));
    expect(build).not.toHaveBeenCalled();
  });
  it("mounts finishing choices unconditionally at the shared route and retains the regular editing tools without a selfie tab", () => {
    const route = readFileSync("src/routes/index.tsx", "utf8");
    expect(route).toContain('screen === "storyStyle" && <>{top()}<KeepFinishingChoices');
    expect(route).not.toMatch(/KeepCreativeChoices|KeepCreativeLevelSelector|KeepCreativeReady|currentCreativeLevel|curatedCreativeSettings/);
    const tools = route.slice(route.indexOf('<nav className="keep-studio-tools keep-studio-tools--full"'));
    for (const label of ["Photos", "Captions", "Music", "Voice", "Style"]) expect(tools).toContain('label: "' + label + '"');
    expect(tools).not.toContain('label: "Selfie"');
    expect(tools).not.toContain('label: "Words"');
    expect(route).not.toMatch(/KeepSelfieEditor|recordSelfieFromEditor|setEditorPanel\("Selfie"\)/);
    expect(newProject().creativeLevel).toBeUndefined();
  });
});

describe("reviewed media safety", () => {
  const ten = Array.from({ length: 10 }, (_, index): MediaItem => ({ ...photo, id: "photo-" + index, url: "/photo-" + index + ".jpg", focusX: index + 20 }));
  const words: MediaItem = { id: "words-0", kind: "image", source: "text", url: "data:image/svg+xml,words" };
  it("includes all ten reviewed photos in order even with a stale text-only base and words preference", () => {
    const draft = { ...newProject(), memories: ten, selfieBaseMedia: [words], reviewedMomentIds: ten.map(item => item.id), finalVoiceRecording: recording };
    expect(personalStoryMoments(draft)).toEqual(ten);
    const film = prepareKeepStory(draft, personalStoryMoments(draft), "words");
    expect(film.memories?.map(item => item.id)).toEqual(ten.map(item => item.id));
    expect(film.memories?.map(item => item.focusX)).toEqual(ten.map(item => item.focusX));
    expect(film.creationStyle).toBe("memories");
  });
  it("rebuilds a previously prepared text-only timeline from surviving source photos", () => {
    const draft = { ...newProject(), creativePrepared: true, memories: [words], selfieBaseMedia: ten };
    expect(prepareKeepStory(draft, personalStoryMoments(draft), "memories").memories?.map(item => item.id)).toEqual(ten.map(item => item.id));
  });
  it("blocks building when reviewed photos are missing or have no usable URL", () => {
    const draft = { ...newProject(), memories: [{ ...ten[0]!, url: "" }], reviewedMomentIds: ten.map(item => item.id) };
    expect(missingReviewedMoments(draft)).toHaveLength(10);
    expect(() => prepareKeepStory(draft, personalStoryMoments(draft), "memories")).toThrow(/reviewed photos/);
  });
  it("still allows a deliberately photo-free Keep", () => {
    const draft = { ...newProject(), messageParagraphs: ["Thank you."] };
    expect(prepareKeepStory(draft, [], "words").memories?.every(item => item.source === "text")).toBe(true);
  });
  it("prefers a real photo over video and retries the next real photo on a failed preview URL", () => {
    const video: MediaItem = { ...photo, id: "video", kind: "video", url: "/clip.mp4" };
    const first = {...photo, id: "first", url: "/unavailable.jpg"};
    const second = {...photo, id: "second", url: "/family.jpg"};
    render(<Finishes initial={{...newProject(), memories: [video, first], selfieBaseMedia: [second]}} onBuild={vi.fn()} />);
    const region = screen.getByRole("region", {name:"Film style"});
    // The editable source order is preferred; after an error a different saved photo takes its place.
    expect(region.querySelector("img")?.getAttribute("src")).toBe("/family.jpg");
    fireEvent.error(region.querySelector("img")!);
    expect(region.querySelector("img")?.getAttribute("src")).toBe("/unavailable.jpg");
    fireEvent.error(region.querySelector("img")!);
    expect(region.querySelector("video")?.getAttribute("src")).toBe("/clip.mp4");
    fireEvent.error(region.querySelector("video")!);
    expect(region.querySelector("img")).toBeNull();
    expect(within(region).getByText(/original uploads have not been replaced/)).toBeInTheDocument();
    expect(within(region).queryByText(/Showing an example photo/)).toBeNull();
  });
  it("never silently shows a stock photo while a saved personal photo is unavailable", () => {
    render(<Finishes initial={{...newProject(), memories:[{...photo, url:""}]}} onBuild={vi.fn()} />);
    const region = screen.getByRole("region", {name:"Film style"});
    expect(region.querySelector("img")).toBeNull();
    expect(within(region).getByText(/original uploads have not been replaced/)).toBeInTheDocument();
  });
  it("shows an explicitly labeled example image for every style when no photo is available", () => {
    render(<Finishes initial={newProject()} onBuild={vi.fn()} />);
    const styles = within(screen.getByRole("region", { name: "Film style" }));
    expect(styles.getByText(/Showing an example photo/)).toBeInTheDocument();
    const images = screen.getByRole("region", { name: "Film style" }).querySelectorAll("img");
    expect(images).toHaveLength(4);
    expect(Array.from(images).every(image => !!image.getAttribute("src"))).toBe(true);
    expect(images[2]?.className).toContain("editor-image-black-white");
  });
});
