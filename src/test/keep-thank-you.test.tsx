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
  it("appears quietly only after the first completed watch, and stays on the return menu", async () => {
    const view = render(<KeepRecipientExperience {...props}/>);
    await act(async () => {});
    expect(prompt()).not.toBeInTheDocument();
    start();
    expect(prompt()).not.toBeInTheDocument();
    expect(localStorage.getItem(thankYouKey)).toBeNull();
    finish(view.container);
    expect(prompt()).toHaveClass("keep-thank-you-link--first-watch");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", {name: "Experience it again"})).toBeEnabled();
    expect(localStorage.getItem(thankYouKey)).toBe("1");
    fireEvent.click(screen.getByRole("button", {name: "Experience it again"}));
    expect(prompt()).toBeEnabled();
    expect(prompt()).not.toHaveClass("keep-thank-you-link--first-watch");
    start();
    expect(prompt()).not.toBeInTheDocument();
    finish(view.container);
    expect(prompt()).not.toBeInTheDocument();
    view.unmount();
    const revisit = render(<KeepRecipientExperience {...props}/>);
    expect(prompt()).toBeEnabled();
    start();
    finish(revisit.container);
    expect(prompt()).not.toBeInTheDocument();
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
  }, 10000);

  it("never appears or records completion in a creator, contributor or recipient preview", async () => {
    const project = {...newProject(), recipientName:"Hannah", renderedVideoUrl: "/finished.mp4", memories: [], voiceDuration: 10,
      messageParagraphs: ["You are so loved."]} as PublishedProject;
    const preview = render(<KeepPublishedExperience project={project} experienceKey="private-keep" recipientPreview/>);
    fireEvent.click(screen.getByRole("button", {name: "Other ways to experience"}));
    expect(prompt()).not.toBeInTheDocument();
    start();
    finish(preview.container);
    expect(prompt()).not.toBeInTheDocument();
    expect(localStorage.getItem(thankYouKey)).toBeNull();
    preview.unmount();
    const creator = render(<KeepRecipientExperience {...props} creatorPreview/>);
    start();
    finish(creator.container);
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
      expect(screen.getByRole("status")).toHaveTextContent("Copied.");
      expect(screen.queryByText("Message sent")).not.toBeInTheDocument();
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
});
