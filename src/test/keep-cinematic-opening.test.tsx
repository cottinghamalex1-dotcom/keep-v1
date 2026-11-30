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
  openingMessage: message, audioDuration: 150, style: "Warm",
};
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("cinematic photo opening", () => {
  it("keeps the name, removes the eyebrow, and reveals words before the name and dedication fade together", () => {
    const begin = cinematicOpeningFrame(0, lead, message);
    expect(begin.invitationOpacity).toBe(1);
    expect(begin.nameOpacity).toBe(1);
    expect(begin.eyebrowOpacity).toBe(1);
    expect(begin.wordOpacity.every(n => n === 0)).toBe(true);
    const reveal = cinematicOpeningFrame(1.7, lead, message);
    expect(reveal.invitationOpacity).toBe(0);
    expect(reveal.eyebrowOpacity).toBe(0);
    expect(reveal.nameLift).toBe(1);
    expect(reveal.nameOpacity).toBe(1);
    expect(reveal.wordOpacity[0]).toBe(1);
    expect(reveal.wordOpacity.at(-1)).toBe(0);
    const hold = cinematicOpeningFrame(lead - 2.6, lead, message);
    expect(hold.wordOpacity.every(n => n === 1)).toBe(true);
    expect(hold.quoteOpacity).toBe(1);
    expect(hold.nameOpacity).toBe(1);
    const textFade = cinematicOpeningFrame(lead - 1.95, lead, message);
    expect(textFade.quoteOpacity).toBeCloseTo(.5);
    expect(textFade.nameOpacity).toBe(textFade.quoteOpacity);
    expect(textFade.veil).toBe(1);
    expect(textFade.coverOpacity).toBe(1);
  });

  it("lifts the veil and introduces the selected color grade only after text exits, completing before spoken captions", () => {
    const textGone = cinematicOpeningFrame(lead - 1.4, lead, message);
    expect(textGone.nameOpacity).toBe(0);
    expect(textGone.quoteOpacity).toBe(0);
    expect(textGone.veil).toBe(1);
    const graded = cinematicOpeningFrame(lead - .95, lead, message);
    expect(graded.grade).toBeGreaterThan(0);
    expect(graded.grade).toBeLessThan(1);
    expect(graded.veil).toBeCloseTo(1 - graded.grade);
    expect(graded.coverOpacity).toBe(1);
    const dissolve = cinematicOpeningFrame(lead - .36, lead, message);
    expect(dissolve.coverOpacity).toBeCloseTo(.5);
    const voice = cinematicOpeningFrame(lead, lead, message);
    expect(voice.quoteOpacity).toBe(0);
    expect(voice.nameOpacity).toBe(0);
    expect(voice.veil).toBe(0);
    expect(voice.grade).toBe(1);
    expect(voice.coverOpacity).toBe(0);
    expect(voice.finished).toBe(true);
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
    expect(container.querySelector(".keep-first-play__name")).toHaveStyle({ opacity: "1" });
    expect(container.querySelector(".keep-first-play__eyebrow")).toHaveStyle({ opacity: "0" });
    expect((container.querySelector(".keep-first-play__name") as HTMLElement).style.transform).toContain("translateY(-17.5dvh)");
    expect(container.querySelector(".keep-first-play__cover")).toBe(photo);
    video.currentTime = lead - .95;
    fireEvent.timeUpdate(video);
    expect(container.querySelector(".keep-first-play__name")).toHaveStyle({ opacity: "0" });
    expect(container.querySelector(".keep-first-play__graded-cover")).toHaveClass("editor-image-warm");
    expect(Number((container.querySelector(".keep-first-play__scrim") as HTMLElement).style.opacity)).toBeLessThan(1);
    video.currentTime = lead;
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
