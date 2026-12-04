import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepPhotoTransitionPreview } from "@/components/keep-photo-transition-preview";
import type { MediaItem } from "@/lib/keep-project";

const next: MediaItem = {
  id: "next",
  url: "/next.jpg",
  kind: "image",
  source: "upload",
  focusX: 30,
  focusY: 75,
  zoom: 1.2,
};

describe("photo transition demonstration", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("uses the next photo's framing and waits for its decoded frame", async () => {
    const finish = vi.fn();
    const decode = vi.fn();
    let decoded!: () => void;
    decode.mockReturnValue(
      new Promise<void>((resolve) => {
        decoded = resolve;
      }),
    );
    render(
      <KeepPhotoTransitionPreview
        next={next}
        index={1}
        transition="dissolve"
        imageClassName="editor-image-warm"
        onFinish={finish}
      />,
    );
    const preview = screen.getByTestId("photo-transition-preview");
    const img = preview.querySelector("img")!;
    Object.defineProperty(img, "decode", { value: decode });
    expect(img).toHaveClass("editor-image-warm");
    expect(img).toHaveStyle({ objectPosition: "30% 75%", transformOrigin: "30% 75%" });
    expect(preview).toHaveStyle({ opacity: "0" });
    fireEvent.load(img);
    act(() => vi.advanceTimersByTime(1200));
    expect(preview).toHaveStyle({ opacity: "0" });
    await act(async () => decoded());
    act(() => vi.advanceTimersByTime(250));
    expect(preview).toHaveStyle({ opacity: "1" });
    act(() => vi.advanceTimersByTime(1480));
    expect(finish).toHaveBeenCalledExactlyOnceWith();
  });

  it("previews a trimmed video silently at its selected start, rather than playing the film", () => {
    const finish = vi.fn();
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    render(
      <KeepPhotoTransitionPreview
        next={{ ...next, kind: "video", url: "/clip.mp4", videoStartSec: 3, videoEndSec: 7 }}
        index={1}
        transition="cut"
        imageClassName="editor-image-natural"
        onFinish={finish}
      />,
    );
    const preview = screen.getByTestId("photo-transition-preview");
    const video = preview.querySelector("video")!;
    Object.defineProperties(video, { duration: { value: 10 }, readyState: { value: 2 } });
    expect(video.muted).toBe(true);
    fireEvent.loadedData(video);
    expect(video.currentTime).toBe(3);
    expect(preview).toHaveStyle({ opacity: "0" });
    fireEvent.seeked(video);
    act(() => vi.advanceTimersByTime(250));
    expect(preview).toHaveStyle({ opacity: "1", transition: "none" });
    expect(play).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(650));
    expect(finish).toHaveBeenCalledExactlyOnceWith();
  });

  it("cancels previews cleanly if media is missing or a new preview replaces an old one", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(
      <KeepPhotoTransitionPreview
        key="first"
        next={next}
        index={1}
        transition="fade"
        imageClassName=""
        onFinish={first}
      />,
    );
    fireEvent.load(screen.getByTestId("photo-transition-preview").querySelector("img")!);
    rerender(
      <KeepPhotoTransitionPreview
        key="second"
        next={next}
        index={1}
        transition="cut"
        imageClassName=""
        onFinish={second}
      />,
    );
    act(() => vi.advanceTimersByTime(6000));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledExactlyOnceWith(true);
  });
});
