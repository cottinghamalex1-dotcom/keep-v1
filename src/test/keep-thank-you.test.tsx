import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import { KeepPublishedExperience } from "@/components/keep-published-experience";
import { KeepThankYou, thankYouSmsLink } from "@/components/keep-thank-you";
import { newProject } from "@/lib/keep-project";
import type { PublishedProject } from "@/lib/keep-publish";

const props = {
  name: "Hannah", from: "Alex", year: "2026", visitId: "private-keep",
  renderedVideoUrl: "/finished.mp4", messageParagraphs: ["You are so loved."],
  media: [{kind: "image" as const, url: "/photo.jpg"}],
};
const thankYouKey = "keep.recipient.thank-you.v1.private-keep";
const prompt = () => screen.queryByRole("button", {name: "Send a thank you"});
const start = () => fireEvent.click(screen.getByRole("button", {name: /^Experience your Keep/}));
const finish = (container: HTMLElement) => fireEvent.ended(container.querySelector("video")!);

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new Error("NotAllowedError"));
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

describe("recipient thank you", () => {
  it("puts gratitude first on every completed watch, with separate exploration and direct replay actions", async () => {
    const view = render(<KeepRecipientExperience {...props}/>);
    await act(async () => {});
    expect(prompt()).not.toBeInTheDocument();
    start();
    expect(prompt()).not.toBeInTheDocument();
    expect(localStorage.getItem(thankYouKey)).toBeNull();
    finish(view.container);
    expect(prompt()).toHaveClass("keep-thank-you-link--first-watch");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const explore = screen.getByRole("button", {name: "Experience it in a new way"});
    const replay = screen.getByRole("button", {name: "Watch it again"});
    expect(prompt()).toHaveClass("keep-completion-replay--primary");
    expect(explore).toHaveClass("keep-completion-replay--secondary");
    expect(replay).toHaveClass("keep-completion-replay--tertiary");
    expect(within(replay.closest("footer")!).getAllByRole("button")).toEqual([prompt(), explore, replay]);
    expect(localStorage.getItem(thankYouKey)).toBe("1");
    fireEvent.click(prompt()!);
    expect(screen.getByRole("dialog", {name: "A little thank you."})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name: "Close"}));
    fireEvent.click(explore);
    expect(prompt()).toBeEnabled();
    expect(prompt()).not.toHaveClass("keep-completion-replay--primary");
    expect(screen.getByRole("button", {name: "Hear their words"})).toBeEnabled();
    expect(screen.getByRole("button", {name: "Read their letter"})).toBeEnabled();
    expect(screen.getByRole("button", {name: "Revisit the moments"})).toBeEnabled();
    start();
    expect(prompt()).not.toBeInTheDocument();
    finish(view.container);
    expect(prompt()).toHaveClass("keep-completion-replay--primary");
    expect(prompt()).not.toHaveClass("keep-thank-you-link--first-watch");
    vi.mocked(HTMLMediaElement.prototype.play).mockClear();
    fireEvent.click(screen.getByRole("button", {name: "Watch it again"}));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(view.container.querySelector("video")?.currentTime).toBe(0);
    expect(screen.queryByRole("button", {name: "Hear their words"})).not.toBeInTheDocument();
    finish(view.container);
    expect(prompt()).toHaveClass("keep-completion-replay--primary");
    view.unmount();
    const revisit = render(<KeepRecipientExperience {...props}/>);
    expect(prompt()).toBeEnabled();
    start();
    finish(revisit.container);
    expect(prompt()).toHaveClass("keep-completion-replay--primary");
  });

  it("does not consume the first watch when leaving early, reading, or opening other ways", async () => {
    const view = render(<KeepRecipientExperience {...props}/>);
    await act(async () => {});
    start();
    fireEvent.click(screen.getByRole("button", {name: "Back to experiences"}));
    expect(localStorage.getItem(thankYouKey)).toBeNull();
    expect(prompt()).toBeEnabled();
    fireEvent.click(screen.getByRole("button", {name: "Read their letter"}));
    fireEvent.click(screen.getByRole("button", {name: "Finish reading"}));
    expect(prompt()).toBeEnabled();
    expect(localStorage.getItem(thankYouKey)).toBeNull();
    start();
    finish(view.container);
    expect(prompt()).toHaveClass("keep-thank-you-link--first-watch");
  });

  it("keeps the first-watch invitation independent for every Keep", async () => {
    localStorage.setItem(thankYouKey, "1");
    const view = render(<KeepRecipientExperience {...props} visitId="another-keep"/>);
    await act(async () => {});
    start();
    finish(view.container);
    expect(prompt()).toHaveClass("keep-thank-you-link--first-watch");
  });

  it("works after the online player's completion callback and leaves the closing moment alone", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const view = render(<KeepRecipientExperience {...props} renderedVideoUrl={undefined} audioUrl="/voice.wav" audioDuration={10}/>);
    start();
    expect(prompt()).not.toBeInTheDocument();
    fireEvent.ended(view.container.querySelector("audio")!);
    expect(prompt()).not.toBeInTheDocument();
    await waitFor(() => expect(prompt()).toHaveClass("keep-thank-you-link--first-watch"), {timeout: 8000});
    const previousAudio = view.container.querySelector("audio");
    fireEvent.click(screen.getByRole("button", {name: "Watch it again"}));
    const replayAudio = view.container.querySelector("audio");
    expect(replayAudio).toBeInTheDocument();
    expect(replayAudio).not.toBe(previousAudio);
    expect(replayAudio?.currentTime).toBe(0);
    expect(screen.queryByRole("button", {name: "Hear their words"})).not.toBeInTheDocument();
  }, 10000);

  it("shows the thank-you shortcut for a previously published Keep opened through My Keeps' View Keep preview, without consuming the recipient's first watch", async () => {
    const project = {...newProject(), recipientName:"Hannah", renderedVideoUrl: "/finished.mp4", memories: [], voiceDuration: 10,
      messageParagraphs: ["You are so loved."]} as PublishedProject;
    const visitKey = "keep.recipient.visit.v2.private-keep";
    const preview = render(<KeepPublishedExperience project={project} experienceKey="private-keep" recipientPreview/>);
    fireEvent.click(screen.getByRole("button", {name: "Other ways to experience"}));
    expect(prompt()).toBeEnabled();
    fireEvent.click(prompt()!);
    const dialog = screen.getByRole("dialog", {name: "A little thank you."});
    expect(within(dialog).getByRole("textbox")).toBeEnabled();
    fireEvent.click(within(dialog).getByRole("button", {name: "Close"}));
    start();
    finish(preview.container);
    expect(prompt()).toHaveClass("keep-thank-you-link--first-watch");
    expect(localStorage.getItem(visitKey)).toBeNull();
    expect(localStorage.getItem(thankYouKey)).toBeNull();
    fireEvent.click(screen.getByRole("button", {name: "Experience it in a new way"}));
    expect(prompt()).toBeEnabled();
    start();
    finish(preview.container);
    expect(prompt()).toHaveClass("keep-completion-replay--primary");
    expect(prompt()).not.toHaveClass("keep-thank-you-link--first-watch");
    preview.unmount();
    const recipient = render(<KeepPublishedExperience project={project} experienceKey="private-keep" onFirstExperience={vi.fn()}/>);
    await act(async () => {});
    start();
    finish(recipient.container);
    expect(prompt()).toHaveClass("keep-thank-you-link--first-watch");
    expect(localStorage.getItem(thankYouKey)).toBe("1");
  });

  it("shows the return-menu shortcut immediately for a previously visited published Keep", () => {
    localStorage.setItem("keep.recipient.visit.v2.private-keep", "1");
    const project = {...newProject(), recipientName:"Hannah", renderedVideoUrl: "/finished.mp4", memories: [], voiceDuration: 10,
      messageParagraphs: ["You are so loved."]} as PublishedProject;
    render(<KeepPublishedExperience project={project} experienceKey="private-keep" onFirstExperience={vi.fn()}/>);
    expect(prompt()).toBeEnabled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(localStorage.getItem(thankYouKey)).toBeNull();
  });

  it("never appears or records completion in the editor and contributor previews", () => {
    const creator = render(<KeepRecipientExperience {...props} creatorPreview/>);
    start();
    finish(creator.container);
    expect(prompt()).not.toBeInTheDocument();
    expect(localStorage.getItem(thankYouKey)).toBeNull();
    creator.unmount();
    const project = {...newProject(), recipientName:"Hannah", renderedVideoUrl: "/finished.mp4", memories: [], voiceDuration: 10,
      messageParagraphs: ["You are so loved."]} as PublishedProject;
    const contributor = render(<KeepPublishedExperience project={project} experienceKey="private-keep"/>);
    start();
    finish(contributor.container);
    expect(prompt()).not.toBeInTheDocument();
    expect(localStorage.getItem(thankYouKey)).toBeNull();
  });

  it("opens an editable message only on request and uses the edited text in the SMS URL", () => {
    render(<KeepThankYou/>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(prompt()!);
    const dialog = screen.getByRole("dialog", {name: "A little thank you."});
    const message = within(dialog).getByRole("textbox", {name: "Your thank you message"});
    expect((message as HTMLTextAreaElement).value).toContain("Thank you so much");
    fireEvent.change(message, {target: {value: "Thank you, Alex! ❤️ & love."}});
    const link = within(dialog).getByRole("link", {name: "Open text message"});
    expect(link).toHaveAttribute("href", thankYouSmsLink("Thank you, Alex! ❤️ & love.", navigator.userAgent));
    expect(link.getAttribute("href")).not.toContain("private-keep");
    fireEvent.change(message, {target: {value: "  "}});
    expect(within(dialog).getByRole("button", {name: "Open text message"})).toBeDisabled();
    expect(within(dialog).getByRole("button", {name: "Copy message"})).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", {name: "Close"}));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("supports native SMS conventions and safe encoding on iPhone and Android", () => {
    const message = "  Thank you! ❤️ & more\nfrom me  ";
    const encoded = encodeURIComponent(message.trim());
    expect(thankYouSmsLink(message, "iPhone")).toBe("sms:&body=" + encoded);
    expect(thankYouSmsLink(message, "Macintosh")).toBe("sms:&body=" + encoded);
    expect(thankYouSmsLink(message, "Android")).toBe("sms:?body=" + encoded);
  });

  it("can copy the edited text as a fallback without claiming it was sent", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {configurable: true, value: {writeText}});
    try {
      render(<KeepThankYou/>);
      fireEvent.click(prompt()!);
      fireEvent.change(screen.getByRole("textbox"), {target: {value: "Thank you for this."}});
      fireEvent.click(screen.getByRole("button", {name: "Copy message"}));
      await waitFor(() => expect(writeText).toHaveBeenCalledWith("Thank you for this."));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Copied."));
      expect(screen.queryByText("Message sent")).not.toBeInTheDocument();
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
});
