import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepFinishingChoices } from "@/components/keep-finishing-choices";
import { defaultAudioMix, newProject, type KeepProject, type MediaItem } from "@/lib/keep-project";
import { nextAfterVoice, resumeKeepRecordingFlow } from "@/lib/keep-recording-flow";
import { prepareKeepStory } from "@/lib/keep-story-layout";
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
    tracks={tracks} looks={VISUAL_STYLE_CHOICES} previewMedia={photo}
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
