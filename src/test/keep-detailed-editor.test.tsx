import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepPhotosEditor } from "@/components/keep-photos-editor";
import { KeepTranscriptOrder } from "@/components/keep-transcript-order";
import { resizePhotoTiming, photoTimingBounds } from "@/lib/keep-photo-timing";
import { loadDraft, newProject, saveDraft, type MediaItem } from "@/lib/keep-project";
import { updateMomentFraming } from "@/lib/keep-framing";
import { filmTotal, sceneDuration } from "@/lib/keep-film-timing";

afterEach(() => {
  cleanup();
  localStorage.clear();
});
const photos: MediaItem[] = ["a", "b", "c"].map((id) => ({
  id,
  kind: "image",
  source: "sample",
  url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='600'%3E%3C/svg%3E",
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
  it("keeps photo timing controls without the redundant position slider", () => {
    const onTiming = vi.fn();
    render(
      <KeepPhotosEditor
        advanced
        timing={8}
        timingBounds={{ min: 0.6, max: 22.8 }}
        onTiming={onTiming}
        moments={photos}
        selectedIndex={0}
        onClose={vi.fn()}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onReplace={vi.fn()}
        onMove={vi.fn()}
        onTransition={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    const more = screen.getByText("More photo tools");
    expect(more.closest("details")?.open).toBe(false);
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("button", { name: "Lengthen photo time" }));
    expect(onTiming).toHaveBeenCalledWith(8.5);
    expect(screen.queryByRole("slider", { name: "Photo position" })).not.toBeInTheDocument();
  });
  it("puts transitions directly below thumbnails and keeps just six photo tools", () => {
    const callbacks = { add: vi.fn(), replace: vi.fn(), framing: vi.fn(), contributor: vi.fn(), remove: vi.fn(), transition: vi.fn() };
    render(<KeepPhotosEditor moments={photos} selectedIndex={0} onClose={vi.fn()} onSelect={vi.fn()}
      onAdd={callbacks.add} onReplace={callbacks.replace} onMove={vi.fn()} onReviewFraming={callbacks.framing}
      onContributorMoments={callbacks.contributor}
      contributors={[{id:"a",name:"Alex"},{id:"b",name:"Hannah"}]} onAssignContributor={vi.fn()} unusedCount={1}
      onTransition={callbacks.transition} onRemove={callbacks.remove} />);
    const toolGroup = screen.getByRole("group", {name:"Photo tools"});
    const tools = within(toolGroup);
    const transitionGroup = screen.getByRole("group", {name:"Transition"});
    expect(screen.getByRole("group", {name:"Choose a photo to edit"}).nextElementSibling).toBe(transitionGroup);
    expect(transitionGroup.nextElementSibling).toContainElement(toolGroup);
    fireEvent.click(within(transitionGroup).getByRole("button", {name:"Fade"}));
    expect(callbacks.transition).toHaveBeenCalledWith("fade");
    expect(tools.getAllByRole("button").map(b => b.getAttribute("aria-label") || b.textContent?.trim())).toEqual([
      "Add moments", "Replace", "Review photo & video framing",
      "Assign photos & videos", "Contributor photos & videos", "Remove moment"
    ]);
    expect(screen.queryByRole("button", {name:"Preview transition"})).not.toBeInTheDocument();
    expect(screen.queryByRole("button", {name:"Align photos to voices"})).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", {name:"Photo contributor"})).not.toBeInTheDocument();
    expect(screen.getByText(/Find them in Assign photos & videos\.$/)).toBeInTheDocument();
    for (const [label, callback] of [
      ["Add moments", callbacks.add], ["Replace", callbacks.replace],
      ["Contributor photos & videos", callbacks.contributor], ["Remove moment", callbacks.remove],
    ] as const) {
      fireEvent.click(tools.getByRole("button", {name:label}));
      expect(callback).toHaveBeenCalledOnce();
    }
  });
  it("confirms only the selected moment's framing and returns to the same editor selection", () => {
    const onConfirm = vi.fn();
    const onOpen = vi.fn();
    const initial = { ...newProject(), memories: [
      { ...photos[0]!, focusX: 30 },
      { ...photos[1]!, focusX: 60, focusY: 45, zoom: 1.1, transition:"fade" as const },
      photos[2]!,
    ] };
    function Editor() {
      const [project, setProject] = useState(initial);
      const [index, setIndex] = useState(0);
      return <>
        <KeepPhotosEditor moments={project.memories} selectedIndex={index} onClose={vi.fn()} onSelect={setIndex}
          onAdd={vi.fn()} onReplace={vi.fn()} onMove={vi.fn()} onOpenFraming={onOpen}
          onReviewFraming={(id, focus) => { onConfirm(id, focus); setProject(p => updateMomentFraming(p, id, focus)); }}
          onTransition={vi.fn()} onRemove={vi.fn()} />
        <output data-testid="moments">{JSON.stringify(project.memories)}</output>
      </>;
    }
    render(<Editor />);
    fireEvent.click(screen.getByRole("button", {name:"Select photo 2 of 3"}));
    const open = () => fireEvent.click(screen.getByRole("button", {name:"Review photo & video framing"}));
    open();
    expect(onOpen).toHaveBeenCalledOnce();
    const dialog = screen.getByRole("dialog", {name:"Review framing"});
    expect(within(dialog).getByRole("img", {name:"Photo 2 framing preview"})).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", {name:"Next moment"})).not.toBeInTheDocument();
    fireEvent.keyDown(within(dialog).getByRole("group", {name:"Reposition photo 2"}), {key:"ArrowLeft"});
    fireEvent.click(within(dialog).getByRole("button", {name:"Zoom in"}));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", {name:"Confirm"}));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith("b", {focusX:65, focusY:45, zoom:1.15});
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", {name:"Select photo 2 of 3"})).toHaveAttribute("aria-pressed","true");
    expect(JSON.parse(screen.getByTestId("moments").textContent!)).toEqual([
      initial.memories[0], { ...initial.memories[1], focusX:65, zoom:1.15 }, initial.memories[2],
    ]);
    open();
    expect(screen.getByRole("slider", {name:"Zoom"})).toHaveValue("115");
    fireEvent.click(screen.getByRole("button", {name:"Reset framing"}));
    fireEvent.click(screen.getByRole("button", {name:"Cancel"}));
    expect(onConfirm).toHaveBeenCalledOnce();
    open();
    expect(screen.getByRole("slider", {name:"Zoom"})).toHaveValue("115");
    fireEvent.click(screen.getByRole("button", {name:"Confirm"}));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
  it("reviews a selected video without changing its trimmed range or duration", () => {
    const video = { ...photos[1]!, kind: "video" as const, videoStartSec: 2, videoEndSec: 6, videoDurationSec: 15, displayDurationSec: 4 };
    const onConfirm = vi.fn();
    render(<KeepPhotosEditor moments={[photos[0]!, video]} selectedIndex={1}
      onClose={vi.fn()} onSelect={vi.fn()} onAdd={vi.fn()} onReplace={vi.fn()} onMove={vi.fn()}
      onReviewFraming={onConfirm} onTransition={vi.fn()} onRemove={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", {name:"Review photo & video framing"}));
    expect(screen.getByLabelText("Video 2 framing preview")).toBeInTheDocument();
    expect(screen.queryByRole("button", {name:/Trim video/})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name:"Reset framing"}));
    fireEvent.click(screen.getByRole("button", {name:"Confirm"}));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith("b", {focusX:50,focusY:50,zoom:1.08});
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
