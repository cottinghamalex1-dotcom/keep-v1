import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import { cinematicOpeningFrame, renderedOpeningLead, openingCoverCamera } from "@/lib/keep-cinematic-opening";
import { keepOpeningLeadSeconds, KEEP_OPENING_PHOTO_FADE_SECONDS } from "@/lib/keep-opening-timing";
import { cameraMotion, sceneDuration } from "../../supabase/functions/keep-render/composition";

const message = "Every ordinary day with you is a gift. I love you.";
const lead = keepOpeningLeadSeconds(message, true);
const props = {
  name: "Hannah", from: "Alex", year: "2026", persistVisit: false,
  coverPhotoUrl: "/chosen-cover.jpg", renderedVideoUrl: "/finished-keep.mp4",
  openingMessage: message, audioDuration: 150, style: "Warm",
  media: [
    { kind: "image" as const, url: "/chosen-cover.jpg", focusX: 25, focusY: 68, zoom: 1.27, motion: "right" as const, displayDurationSec: 20 },
    { kind: "image" as const, url: "/next-photo.jpg", focusX: 75, focusY: 30, zoom: 1.12, displayDurationSec: 10 },
  ],
};
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("cinematic photo opening", () => {
  it.each([2.8, lead])("fades the invitation in place before lifting the name and revealing the message (lead %s)", (duration) => {
    const fadeEnd = duration < 5 ? .22 : .55;
    const liftEnd = duration < 5 ? .46 : 1.3;
    const wordStart = duration < 5 ? .48 : 1.3;
    const begin = cinematicOpeningFrame(0, duration, message);
    expect(begin.detailsOpacity).toBe(1);
    const fading = cinematicOpeningFrame(fadeEnd / 2, duration, message);
    expect(fading.detailsOpacity).toBeCloseTo(.5);
    expect(fading.invitationOpacity).toBe(fading.detailsOpacity);
    expect(fading.eyebrowOpacity).toBe(fading.detailsOpacity);
    expect(fading.nameLift).toBe(0);
    expect(fading.nameOpacity).toBe(1);
    const lifting = cinematicOpeningFrame((fadeEnd + liftEnd) / 2, duration, message);
    expect(lifting.detailsOpacity).toBe(0);
    expect(lifting.nameLift).toBeCloseTo(.5);
    expect(lifting.wordOpacity.every(n => n === 0)).toBe(true);
    const settled = cinematicOpeningFrame(wordStart + .05, duration, message);
    expect(settled.nameLift).toBe(1);
    expect(settled.wordOpacity[0]).toBeGreaterThan(0);
  });

  it("retains the landing cover's exact name, identity and footer nodes at the instant playback starts", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} visitId="cover-layout"
      coverDetails={{ recipient: "Mom", title: "Happy Birthday", from: "Alex", date: "DEC 1 2026" }} />);
    const video = container.querySelector("video")!;
    const heading = screen.getByRole("heading", { name: "Mom" });
    const details = container.querySelector(".keep-first-play__details");
    const otherWays = screen.getByRole("button", { name: "Other ways to experience" });
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    expect(screen.getByRole("heading", { name: "Mom" })).toBe(heading);
    expect(heading.style.transform).toBe("translateY(0dvh) scale(1)");
    expect(container.querySelector(".keep-first-play__details")).toBe(details);
    expect(details).toHaveStyle({ opacity: "1" });
    expect(details).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".keep-first-play__other-ways")).toBe(otherWays);
    expect(otherWays).toBeDisabled();
    video.currentTime = .275;
    fireEvent.timeUpdate(video);
    expect(heading.style.transform).toBe("translateY(0dvh) scale(1)");
    expect(details).toHaveStyle({ opacity: ".5" });
    video.currentTime = .9;
    fireEvent.timeUpdate(video);
    expect(details).toHaveStyle({ opacity: "0" });
    expect(heading.style.transform).not.toBe("translateY(0dvh) scale(1)");
    expect(container.querySelector("blockquote")).toHaveAttribute("data-reveal-started", "false");
  });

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

  it("lifts only the veil after text exits, completing the longer film dissolve before spoken captions", () => {
    const textGone = cinematicOpeningFrame(lead - 1.4, lead, message);
    expect(textGone.nameOpacity).toBe(0);
    expect(textGone.quoteOpacity).toBe(0);
    expect(textGone.veil).toBe(1);
    const lifting = cinematicOpeningFrame(lead - 1.25, lead, message);
    expect(lifting.veil).toBeGreaterThan(0);
    expect(lifting.veil).toBeLessThan(1);
    expect(lifting.coverOpacity).toBe(1);
    const dissolve = cinematicOpeningFrame(lead - .56, lead, message);
    expect(dissolve.coverOpacity).toBeCloseTo(.5);
    const voice = cinematicOpeningFrame(lead, lead, message);
    expect(voice.quoteOpacity).toBe(0);
    expect(voice.nameOpacity).toBe(0);
    expect(voice.veil).toBe(0);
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
    expect(photo).toHaveClass("editor-image-warm");
    expect(photo).toHaveStyle(openingCoverCamera(props.media, 0, 0, lead, 150)!);
    expect(container.querySelector(".keep-first-play__photo-plane")).toHaveClass("keep-first-play__photo-plane--rendered", "keep-rendered-portrait-frame");
    expect(video).toHaveClass("keep-rendered-portrait-frame");
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    expect(play).toHaveBeenCalledOnce();
    expect(native).not.toHaveBeenCalled();
    expect(video.muted).toBe(false);
    expect(video.controls).toBe(false);
    expect(container.querySelector(".keep-first-play__cover")).toBe(photo);
    expect(container.querySelector("video")).toBe(video);
    fireEvent.playing(video);
    expect(callback).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Show playback controls" }));
    expect(screen.getByRole("slider", { name: "Seek through Keep" })).toBeVisible();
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
    expect(container.querySelector(".keep-first-play__cover")).toBe(photo);
    expect(photo).toHaveClass("editor-image-warm");
    expect(photo).toHaveStyle(openingCoverCamera(props.media, 0, lead - .95, lead, 150)!);
    expect(container.querySelector(".keep-first-play__graded-cover")).toBeNull();
    expect(Number((container.querySelector(".keep-first-play__scrim") as HTMLElement).style.opacity)).toBeLessThan(1);
    video.currentTime = lead;
    fireEvent.timeUpdate(video);
    expect(container.querySelector(".keep-first-play__cover")).toBe(photo);
    expect(photo).not.toBeVisible();
    expect(container.querySelector("video")).toBe(video);
    expect(video.controls).toBe(false);
    expect(screen.getByRole("slider", { name: "Seek through Keep" })).toBeVisible();
  });

  it("restores the same authored photo and exact dedication timing on a paused backward seek, then hides it on forward seek", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} />);
    const video = container.querySelector("video")!;
    const photo = container.querySelector(".keep-first-play__cover")!;
    const cover = photo.closest(".keep-first-play")!.parentElement!;
    Object.defineProperty(video, "duration", { value: 150 + lead + 4.5 });
    fireEvent.loadedMetadata(video);
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    fireEvent.playing(video);
    video.currentTime = lead + 20;
    fireEvent.timeUpdate(video);
    expect(photo).not.toBeVisible();
    fireEvent.pause(video);
    const slider = screen.getByRole("slider", { name: "Seek through Keep" });
    fireEvent.change(slider, { target: { value: "1.7" } });
    expect(video.currentTime).toBeCloseTo(1.7);
    expect(photo).toBeVisible();
    expect(photo).toHaveClass("editor-image-warm");
    expect(screen.getByRole("blockquote")).toHaveAttribute("aria-label", message);
    expect(container.querySelector(".keep-first-play__eyebrow")).toHaveStyle({ opacity: "0" });
    expect(cover).toHaveStyle({ opacity: "1" });
    fireEvent.seeked(video);
    // Seek into the dissolve while paused: hold the photo over any stale frame
    // until the browser has actually resolved the seek, then use the exact fade.
    video.currentTime = lead - .56;
    fireEvent.seeking(video);
    expect(cover).toHaveStyle({ opacity: "1" });
    fireEvent.seeked(video);
    expect(Number(cover.style.opacity)).toBeCloseTo(.5);
    expect(photo).toHaveStyle(openingCoverCamera(props.media, 0, lead - .56, lead, 150)!);
    video.currentTime = lead + 10;
    fireEvent.seeking(video);
    expect(photo).toBeVisible();
    fireEvent.seeked(video);
    expect(photo).not.toBeVisible();
    expect(container.querySelector("video")).toBe(video);
    expect(video.controls).toBe(false);
  });

  it("replays from the very beginning without reopening the disabled invitation or exposing native controls", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} />);
    const video = container.querySelector("video")!;
    const photo = container.querySelector(".keep-first-play__cover")!;
    Object.defineProperty(video, "duration", { value: 150 + lead + 4.5 });
    fireEvent.loadedMetadata(video);
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    video.currentTime = lead + 10;
    fireEvent.timeUpdate(video);
    fireEvent.click(screen.getByRole("button", { name: "Replay from beginning" }));
    expect(video.currentTime).toBe(0);
    expect(photo).toBeVisible();
    expect(container.querySelector(".keep-first-play__footer")).toHaveStyle({ opacity: "0" });
    expect(photo).toHaveStyle(openingCoverCamera(props.media, 0, 0, lead, 150)!);
    expect(container.querySelector("video")).toBe(video);
    expect(play).toHaveBeenCalledTimes(2);
    fireEvent.seeked(video);
    video.currentTime = 1.7;
    fireEvent.timeUpdate(video);
    expect(screen.getByRole("blockquote")).toHaveAttribute("aria-label", message);
    video.currentTime = lead;
    fireEvent.timeUpdate(video);
    expect(photo).not.toBeVisible();
  });

  it("restores the intro even when a browser reports only a backward time update", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} />);
    const video = container.querySelector("video")!;
    const photo = container.querySelector(".keep-first-play__cover")!;
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    video.currentTime = lead + 20;
    fireEvent.timeUpdate(video);
    expect(photo).not.toBeVisible();
    video.currentTime = 0;
    fireEvent.timeUpdate(video);
    expect(photo).toBeVisible();
    expect(container.querySelector(".keep-first-play__footer")).toHaveStyle({ opacity: "0" });
    video.currentTime = lead + 20;
    fireEvent.timeUpdate(video);
    expect(photo).not.toBeVisible();
  });

  it.each(["in", "out", "left", "right"] as const)("keeps the saved focus, zoom and %s motion continuous on the film clock", motion => {
    const media = [{ ...props.media[0], motion }, props.media[1]];
    const cam = cameraMotion(media[0], 0);
    const start = openingCoverCamera(media, 0, 0, lead, 150)!;
    expect(start.objectPosition).toBe("25% 68%");
    expect(start.transformOrigin).toBe(start.objectPosition);
    expect(start.transform).toBe(`translateX(${cam.shift[0]}%) scale(${cam.from})`);
    expect(openingCoverCamera(media, 0, lead - KEEP_OPENING_PHOTO_FADE_SECONDS, lead, 150)).toEqual(start);
    const progress = KEEP_OPENING_PHOTO_FADE_SECONDS / (sceneDuration(media, 0, 150) + KEEP_OPENING_PHOTO_FADE_SECONDS);
    const atVoice = openingCoverCamera(media, 0, lead, lead, 150)!;
    expect(atVoice.transform).toBe(`translateX(${cam.shift[0] + (cam.shift[1] - cam.shift[0]) * progress}%) scale(${cam.from + (cam.to - cam.from) * progress})`);
  });

  it("applies the selected cover's style and authored framing even when it reuses the first scene's photo URL", () => {
    const media = [props.media[0], { ...props.media[1], url: props.coverPhotoUrl }];
    const { container } = render(<KeepRecipientExperience {...props} style="Vibrant" media={media} coverPhotoIndex={1} />);
    const cover = container.querySelector(".keep-first-play__cover");
    expect(cover).toHaveClass("editor-image-vibrant");
    expect(cover).toHaveStyle({ objectPosition: "75% 30%", transformOrigin: "75% 30%" });
    expect(openingCoverCamera(media, 1, 0, lead, 150)).toEqual(openingCoverCamera(media, 1, lead, lead, 150));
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
