import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import { KeepPublishedExperience } from "@/components/keep-published-experience";
import { newProject } from "@/lib/keep-project";
import { hearSignatureWritingSeconds, HEAR_SIGNATURE_HOLD_SECONDS } from "@/lib/keep-immersive-reading";
import type { PublishedProject } from "@/lib/keep-publish";

const props = {
  name: "Hannah", from: "Alex", year: "2026", visitId: "private-keep-a",
  renderedVideoUrl: "/finished.mp4", messageParagraphs: ["You are so loved."],
  media: [{ kind: "image" as const, url: "/photo.jpg" }],
};

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new Error("NotAllowedError"));
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); });

describe("production film preview ending", () => {
  it("returns to production review and does not show recipient actions", () => {
    const back=vi.fn();
    const first=vi.fn();
    const {container}=render(<KeepRecipientExperience {...props} creatorPreview productionReviewPreview initialExperience="watch" onCreatorContinue={back} onFirstExperience={first}/>);
    fireEvent.ended(container.querySelector("video")!);
    const completed=screen.getByRole("region",{name:"Film preview complete"});
    expect(completed).toHaveTextContent("Your Keep hasn’t been sent to production.");
    expect(screen.queryByRole("button",{name:/More ways to experience/i})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Back to production review"}));
    expect(back).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
  });
});
describe("personal Keep cover on repeat visits", () => {
  it("keeps the first-open cinematic invitation, with discreet access to all modes before any playback", async () => {
    const first = vi.fn();
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    render(<KeepRecipientExperience {...props} onFirstExperience={first} />);
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Experience your Keep" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Read their letter" })).not.toBeInTheDocument();
    expect(first).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Other ways to experience" }));
    expect(screen.getByRole("heading", { name: "For Hannah." })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Other ways to experience" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Experience your Keep/ })).toHaveClass("keep-home-create-cta");
    expect(screen.getByText("Made just for you")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hear their words" })).toHaveAccessibleDescription("Listen & read along");
    expect(screen.getByRole("button", { name: "Revisit the moments" })).toHaveAccessibleDescription("Explore photos & videos");
    expect(screen.getByRole("button", { name: "Hear their words" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Read their letter" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Revisit the moments" })).toBeEnabled();
    expect(first).not.toHaveBeenCalled();
    expect(play).toHaveBeenCalledTimes(1); // only the blocked initial attempt
    fireEvent.click(screen.getByRole("button", { name: "Read their letter" }));
    expect(screen.getByText("You are so loved.")).toBeInTheDocument();
    expect(first).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Back to experiences" }));
    expect(screen.getByRole("button", { name: "Hear their words" })).toBeEnabled();
  });

  it("identifies a published Keep by the saved card title, addressee, sender, occasion and date before and after playback", () => {
    const project = { ...newProject(), recipientName: "Hannah", occasion: "Anniversary",
      cardEngraving: ["TO HANNAH", "FROM ALEX", "DEC 1 2026"],
      cardEngravingLayout: { title: "Our next chapter", order: ["title", "to", "from", "date"] },
      memories: [], voiceDuration: 0, messageParagraphs: ["You are so loved."] } as PublishedProject;
    const { unmount } = render(<KeepPublishedExperience project={project} experienceKey="anniversary" onFirstExperience={vi.fn()} />);
    for (const detail of ["Our next chapter", "Anniversary", "From ALEX", "DEC 1 2026"])
      expect(screen.getByText(detail)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Hannah" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Other ways to experience" }));
    for (const detail of ["Our next chapter", "Anniversary", "From ALEX", "DEC 1 2026"])
      expect(screen.getByText(detail)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "For Hannah." })).toBeInTheDocument();
    unmount();
    const { cardEngravingLayout: _layout, ...legacyProject } = project;
    render(<KeepPublishedExperience project={{...legacyProject, occasion: "Birthday"}} experienceKey="birthday" recipientPreview />);
    expect(screen.getByText("Birthday")).toBeInTheDocument();
    expect(screen.queryByText("Our next chapter")).not.toBeInTheDocument();
  });

  it("uses a saved occasion for older cards and never invents missing names or dates", () => {
    const project = { ...newProject(), recipientName: "Hannah", occasion: "Thank you", memories: [],
      voiceDuration: 0, messageParagraphs: ["You are so loved."] } as PublishedProject;
    render(<KeepPublishedExperience project={project} experienceKey="old-keep" recipientPreview />);
    fireEvent.click(screen.getByRole("button", { name: "Other ways to experience" }));
    expect(screen.getByText("Thank you")).toBeInTheDocument();
    expect(screen.queryByText(/^From /)).not.toBeInTheDocument();
    expect(screen.queryByText(/2026/)).not.toBeInTheDocument();
  });

  it("prefers the card's addressee and sender, with contributor names as a fallback", () => {
    const project = { ...newProject(), recipientName: "Diane", occasion: "Birthday", voiceMode: "together",
      contributors: [{id: "a", name: "Alex"}, {id: "h", name: "Hannah"}],
      cardEngraving: ["Nanny", "The grandkids", "NOV 2026"], memories: [],
      voiceDuration: 0, messageParagraphs: ["You are so loved."] } as PublishedProject;
    const { rerender } = render(<KeepPublishedExperience project={project} experienceKey="card-recipient" recipientPreview />);
    fireEvent.click(screen.getByRole("button", { name: "Other ways to experience" }));
    expect(screen.getByRole("heading", {name: "For Nanny."})).toBeInTheDocument();
    expect(screen.getByText("From The grandkids")).toBeInTheDocument();
    rerender(<KeepPublishedExperience project={{...project, cardEngraving: ["Nanny", "", "NOV 2026"]}} experienceKey="card-recipient" recipientPreview />);
    expect(screen.getByText("From Alex & Hannah")).toBeInTheDocument();
  });

  it("uses the personal cover on every revisit, never autoplays again, and starts the film in one tap", async () => {
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const first = render(<KeepRecipientExperience {...props} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    first.unmount();
    play.mockClear();
    play.mockResolvedValue(undefined);
    const { container } = render(<KeepRecipientExperience {...props} />);
    expect(screen.getByText("From Alex")).toBeInTheDocument();
    expect(screen.getByText("2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Other ways to experience" })).not.toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();
    const video = container.querySelector("video")!;
    fireEvent.click(screen.getByRole("button", { name: /Watch, Listen & Read/ }));
    expect(container.querySelector("video")).toBe(video);
    expect(play).toHaveBeenCalledOnce();
    expect(video.controls).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Back to experiences" }));
    expect(video.currentTime).toBe(0);
    expect(screen.getByRole("button", { name: "Read their letter" })).toBeEnabled();
  });

  it("returns to the recipient menu after finishing the letter or narration, reserving the closing screen for the film", () => {
    localStorage.setItem("keep.recipient.visit.v2.private-keep-a", "1");
    vi.mocked(HTMLMediaElement.prototype.play).mockResolvedValue(undefined);
    const { container } = render(<KeepRecipientExperience {...props} audioUrl="/voice.wav" />);
    fireEvent.click(screen.getByRole("button", { name: "Read their letter" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish reading" }));
    expect(screen.getByRole("button", { name: "Hear their words" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Experience it again" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hear their words" }));
    vi.useFakeTimers();
    fireEvent.ended(container.querySelector("audio")!);
    expect(screen.queryByRole("button", { name: "Back to experiences" })).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime((hearSignatureWritingSeconds(props.from) + HEAR_SIGNATURE_HOLD_SECONDS) * 1000));
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Back to experiences" }));
    expect(screen.getByRole("button", { name: "Read their letter" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Experience it again" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Watch, Listen & Read/ }));
    fireEvent.ended(container.querySelector("video")!);
    expect(screen.getByText(/Some things are/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Experience it in a new way" }));
    expect(screen.getByRole("button", { name: "Read their letter" })).toBeEnabled();
  });

  it("automatically starts the first completed film only if audible autoplay is permitted", async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockResolvedValue(undefined);
    const first = vi.fn();
    const { container } = render(<KeepRecipientExperience {...props} onFirstExperience={first} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Back to experiences" })).toBeEnabled());
    expect(container.querySelector("video")?.muted).toBe(false);
    expect(first).toHaveBeenCalledOnce();
    fireEvent.playing(container.querySelector("video")!);
    expect(first).toHaveBeenCalledOnce();
  });

  it("starts from zero even when a pending first-open autoplay left the real recipient's video at 22 seconds", async () => {
    let finishAutoplay!: () => void;
    const positions: number[] = [];
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(function(this: HTMLMediaElement) {
      positions.push(this.currentTime);
      if (positions.length === 1) return new Promise<void>(resolve => { finishAutoplay = resolve; });
      return Promise.resolve();
    });
    const first = vi.fn();
    const { container } = render(<KeepRecipientExperience {...props} onFirstExperience={first} />);
    const video = container.querySelector("video")!;
    video.currentTime = 22;
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    expect(positions).toEqual([0, 0]);
    expect(video.currentTime).toBe(0);
    fireEvent.playing(video);
    await act(async () => finishAutoplay());
    expect(first).toHaveBeenCalledOnce();
    expect(video.currentTime).toBe(0);
  });

  it("waits for the decoder's actual zero-position seek before starting a returning recipient's film", async () => {
    localStorage.setItem("keep.recipient.visit.v2.private-keep-a", "1");
    const play = vi.mocked(HTMLMediaElement.prototype.play).mockResolvedValue(undefined);
    const first = vi.fn();
    const { container } = render(<KeepRecipientExperience {...props} onFirstExperience={first} />);
    const video = container.querySelector("video")!;
    let position = 22, seeking = false;
    Object.defineProperties(video, {
      currentTime: { configurable: true, get: () => position, set: (value: number) => { position = value; seeking = true; } },
      seeking: { configurable: true, get: () => seeking },
    });
    fireEvent.click(screen.getByRole("button", { name: /Watch, Listen & Read/ }));
    expect(position).toBe(0);
    expect(play).not.toHaveBeenCalled();
    expect(first).not.toHaveBeenCalled();
    await act(async () => { seeking = false; fireEvent.seeked(video); });
    expect(play).toHaveBeenCalledOnce();
    expect(first).toHaveBeenCalledOnce();
    expect(position).toBe(0);
  });

  it("rejects a late browser-restored 22-second position, retries at zero, and allows normal pause/seek afterwards", async () => {
    localStorage.setItem("keep.recipient.visit.v2.private-keep-a", "1");
    const positions: number[] = [];
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(function(this: HTMLMediaElement) {
      positions.push(this.currentTime);
      return new Promise<void>(() => undefined);
    });
    const first = vi.fn();
    const { container } = render(<KeepRecipientExperience {...props} onFirstExperience={first} />);
    const video = container.querySelector("video")!;
    fireEvent.click(screen.getByRole("button", { name: /Watch, Listen & Read/ }));
    video.currentTime = 22;
    fireEvent.playing(video);
    expect(first).not.toHaveBeenCalled();
    expect(positions).toEqual([0, 0]);
    expect(video.currentTime).toBe(0);
    fireEvent.playing(video);
    expect(first).toHaveBeenCalledOnce();
    video.currentTime = 22;
    fireEvent.playing(video); // A legitimate in-session resume is not restarted.
    expect(video.currentTime).toBe(22);
    expect(positions).toEqual([0, 0]);
  });

  it("fails closed if the browser repeatedly refuses to start at the beginning", () => {
    localStorage.setItem("keep.recipient.visit.v2.private-keep-a", "1");
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValue(new Promise<void>(() => undefined));
    const first = vi.fn();
    const { container } = render(<KeepRecipientExperience {...props} onFirstExperience={first} />);
    const video = container.querySelector("video")!;
    fireEvent.click(screen.getByRole("button", { name: /Watch, Listen & Read/ }));
    video.currentTime = 22;
    fireEvent.playing(video);
    video.currentTime = 22;
    fireEvent.playing(video);
    expect(first).not.toHaveBeenCalled();
    expect(video.currentTime).toBe(0);
    expect(screen.getByRole("alert")).toHaveTextContent("couldn’t start from the beginning");
    expect(screen.getByRole("button", { name: /Watch, Listen & Read/ })).toBeEnabled();
  });

  it("lets recipients open the gallery and return without visiting the film", async () => {
    const first = render(<KeepRecipientExperience {...props} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Other ways to experience" }));
    const gallery = screen.getByRole("button", { name: "Revisit the moments" });
    const preview = gallery.querySelector("img")!;
    expect(preview).toHaveAttribute("src", "/photo.jpg");
    // A missing photo should not block access to the gallery.
    fireEvent.error(preview);
    expect(gallery.querySelector("img")).toBeNull();
    expect(gallery).toBeEnabled();
    fireEvent.click(gallery);
    expect(screen.getByRole("dialog", { name: "Look through your memories" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close photo gallery" }));
    expect(screen.getByRole("button", { name: "Read their letter" })).toBeEnabled();
    first.unmount();
    render(<KeepRecipientExperience {...props} visitId="private-keep-b" />);
    expect(screen.getByRole("button", { name: "Other ways to experience" })).toBeEnabled();
  });

  it("keeps creator previews from writing recipient visit history", () => {
    const preview = render(<KeepRecipientExperience {...props} creatorPreview />);
    expect(screen.queryByRole("button", { name: "Other ways to experience" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    preview.unmount();
    render(<KeepRecipientExperience {...props} />);
    expect(screen.getByRole("button", { name: "Other ways to experience" })).toBeEnabled();
  });

  it("keeps a library preview out of visit history while providing the same private viewing options", () => {
    const project = { ...newProject(), recipientName: "Hannah", memories: [], voiceDuration: 0,
      messageParagraphs: ["You are so loved."] } as PublishedProject;
    const preview = render(<KeepPublishedExperience project={project} experienceKey="published-token" recipientPreview />);
    fireEvent.click(screen.getByRole("button", { name: "Other ways to experience" }));
    fireEvent.click(screen.getByRole("button", { name: "Read their letter" }));
    expect(screen.getByText("You are so loved.")).toBeInTheDocument();
    preview.unmount();
    render(<KeepPublishedExperience project={project} experienceKey="published-token" onFirstExperience={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Other ways to experience" })).toBeEnabled();
  });

  it("cancels a pending autoplay when the recipient chooses another way to experience the Keep", async () => {
    let start!: () => void;
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValue(new Promise<void>(resolve => { start = resolve; }));
    const first = vi.fn();
    render(<KeepRecipientExperience {...props} onFirstExperience={first} />);
    fireEvent.click(screen.getByRole("button", { name: "Other ways to experience" }));
    await act(async () => start());
    expect(screen.getByRole("button", { name: "Read their letter" })).toBeEnabled();
    expect(first).not.toHaveBeenCalled();
  });

  it("preserves the cinematic photo-led opening on a one-tap replay from the return cover", async () => {
    localStorage.setItem("keep.recipient.visit.v2.private-keep-a", "1");
    vi.mocked(HTMLMediaElement.prototype.play).mockResolvedValue(undefined);
    const { container } = render(<KeepRecipientExperience {...props} coverPhotoUrl="/photo.jpg"
      openingMessage="A special message for you." />);
    fireEvent.click(screen.getByRole("button", { name: /Watch, Listen & Read/ }));
    expect(container.querySelector(".keep-first-play--cinematic")).toBeInTheDocument();
    expect(container.querySelector("video")?.playsInline).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Show playback controls" }));
    expect(screen.getByRole("button", { name: "Back to experiences" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Back to experiences" }));
    expect(screen.getByRole("button", { name: "Read their letter" })).toBeEnabled();
  });

  it("enables repeat visits for the real published route but not the contributor preview", () => {
    const project = { ...newProject(), recipientName: "Hannah", memories: [], voiceDuration: 0,
      messageParagraphs: ["You are so loved."] } as PublishedProject;
    const preview = render(<KeepPublishedExperience project={project} experienceKey="collaboration" />);
    expect(screen.queryByRole("button", { name: "Other ways to experience" })).not.toBeInTheDocument();
    preview.unmount();
    const real = render(<KeepPublishedExperience project={project} experienceKey="published-token" onFirstExperience={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Other ways to experience" }));
    real.unmount();
    render(<KeepPublishedExperience project={project} experienceKey="published-token" onFirstExperience={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Hear their words" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Revisit the moments" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Other ways to experience" })).not.toBeInTheDocument();
  });
  it("prefers online playback on a published Keep and preserves a one-tap saved film fallback",async()=>{
    vi.mocked(HTMLMediaElement.prototype.play).mockResolvedValue(undefined);
    const project={...newProject(),recipientName:"Hannah",voiceUrl:"/voice.wav",voiceDuration:60,renderedVideoUrl:"/finished.mp4",
      memories:[{id:"cover",kind:"image",url:"/photo.jpg"}],messageParagraphs:["You are loved."]} as PublishedProject;
    const {container}=render(<KeepPublishedExperience project={project} experienceKey="online-test" onFirstExperience={vi.fn()}/>);
    expect(container.querySelector("video[src='/finished.mp4']")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Experience your Keep"}));
    const audio=container.querySelector("audio[src='/voice.wav']")!;
    expect(audio).toBeInTheDocument();
    expect(container.querySelector("video[src='/finished.mp4']")).toBeNull();
    fireEvent.error(audio);
    expect(screen.getByRole("alert")).toHaveTextContent("couldn’t load fully");
    fireEvent.click(screen.getByRole("button",{name:"Watch previously saved film"}));
    expect(container.querySelector("video[src='/finished.mp4']")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });

});

it("signs a published solo letter with the digital sender even when the optional engraving is empty", () => {
  const project: PublishedProject = {
    ...newProject(), recipientName: "Hannah", cardEngraving: ["HANNAH", "", "DEC 1 2026"],
    senderName: "Alex", messageParagraphs: ["You are so deeply loved."],
    memories: [], voiceDuration: 20,
  };
  localStorage.setItem("keep.recipient.visit.v2.hannah-letter", "1");
  const { container } = render(<KeepPublishedExperience project={project} experienceKey="hannah-letter" onFirstExperience={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Read their letter" }));
  expect(container.querySelector(".keep-read__signature")).toHaveTextContent("Alex");
  expect(screen.getByText("With love,")).toBeInTheDocument();
  expect(screen.getByText("from Alex · DEC 1 2026")).toBeInTheDocument();
  expect(project.cardEngraving[1]).toBe("");
});
