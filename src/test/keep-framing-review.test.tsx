import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepFramingReview } from "@/components/keep-framing-review";
import { focusAfterDrag, framingReviewScale, framingZoomPercent, momentFocus, updateMomentFraming } from "@/lib/keep-framing";
import { newProject, type MediaItem } from "@/lib/keep-project";
import { spreadMemories } from "@/lib/keep-story-layout";
import { cameraMotion, coverCrop } from "../../supabase/functions/keep-render/composition";

const photo: MediaItem = { id: "photo", kind: "image", source: "upload", url: "/photo.jpg", displayDurationSec: 8, transition: "fade" };
const video: MediaItem = { id: "video", kind: "video", source: "upload", url: "/video.mp4", videoDurationSec: 10, displayDurationSec: 6 };
const frame = { width: 270, height: 480 };
const wide = { width: 1600, height: 900 };

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Full-screen framing math", () => {
  it("uses the actual maximum cinematic zoom rather than a contained image", () => {
    const motion = cameraMotion(photo, 0);
    expect(framingReviewScale(photo)).toBe(Math.max(motion.from, motion.to));
    expect(framingReviewScale(photo)).toBeGreaterThan(1);
  });
  it("tracks the actual finger displacement and clamps at the photo edges", () => {
    const scale = framingReviewScale(photo);
    const extraWidth = wide.width * Math.max(frame.width / wide.width, frame.height / wide.height) * scale - frame.width;
    expect(focusAfterDrag({ focusX: 50, focusY: 50 }, { x: extraWidth / 2, y: 0 }, wide, frame, scale)).toEqual({ focusX: 0, focusY: 50 });
    expect(focusAfterDrag({ focusX: 50, focusY: 50 }, { x: -2000, y: 2000 }, wide, frame, scale)).toEqual({ focusX: 100, focusY: 0 });
    const result = focusAfterDrag({ focusX: 50, focusY: 50 }, { x: -extraWidth / 4, y: 0 }, wide, frame, scale);
    expect(result.focusX).toBeCloseTo(75);
    const crop = coverCrop(wide.width, wide.height, result.focusX, result.focusY)!;
    expect(crop.left).toBeGreaterThan(crop.right);
  });
  it("saves zoom on the selected moment, retains it through later focus edits, and clamps to film renderer bounds", () => {
    const draft = { ...newProject(), memories: [photo, video], selfieBaseMedia: [photo, video] };
    const zoomed = updateMomentFraming(draft, "photo", { focusX: 25, focusY: 75, zoom: 1.31 });
    const dragged = updateMomentFraming(zoomed, "photo", { focusX: 30, focusY: 70 });
    expect(dragged.memories[0]).toMatchObject({ focusX: 30, focusY: 70, zoom: 1.31 });
    expect(dragged.selfieBaseMedia?.[0]).toEqual(dragged.memories[0]);
    expect(dragged.memories[1]).toBe(video);
    expect(spreadMemories(dragged.memories, 60)[0]?.zoom).toBe(1.31);
    expect(framingReviewScale(dragged.memories[0]!)).toBeCloseTo(1.31 * 1.065);
    expect(framingZoomPercent(0.5)).toBe(103);
    expect(framingZoomPercent(2)).toBe(135);
  });
  it("preserves all other scenes, source files, narration and orientation settings", () => {
    const draft = { ...newProject(), memories: [photo, video], selfieBaseMedia: [photo, video] };
    const updated = updateMomentFraming(draft, "photo", { focusX: 78, focusY: 15 });
    expect(updated.memories[0]).toEqual({ ...photo, focusX: 78, focusY: 15 });
    expect(updated.selfieBaseMedia?.[0]).toEqual(updated.memories[0]);
    expect(updated.memories[1]).toBe(video);
    expect(updated.finalVoiceRecording).toBe(draft.finalVoiceRecording);
    const generated = spreadMemories(updated.memories, 60);
    expect(momentFocus(generated[0]!)).toEqual({ focusX: 78, focusY: 15 });
  });
});

describe("Guided photo and video review", () => {
  it("shows one full-bleed moment at a time, saves the focus, and finishes only after the last moment", () => {
    const completed = vi.fn();
    const changes = vi.fn();
    function Review() {
      const [index, setIndex] = useState(0);
      const [moments, setMoments] = useState([photo, video]);
      return <KeepFramingReview moments={moments} index={index} onIndex={setIndex} onComplete={completed}
        onFocus={(id, focus) => { changes(id, focus); setMoments(old => old.map(m => m.id === id ? { ...m, ...focus } : m)); }} />;
    }
    render(<Review />);
    expect(screen.getByText("Photo 1 of 2")).toBeInTheDocument();
    const image = screen.getByRole("img", { name: "Photo 1 framing preview" });
    expect(image.className).toContain("object-cover");
    expect(screen.getByRole("button", { name: "Previous moment" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("group", { name: "Reposition photo 1" }), { key: "ArrowLeft" });
    expect(changes).toHaveBeenLastCalledWith("photo", { focusX: 55, focusY: 50 });
    expect(image.style.objectPosition).toBe("55% 50%");
    const initialTransform = image.style.transform;
    const slider = screen.getByRole("slider", { name: "Zoom" });
    expect(slider).toHaveValue("108");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(slider).toHaveValue("113");
    expect(image.style.transform).not.toBe(initialTransform);
    expect(changes).toHaveBeenLastCalledWith("photo", { focusX: 55, focusY: 50, zoom: 1.13 });
    fireEvent.change(slider, { target: { value: "135" } });
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next moment" }));
    expect(screen.getByText("Video 2 of 2")).toBeInTheDocument();
    expect(screen.getByLabelText("Video 2 framing preview")).toHaveClass("object-cover");
    expect(screen.getByRole("slider", { name: "Zoom" })).toHaveValue("108");
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(changes).toHaveBeenLastCalledWith("video", { focusX: 50, focusY: 50, zoom: 1.03 });
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
    expect(completed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Previous moment" }));
    expect(screen.getByRole("img", { name: "Photo 1 framing preview" }).style.objectPosition).toBe("55% 50%");
    expect(screen.getByRole("slider", { name: "Zoom" })).toHaveValue("135");
    fireEvent.keyDown(screen.getByRole("group", { name: "Reposition photo 1" }), { key: "ArrowRight" });
    expect(screen.getByRole("slider", { name: "Zoom" })).toHaveValue("135");
    fireEvent.click(screen.getByRole("button", { name: "Reset framing" }));
    expect(changes).toHaveBeenLastCalledWith("photo", { focusX: 50, focusY: 50, zoom: 1.08 });
    expect(screen.getByRole("slider", { name: "Zoom" })).toHaveValue("108");
    expect(screen.getByRole("img", { name: "Photo 1 framing preview" }).style.transform).toBe(initialTransform);
    fireEvent.click(screen.getByRole("button", { name: "Next moment" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish review" }));
    expect(completed).toHaveBeenCalledOnce();
  });
  it("uses pointer drag to reposition the real photo rather than only the keyboard", () => {
    const changes = vi.fn();
    render(<KeepFramingReview moments={[photo]} index={0} onIndex={vi.fn()} onFocus={changes} onComplete={vi.fn()} />);
    const image = screen.getByRole("img", { name: "Photo 1 framing preview" });
    Object.defineProperties(image, { naturalWidth: { value: 1600 }, naturalHeight: { value: 900 } });
    fireEvent.load(image);
    const surface = screen.getByRole("group", { name: "Reposition photo 1" });
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, width: 270, height: 480, top: 0, right: 270, bottom: 480, left: 0, toJSON: () => ({}) });
    fireEvent(surface, new MouseEvent("pointerdown", { bubbles: true, clientX: 130, clientY: 200, button: 0 }));
    fireEvent(surface, new MouseEvent("pointermove", { bubbles: true, clientX: 70, clientY: 215 }));
    expect(changes).toHaveBeenCalledOnce();
    const adjusted = changes.mock.calls[0]![1];
    expect(adjusted.focusX).toBeGreaterThan(50);
    expect(adjusted.focusY).toBeLessThan(50);
    fireEvent(surface, new MouseEvent("pointerup", { bubbles: true }));
    fireEvent(surface, new MouseEvent("pointermove", { bubbles: true, clientX: 0, clientY: 0 }));
    expect(changes).toHaveBeenCalledOnce();
  });

  it("keeps the framing surface and controls independent of the dynamic browser viewport", () => {
    const focus = vi.fn();
    render(<KeepFramingReview moments={[video]} index={0} onIndex={vi.fn()} onFocus={focus} onTrim={vi.fn()} onComplete={vi.fn()} />);
    const controls = screen.getByTestId("framing-controls");
    const surface = screen.getByRole("group", {name:"Reposition video 1"});
    expect(controls.className).toContain("max-w-[320px]");
    expect(controls.getAttribute("style") ?? "").not.toMatch(/dvh|vh/);
    expect(surface.className).toContain("max-w-[272px]");
    expect(surface.getAttribute("style") ?? "").not.toMatch(/dvh|vh/);
    const zoom = screen.getByRole("slider", {name:"Zoom"});
    const initialZoom = (zoom as HTMLInputElement).value;
    fireEvent.resize(window);
    fireEvent.scroll(document);
    expect(surface.className).toContain("max-w-[272px]");
    expect(surface.getAttribute("style") ?? "").not.toMatch(/dvh|vh/);
    expect(zoom).toHaveValue(initialZoom);
    expect(focus).not.toHaveBeenCalled();
  });
  it("allows a creator to assign the reviewed moment to any contributor without changing the framing", () => {
    const onAssignContributor=vi.fn();
    const focus=vi.fn();
    render(<KeepFramingReview moments={[photo,video]} index={0} onIndex={vi.fn()} onFocus={focus} onComplete={vi.fn()}
      contributors={[{id:"a",name:"Alex"},{id:"b",name:"Mark"},{id:"c",name:"Diane"}]} onAssignContributor={onAssignContributor} />);
    fireEvent.change(screen.getByRole("combobox",{name:"Photo contributor"}),{target:{value:"b"}});
    expect(onAssignContributor).toHaveBeenCalledWith("photo","b");
    expect(focus).not.toHaveBeenCalled();
  });
  it("can reopen on the saved photo or video index", () => {
    render(<KeepFramingReview moments={[photo, video]} index={1} onIndex={vi.fn()} onFocus={vi.fn()} onComplete={vi.fn()} />);
    expect(screen.getByText("Video 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Finish review" })).toBeInTheDocument();
  });
});

it("requires long videos to be trimmed and preserves the selected range", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  function Harness() {
    const [moments, setMoments] = useState([photo, video]);
    const [index, setIndex] = useState(0);
    return <KeepFramingReview moments={moments} index={index} onIndex={setIndex}
      onFocus={vi.fn()} onComplete={vi.fn()}
      onTrim={(id, trim) => setMoments(old => old.map(moment => moment.id === id ? {...moment,...trim} : moment))}/>;
  }
  render(<Harness/>);
  expect(screen.queryByRole("button", {name:/Trim video/})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name:"Next moment"}));
  const element = screen.getByLabelText("Video 2 framing preview");
  Object.defineProperty(element,"duration",{value:15});
  fireEvent.loadedMetadata(element);
  expect(screen.getByRole("button", {name:"Finish review"})).toBeDisabled();
  expect(screen.getByText("Choose your favorite 3–5 seconds of this video.")).toBeInTheDocument();
  const start=screen.getByRole("slider",{name:"Clip start"});
  const length=screen.getByRole("slider",{name:"Clip length"});
  expect(length).toHaveAttribute("max","5");
  fireEvent.change(start,{target:{value:"5"}});
  fireEvent.change(length,{target:{value:"4"}});
  expect(start).toHaveValue("5");
  expect(length).toHaveValue("4");
  expect(screen.getByRole("button",{name:/Trim video.*4.0s/})).toBeInTheDocument();
  expect(screen.getByRole("img", {name:"Selected portion of video: 5.0s to 9.0s of 15.0s"})).toBeInTheDocument();
  expect(screen.getByRole("button", {name:"Finish review"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button", {name:"Use this clip"}));
  expect(screen.getByRole("button", {name:"Clip selected"})).toBeDisabled();
  expect(screen.getByText("Your 4.0s clip is selected. Original stays unchanged.")).toBeInTheDocument();
  expect(screen.getByRole("button", {name:/Trim video.*Clip selected/})).toBeInTheDocument();
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  // A new selection needs its own confirmation, and preview remains separate.
  fireEvent.change(start,{target:{value:"6"}});
  expect(screen.getByRole("button", {name:"Use this clip"})).toBeEnabled();
  expect(screen.getByRole("button", {name:"Finish review"})).toBeDisabled();
  expect(screen.queryByText("Your 4.0s clip is selected. Original stays unchanged.")).not.toBeInTheDocument();
  fireEvent.change(start,{target:{value:"5"}});
  fireEvent.click(screen.getByRole("button", {name:"Use this clip"}));
  expect(screen.getByRole("button", {name:"Clip selected"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button", {name:"Preview clip"}));
  expect((element as HTMLVideoElement).currentTime).toBe(5);
  expect(screen.getByRole("button", {name:"Pause preview"})).toBeEnabled();
  fireEvent.click(screen.getByRole("button", {name:"Pause preview"}));
  expect(screen.getByRole("button", {name:"Preview clip"})).toBeEnabled();
  expect(screen.getByRole("button", {name:"Finish review"})).toBeEnabled();
  fireEvent.click(screen.getByRole("button", {name:"Previous moment"}));
  fireEvent.click(screen.getByRole("button", {name:"Next moment"}));
  const summary = screen.getByRole("button",{name:/Trim video.*Clip selected.*4.0s/});
  expect(summary).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(summary);
  expect(screen.getByRole("slider", {name:"Clip start"})).toHaveValue("5");
  expect(screen.getByRole("button", {name:"Clip selected"})).toBeDisabled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});


describe("Deleting a moment directly from framing", () => {
  it("confirms removal, preserves other framing, and continues at the next or previous moment", () => {
    const lastPhoto: MediaItem = { ...photo, id: "last", url: "/last.jpg", focusX: 70, zoom: 1.2 };
    const complete = vi.fn();
    function Review() {
      const [moments, setMoments] = useState([photo, video, lastPhoto]);
      const [index, setIndex] = useState(0);
      return <KeepFramingReview moments={moments} index={index} onIndex={setIndex} onFocus={vi.fn()} onTrim={vi.fn()} onComplete={complete}
        onRemove={(id, nextIndex) => { setMoments(old => old.filter(m => m.id !== id)); setIndex(nextIndex); }}/>;
    }
    render(<Review/>);
    fireEvent.click(screen.getByRole("button", { name:"Delete photo" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name:"Cancel" }));
    expect(screen.getByText("Photo 1 of 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name:"Next moment" }));
    expect(screen.getByText("Video 2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", {name:"Next moment"})).toBeDisabled();
    // A video can be deleted even before choosing a trim.
    fireEvent.click(screen.getByRole("button", { name:"Delete video" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name:"Delete video" }));
    expect(screen.getByText("Photo 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("img", {name:"Photo 2 framing preview"})).toHaveAttribute("src","/last.jpg");
    expect(screen.getByRole("slider", {name:"Zoom"})).toHaveValue("120");

    fireEvent.click(screen.getByRole("button", { name:"Delete photo" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name:"Delete photo" }));
    expect(screen.getByText("Photo 1 of 1")).toBeInTheDocument();
    expect(screen.getByRole("img", {name:"Photo 1 framing preview"})).toHaveAttribute("src","/photo.jpg");
    fireEvent.click(screen.getByRole("button", { name:"Delete photo" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name:"Delete photo" }));
    expect(screen.getByText(/No photos or videos left to frame/)).toBeInTheDocument();
    expect(screen.queryByRole("button", {name:"Delete photo"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name:"Continue" }));
    expect(complete).toHaveBeenCalledOnce();
  });
});
