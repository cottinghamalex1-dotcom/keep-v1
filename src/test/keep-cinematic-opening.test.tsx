import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import { cinematicOpeningFrame, renderedOpeningLead } from "@/lib/keep-cinematic-opening";
import { keepOpeningLeadSeconds } from "@/lib/keep-opening-timing";

const message = "Every ordinary day with you is a gift. I love you.";
const lead = keepOpeningLeadSeconds(message, true);
const props = {
  name: "Hannah", from: "Alex", year: "2026", persistVisit: false,
  coverPhotoUrl: "/chosen-cover.jpg", renderedVideoUrl: "/finished-keep.mp4",
  openingMessage: message, audioDuration: 150,
};
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("cinematic photo opening", () => {
  it("reveals words progressively in place, holds them, then removes text and veil", () => {
    const begin = cinematicOpeningFrame(0, lead, message);
    expect(begin.titleOpacity).toBe(1);
    expect(begin.wordOpacity.every(n => n === 0)).toBe(true);
    const reveal = cinematicOpeningFrame(1.7, lead, message);
    expect(reveal.titleOpacity).toBe(0);
    expect(reveal.eyebrowLift).toBe(1);
    expect(reveal.wordOpacity[0]).toBe(1);
    expect(reveal.wordOpacity.at(-1)).toBe(0);
    const hold = cinematicOpeningFrame(lead - 1.6, lead, message);
    expect(hold.wordOpacity.every(n => n === 1)).toBe(true);
    expect(hold.quoteOpacity).toBe(1);
    const voice = cinematicOpeningFrame(lead, lead, message);
    expect(voice.quoteOpacity).toBe(0);
    expect(voice.eyebrowOpacity).toBe(0);
    expect(voice.veil).toBe(0);
    expect(voice.coverOpacity).toBeGreaterThan(0);
    expect(cinematicOpeningFrame(lead + .5, lead, message).finished).toBe(true);
  });

  it("adapts to a legacy shorter export without changing narration timing", () => {
    expect(renderedOpeningLead(message, 150, 157.3)).toBeCloseTo(2.8);
    expect(renderedOpeningLead(message, 150, Number.NaN)).toBe(lead);
    expect(cinematicOpeningFrame(2.8, 2.8, message).quoteOpacity).toBe(0);
    expect(cinematicOpeningFrame(5, lead, "").words).toEqual([]);
  });

  it("keeps exactly the same photo and video mounted while the music plays and hands off once the film reaches narration", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const callback = vi.fn();
    const { container } = render(<KeepRecipientExperience {...props} onFirstExperience={callback} />);
    const photo = container.querySelector(".keep-first-play__cover");
    const video = container.querySelector("video")!;
    const native = vi.fn();
    Object.defineProperty(video, "webkitEnterFullscreen", { value: native });
    expect(video.playsInline).toBe(true);
    expect(photo).toHaveAttribute("src", props.coverPhotoUrl);
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    expect(play).toHaveBeenCalledOnce();
    expect(native).not.toHaveBeenCalled();
    expect(video.muted).toBe(false);
    expect(video.controls).toBe(false);
    expect(container.querySelector(".keep-first-play__cover")).toBe(photo);
    expect(container.querySelector("video")).toBe(video);
    fireEvent.playing(video);
    expect(callback).toHaveBeenCalledOnce();
    video.currentTime = 1.7;
    fireEvent.timeUpdate(video);
    expect(screen.getByRole("blockquote")).toHaveAttribute("aria-label", message);
    expect(container.querySelector(".keep-first-play__name")).toHaveStyle({ opacity: "0" });
    expect(container.querySelector(".keep-first-play__cover")).toBe(photo);
    video.currentTime = lead;
    fireEvent.timeUpdate(video);
    expect(container.querySelector(".keep-first-play__scrim")).toHaveStyle({ opacity: "0" });
    video.currentTime = lead + .5;
    fireEvent.timeUpdate(video);
    expect(container.querySelector(".keep-first-play__cover")).toBeNull();
    expect(container.querySelector("video")).toBe(video);
    expect(video.controls).toBe(true);
  });

  it("restores its cover invitation if audible playback is blocked", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new Error("NotAllowedError"));
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} />);
    const photo = container.querySelector(".keep-first-play__cover");
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Experience your Keep" })).toBeEnabled());
    expect(container.querySelector(".keep-first-play__cover")).toBe(photo);
  });
});
