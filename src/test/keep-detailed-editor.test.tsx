import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepPhotosEditor } from "@/components/keep-photos-editor";
import { KeepTranscriptOrder } from "@/components/keep-transcript-order";
import { resizePhotoTiming, photoTimingBounds } from "@/lib/keep-photo-timing";
import { loadDraft, newProject, saveDraft, type MediaItem } from "@/lib/keep-project";
import { filmTotal, sceneDuration } from "@/lib/keep-film-timing";

afterEach(() => {
  cleanup();
  localStorage.clear();
});
const photos: MediaItem[] = ["a", "b", "c"].map((id) => ({
  id,
  kind: "image",
  source: "sample",
  url: "",
  displayDurationSec: 8,
}));
describe("detailed editing and older drafts", () => {
  it("keeps the soundtrack and framing of older creative-level drafts on restore", () => {
    const p = {
      ...newProject(),
      active: true,
      creativeLevel: "detail" as const,
      creativePrepared: true,
      musicMood: "Piano",
      memories: [{ ...photos[0]!, focusX: 26 }],
    };
    expect(saveDraft(p)).toBe(true);
    expect(loadDraft()).toMatchObject({
      creativeLevel: "detail",
      creativePrepared: true,
      musicMood: "Piano",
      memories: [{ focusX: 26 }],
    });
  });
  it("preserves the narration clock, order and video length when adjusting a photo", () => {
    const moments: MediaItem[] = [photos[0]!, { ...photos[1]!, kind: "video" }, photos[2]!];
    const adjusted = resizePhotoTiming(moments, 0, 10, 24);
    expect(filmTotal(adjusted)).toBeCloseTo(24);
    expect(sceneDuration(adjusted, 0, 24)).toBeCloseTo(10);
    expect(sceneDuration(adjusted, 1, 24)).toBeCloseTo(8);
    expect(adjusted.map((m) => m.id)).toEqual(["a", "b", "c"]);
    const selfie = [...moments, { ...photos[0]!, isSelfie: true }];
    expect(photoTimingBounds(selfie, 0, 24)).toBeUndefined();
    expect(resizePhotoTiming(selfie, 0, 10, 24)).toBe(selfie);
    expect(resizePhotoTiming(moments, 0, 100, 24)[0]!.displayDurationSec).toBeCloseTo(15.4);
  });
  it("supports photo positioning and time adjustment in the detailed editor", () => {
    const onTiming = vi.fn(),
      onPosition = vi.fn();
    render(
      <KeepPhotosEditor
        advanced
        timing={8}
        timingBounds={{ min: 0.6, max: 22.8 }}
        onTiming={onTiming}
        onPosition={onPosition}
        moments={photos}
        selectedIndex={0}
        onClose={vi.fn()}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onReplace={vi.fn()}
        onMove={vi.fn()}
        onTransition={vi.fn()}
        onPreviewTransition={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lengthen photo time" }));
    expect(onTiming).toHaveBeenCalledWith(8.5);
    fireEvent.change(screen.getByRole("slider", { name: "Photo position" }), {
      target: { value: "30" },
    });
    expect(onPosition).toHaveBeenCalledWith(30);
  });
  it("supports solo paragraph ordering before recording while protecting recorded narration", async () => {
    const project = { ...newProject(), messageParagraphs: ["First paragraph", "Second paragraph"] };
    const onApply = vi.fn();
    const { rerender } = render(
      <KeepTranscriptOrder allowSolo project={project} onApply={onApply} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Change paragraph order" }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Move paragraph 2 up" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply paragraph order" }));
    await waitFor(() =>
      expect(onApply).toHaveBeenCalledWith({
        messageParagraphs: ["Second paragraph", "First paragraph"],
        paragraphSpeakers: ["", ""],
      }),
    );
    rerender(
      <KeepTranscriptOrder
        allowSolo
        project={{ ...project, finalVoiceRecording: { durationSec: 20, demo: true } }}
        onApply={onApply}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Change paragraph order" }),
    ).not.toBeInTheDocument();
  });
});
