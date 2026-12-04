import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";
import * as keepAudio from "@/lib/keep-audio";
import { frameAtTime, makeReadingFrames, readingFrameAtTime, makeTimedLetter, letterAtTime, letterWordRevealAtTime, hearSignature, hearSignatureWritingSeconds, hearSignatureStartSeconds, HEAR_SIGNATURE_HOLD_SECONDS } from "@/lib/keep-immersive-reading";

const first = "Trevor, you have been such a true friend through every season of life.";
const second = "I will always remember how you showed up when it mattered most.";
const cues = [
  { text: first, start: 1, end: 4 },
  { text: second, start: 8, end: 12 },
];

const props = {
  name: "Trevor",
  from: "Alex",
  year: "2026",
  audioUrl: "/saved-voice.wav",
  audioDuration: 30,
  messageParagraphs: [first, second],
  captionCues: cues,
  persistVisit: false,
};

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("Listen and Read: visible spoken words", () => {
  it("shows only the branded start screen and play control when Listen and Read is selected", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const onFirstExperience = vi.fn();
    const { container } = render(<KeepRecipientExperience {...props} onFirstExperience={onFirstExperience} />);
    fireEvent.click(screen.getByRole("button", { name: /Experience your Keep/i }));
    fireEvent.click(screen.getByRole("button", { name: /Exit preview/i }));
    onFirstExperience.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /^Listen & Read/i }));
    expect(screen.queryByText(first)).not.toBeInTheDocument();
    expect(screen.queryByText("Trevor")).not.toBeInTheDocument();
    expect(screen.queryByText("Alex")).not.toBeInTheDocument();
    expect(screen.queryByText(/from Alex|2026/)).not.toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Written message" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to experiences" })).toBeInTheDocument();
    const play = screen.getByRole("button", { name: "Play narration" });
    expect(play).toBeInTheDocument();
    expect(play.textContent).toBe("");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByText("Let the words find you.")).not.toBeInTheDocument();
    expect(screen.queryByText(/begin listening/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Some words deserve to be heard.")).not.toBeInTheDocument();
    expect(onFirstExperience).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play narration" }));
    fireEvent.playing(container.querySelector("audio")!);
    expect(onFirstExperience).toHaveBeenCalledOnce();
  });

  it("writes words on the real voice clock, retaining the logo and earlier words while hiding controls", async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(
      <KeepRecipientExperience {...props} creatorPreview initialExperience="listen" />
    );
    const voice = container.querySelector("audio")!;
    const logo = screen.getByText("Keep", { selector: ".keep-wordmark" });
    const header = logo.parentElement;
    const livingLetter = container.querySelector(".keep-living-letter");
    expect(livingLetter).toHaveClass("keep-living-letter--intro");
    expect(screen.queryByText(first)).not.toBeInTheDocument();
    expect(screen.queryByText(/^LISTEN & READ$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/listen to the message/i)).not.toBeInTheDocument();
    Object.defineProperty(voice, "duration", { configurable: true, value: 30 });

    fireEvent.click(screen.getByRole("button", { name: "Play narration" }));
    expect(screen.getByText("Keep", { selector: ".keep-wordmark" })).toBe(logo);
    expect(logo.parentElement).toBe(header);
    expect(container.querySelector(".keep-living-letter")).toBe(livingLetter);
    expect(livingLetter).toHaveClass("keep-living-letter--playing");
    expect(livingLetter).not.toHaveClass("keep-living-letter--intro");
    expect(screen.queryByText("Trevor")).not.toBeInTheDocument();
    expect(screen.queryByText(/from Alex/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to experiences" })).not.toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    const letter = screen.getByRole("article", { name: "Written message" });
    expect(letter.textContent).toBe("");
    voice.currentTime = .4;
    fireEvent.timeUpdate(voice);
    expect(letter.textContent).toBe("");
    voice.currentTime = .5;
    fireEvent.timeUpdate(voice);
    expect(letter.textContent).toBe("Alex");

    voice.currentTime = 2;
    fireEvent.timeUpdate(voice);
    expect(letter.textContent).toContain("Trevor, you");
    expect(letter.textContent).not.toContain("season of life");
    voice.currentTime = 5;
    fireEvent.timeUpdate(voice);
    expect(letter.textContent).toContain(first);
    expect(letter.textContent).not.toContain(second);
    voice.currentTime = 9;
    fireEvent.timeUpdate(voice);
    expect(letter.textContent).toContain(first);
    expect(letter.textContent).toContain("I will");
    expect(letter.textContent).not.toContain("mattered most");

    fireEvent.click(screen.getByRole("button", { name: "Pause narration" }));
    const pausedText = letter.textContent;
    expect(container.querySelector(".keep-living-letter")).toBe(livingLetter);
    expect(livingLetter).not.toHaveClass("keep-living-letter--intro");
    expect(screen.getByText("Keep", { selector: ".keep-wordmark" })).toBe(logo);
    expect(screen.getByRole("button", { name: "Resume narration" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to experiences" })).toBeInTheDocument();
    expect(letter.textContent).toBe(pausedText);
    fireEvent.change(screen.getByRole("slider", { name: "Narration position" }), { target: { value: "0" } });
    expect(letter.textContent).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Resume narration" }));
    expect(screen.getByText("Keep", { selector: ".keep-wordmark" })).toBe(logo);
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    voice.currentTime = 12;
    fireEvent.timeUpdate(voice);
    expect(screen.getByText("Keep", { selector: ".keep-wordmark" })).toBe(logo);
    expect(logo.parentElement).toBe(header);
    expect(container.querySelector(".keep-living-letter")).toBe(livingLetter);
    expect(letter.textContent).toContain(first);
    expect(letter.textContent).toContain(second);
    expect(screen.queryByRole("button", { name: "Back to experiences" })).not.toBeInTheDocument();
    expect(container.querySelector(".keep-living-letter__signature")).toHaveTextContent("With love,Alex");
    // The saved script confirms the last caption, despite the recording's
    // remaining silence. The return follows the pen, not the file length.
    voice.currentTime = 12 + hearSignatureWritingSeconds("Alex") + HEAR_SIGNATURE_HOLD_SECONDS - .01;
    fireEvent.timeUpdate(voice);
    expect(screen.queryByRole("button", { name: "Back to experiences" })).not.toBeInTheDocument();
    voice.currentTime += .01;
    fireEvent.timeUpdate(voice);
    expect(screen.getByRole("button", { name: "Back to experiences" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /narration/i })).not.toBeInTheDocument();
    voice.currentTime = 30;
    fireEvent.ended(voice);
    expect(screen.getByRole("button", { name: "Back to experiences" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to experiences" }));
    expect(screen.getByText("Watch, Listen & Read")).toBeInTheDocument();
  });

  it.each([0, .2, 1])("waits until half a second before the first caption, including the music lead (first word at %ss)", async firstWordStart => {
    vi.useFakeTimers();
    const voicePlay = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const mix = {
      context: {} as AudioContext,
      play: vi.fn(async () => {}), pause: vi.fn(async () => {}), stop: vi.fn(async () => {}),
      setLevels: vi.fn(), setTrackMutes: vi.fn(), setVoiceTone: vi.fn(), setMuted: vi.fn(),
      restartMusic: vi.fn(), setNarrationDuration: vi.fn(), seekNarration: vi.fn(),
    };
    vi.spyOn(keepAudio, "createKeepVoiceMix").mockReturnValue(mix);
    const {container} = render(<KeepRecipientExperience {...props} creatorPreview initialExperience="listen"
      captionCues={[{text:first,start:firstWordStart,end:4},cues[1]!]} />);
    const voice = container.querySelector("audio")!;
    Object.defineProperty(voice, "duration", {configurable:true,value:30});
    await act(async () => { fireEvent.click(screen.getByRole("button",{name:"Play narration"})); });
    const letter = screen.getByRole("article", {name:"Written message"});
    expect(letter.textContent).toBe("");
    const advance = (ms:number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    const leadMs = keepAudio.KEEP_MUSIC_LEAD_SECONDS * 1000;
    if (firstWordStart < .5) {
      const nameMs = leadMs + (firstWordStart - .5)*1000;
      await advance(nameMs - 100);
      expect(letter.textContent).toBe("");
      // Pausing before the name cannot cause it to appear while music is paused.
      fireEvent.click(screen.getByRole("button",{name:"Pause narration"}));
      await advance(1000);
      expect(letter.textContent).toBe("");
      await act(async () => { fireEvent.click(screen.getByRole("button",{name:"Resume narration"})); });
      await advance(90);
      expect(letter.textContent).toBe("");
      await advance(11);
      expect(letter.textContent).toBe("Alex");
      expect(voicePlay).not.toHaveBeenCalled();
      await advance(leadMs - nameMs);
    } else {
      await advance(leadMs + 1);
      expect(letter.textContent).toBe("");
      voice.currentTime = firstWordStart - .6;
      fireEvent.timeUpdate(voice);
      expect(letter.textContent).toBe("");
      voice.currentTime = firstWordStart - .5;
      fireEvent.timeUpdate(voice);
      expect(letter.textContent).toBe("Alex");
    }
    expect(voicePlay).toHaveBeenCalledOnce();
    voice.currentTime = firstWordStart + .1;
    fireEvent.timeUpdate(voice);
    expect(letter.textContent).toContain("AlexTrevor,");
    fireEvent.click(screen.getByRole("button",{name:"Pause narration"}));
    fireEvent.change(screen.getByRole("slider",{name:"Narration position"}),{target:{value:"0"}});
    expect(letter.textContent).toBe("");
  });

  it("reveals ink continuously on the audio clock without replacing the written word", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} creatorPreview initialExperience="listen" />);
    const voice = container.querySelector("audio")!;
    Object.defineProperty(voice, "duration", { configurable: true, value: 30 });
    fireEvent.click(screen.getByRole("button", { name: "Play narration" }));
    voice.currentTime = 1.04;
    fireEvent.timeUpdate(voice);
    const ink = container.querySelector<HTMLElement>(".keep-living-letter__ink")!;
    const initialClip = ink.style.clipPath;
    expect(initialClip).toMatch(/inset/);
    voice.currentTime = 1.12;
    fireEvent.timeUpdate(voice);
    expect(container.querySelector(".keep-living-letter__ink")).toBe(ink);
    expect(ink.style.clipPath).not.toBe(initialClip);
    const pausedClip = ink.style.clipPath;
    fireEvent.click(screen.getByRole("button", { name: "Pause narration" }));
    expect(ink.style.clipPath).toBe(pausedClip);
    fireEvent.click(screen.getByRole("button", { name: "Resume narration" }));
    voice.currentTime = 1.4;
    fireEvent.timeUpdate(voice);
    expect(container.querySelector(".keep-living-letter__ink")).toBe(ink);
    expect(ink.style.clipPath).toBe("");
    expect(screen.getByRole("article", { name: "Written message" }).textContent).toContain("Trevor, you");
  });

  it("writes each sentence as a new paragraph at its spoken time and keeps a single speaker label", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} creatorPreview initialExperience="listen"
      audioDuration={12} messageParagraphs={["You helped me grow. I am so grateful! Always remember that."]}
      captionCues={[{text:"You helped me grow I am",start:1,end:4},
        {text:"so grateful Always remember that",start:4,end:6.5}]} />);
    const voice = container.querySelector("audio")!;
    Object.defineProperty(voice, "duration", { configurable: true, value: 12 });
    fireEvent.click(screen.getByRole("button", { name: "Play narration" }));
    const letter = screen.getByRole("article", { name: "Written message" });
    const paragraphs = () => Array.from(letter.querySelectorAll("p"), el => el.textContent);
    voice.currentTime = 2.9;
    fireEvent.timeUpdate(voice);
    expect(paragraphs()).toEqual(["You helped me grow"]);
    voice.currentTime = 3.2;
    fireEvent.timeUpdate(voice);
    expect(paragraphs()).toEqual(["You helped me grow", "I"]);
    voice.currentTime = 6.4;
    fireEvent.timeUpdate(voice);
    expect(paragraphs()).toEqual(["You helped me grow", "I am so grateful", "Always remember that"]);
    expect(Array.from(letter.querySelectorAll(".keep-living-letter__speaker"),el => el.textContent)).toEqual(["Alex"]);
    fireEvent.click(screen.getByRole("button", { name: "Pause narration" }));
    fireEvent.change(screen.getByRole("slider", {name:"Narration position"}), {target:{value:"23"}});
    expect(paragraphs()).toEqual(["You helped me grow"]);
  });

  it("opens a new paragraph on each contributor handoff, even inside a caption cue", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} creatorPreview initialExperience="listen"
      audioDuration={6} messageParagraphs={["You are so loved.", "I am proud of you.", "Always remember this."]}
      paragraphSpeakers={["a", "b", "a"]} speakerNames={["Alex", "Hannah", "Alex"]}
      captionCues={[{ text: "You are so loved. I am", start: 0.5, end: 2.5 },
        { text: "proud of you. Always remember this.", start: 2.5, end: 5.5 }]} />);
    const voice = container.querySelector("audio")!;
    Object.defineProperty(voice, "duration", { configurable: true, value: 6 });
    fireEvent.click(screen.getByRole("button", { name: "Play narration" }));
    const letter = screen.getByRole("article", { name: "Written message" });
    voice.currentTime = 1.6;
    fireEvent.timeUpdate(voice);
    expect(letter.querySelectorAll("p")).toHaveLength(1);
    expect(Array.from(letter.querySelectorAll(".keep-living-letter__speaker"), el => el.textContent)).toEqual(["Alex"]);
    voice.currentTime = 2.6;
    fireEvent.timeUpdate(voice);
    expect(letter.querySelectorAll("p")).toHaveLength(2);
    expect(letter.querySelectorAll("p")[0]?.textContent).toBe("You are so loved.");
    expect(letter.querySelectorAll("p")[1]?.textContent).toContain("I am");
    expect(Array.from(letter.querySelectorAll(".keep-living-letter__speaker"), el => el.textContent)).toEqual(["Alex", "Hannah"]);
    voice.currentTime = 5;
    fireEvent.timeUpdate(voice);
    expect(letter.querySelectorAll("p")).toHaveLength(3);
    expect(letter.querySelectorAll("p")[2]?.textContent).toContain("Always remember");
    expect(Array.from(letter.querySelectorAll(".keep-living-letter__speaker"), el => el.textContent)).toEqual(["Alex", "Hannah", "Alex"]);
  });

  it("introduces the next speaker during silence before their words, and restores the right labels when seeking", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} creatorPreview initialExperience="listen"
      audioDuration={10} messageParagraphs={["Our first message.", "", "Our second message."]}
      paragraphSpeakers={["mom", "ignored", "dad"]} speakerNames={["Mom", "Ignored", "Dad"]}
      speakerHandoffs={[5]}
      captionCues={[{ text: "Our first message.", start: 1, end: 3 },
        { text: "Our second message.", start: 6, end: 9 }]} />);
    const voice = container.querySelector("audio")!;
    Object.defineProperty(voice, "duration", { configurable: true, value: 10 });
    expect(screen.queryByText("Mom")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play narration" }));
    const letter = screen.getByRole("article", { name: "Written message" });
    expect(letter.textContent).toBe("");
    voice.currentTime = .5;
    fireEvent.timeUpdate(voice);
    expect(letter.textContent).toBe("Mom");
    voice.currentTime = 4;
    fireEvent.timeUpdate(voice);
    expect(letter.textContent).toBe("MomOur first message.");
    expect(screen.queryByText("Dad")).not.toBeInTheDocument();
    voice.currentTime = 5.4;
    fireEvent.timeUpdate(voice);
    expect(screen.queryByText("Dad")).not.toBeInTheDocument();
    voice.currentTime = 5.5;
    fireEvent.timeUpdate(voice);
    const dadLabel = screen.getByText("Dad");
    expect(letter.textContent).toBe("MomOur first message.Dad");
    voice.currentTime = 6.5;
    fireEvent.timeUpdate(voice);
    expect(screen.getByText("Dad")).toBe(dadLabel);
    expect(dadLabel.nextElementSibling).toHaveClass("keep-living-letter__paragraph");
    fireEvent.click(screen.getByRole("button", { name: "Pause narration" }));
    fireEvent.change(screen.getByRole("slider", { name: "Narration position" }), { target: { value: "20" } });
    expect(screen.queryByText("Dad")).not.toBeInTheDocument();
    expect(screen.getByText("Mom")).toBeInTheDocument();
    expect(screen.queryByText("Ignored")).not.toBeInTheDocument();
  });

  it("uses the saved message when caption timing is missing", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<KeepRecipientExperience {...props} captionCues={[]} creatorPreview initialExperience="listen" />);
    expect(screen.queryByText(first)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play narration" }));
    fireEvent.ended(container.querySelector("audio")!);
    expect(screen.getByRole("article", { name: "Written message" }).textContent).toContain(first);
    expect(screen.getByRole("article", { name: "Written message" }).textContent).toContain(second);
  });

  it("never substitutes an unrelated demonstration script for missing real voice text", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    render(<KeepRecipientExperience {...props} captionCues={[]} messageParagraphs={[]} creatorPreview initialExperience="listen" />);
    expect(screen.getByRole("button", { name: "Play narration" })).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play narration" }));
    expect(screen.getByRole("article", { name: "Written message" }).textContent).toBe("");
    expect(screen.queryByText(/Hanna, I wanted to make this/)).not.toBeInTheDocument();
  });
});

describe("reading-specific cue selection", () => {
  it("continues displaying the most recent passage between time-aligned phrases", () => {
    const frames = makeReadingFrames(cues, [first, second], 30);
    expect(frames).toHaveLength(2);
    expect(readingFrameAtTime(frames, 0)).toBe(0);
    expect(readingFrameAtTime(frames, 5)).toBe(0);
    expect(readingFrameAtTime(frames, 9)).toBe(1);
    expect(readingFrameAtTime(frames, 20)).toBe(1);
    // The strict film-caption selector must retain its own silence behavior.
    expect(frameAtTime(frames, 5)).toBe(-1);
  });
  it("does not try to render a passage when no written words exist", () => {
    expect(readingFrameAtTime([], 0)).toBe(-1);
  });
});

describe("living letter timing", () => {
  it("uses sentence boundaries and contributor changes, not caption boundaries, to group words", () => {
    const paragraphs = ["You are so loved.", "I am proud of you.", "Always remember this."];
    const captions = [{ text: "You are so loved. I am", start: .5, end: 2.5 },
      { text: "proud of you. Always remember this.", start: 2.5, end: 5.5 }];
    const textOf = (groups: ReturnType<typeof makeTimedLetter>) => groups.map(g=>g.map(w=>w.text).join(" "));
    expect(textOf(makeTimedLetter(captions, paragraphs, 6, ["a","b","a"]))).toEqual(paragraphs);
    expect(textOf(makeTimedLetter(captions, paragraphs, 6, ["a","a","b"]))).toEqual(paragraphs);
    expect(textOf(makeTimedLetter(captions, paragraphs, 6, ["a","a","a"]))).toEqual(paragraphs);
  });

  it("uses script punctuation when captions lose it without changing caption text or timing", () => {
    const script = ["You have helped me grow. I am grateful! Are you ready? Let's go."];
    const captions = [{text:"You really have helped me grow I am",start:.5,end:4.5},
      {text:"grateful Are you ready Let's go",start:4.5,end:7.5}];
    const letter = makeTimedLetter(captions, script, 10);
    expect(letter.map(g=>g.map(w=>w.text).join(" "))).toEqual([
      "You really have helped me grow", "I am grateful", "Are you ready", "Let's go"]);
    expect(letter.flat().map(w=>[w.text,w.start,w.end])).toEqual(
      makeTimedLetter(captions, [], 10).flat().map(w=>[w.text,w.start,w.end]));
  });

  it("handles punctuation within a caption, quoted sentences, and common abbreviations", () => {
    const script = 'Dr. Smith helped me. You said "I love you!" It was just you and I. Thank you.';
    const letter = makeTimedLetter([{text:script,start:1,end:9}], [], 10);
    expect(letter.map(g=>g.map(w=>w.text).join(" "))).toEqual([
      "Dr. Smith helped me.", 'You said "I love you!"', "It was just you and I.", "Thank you."]);
  });

  it("does not fracture long sentences merely because they exceed a word-count threshold", () => {
    const long = "You " + Array(40).fill("really").join(" ") + " inspire me.";
    const letter = makeTimedLetter([{text:long,start:0,end:24}, {text:"Thank you.",start:24,end:25}], [], 25);
    expect(letter.map(g=>g.map(w=>w.text).join(" "))).toEqual([long,"Thank you."]);
  });

  it("splits older saved scripts into sentences without repeating a speaker or retiming words", () => {
    const letter = makeTimedLetter([], ["One sentence. Another sentence!", "Next voice."], 6,
      ["first","second"], [4], ["Alex","Hannah"]);
    expect(letter.map(g=>g.map(w=>w.text).join(" "))).toEqual(["One sentence.","Another sentence!","Next voice."]);
    expect(letter.map(g=>g[0]?.speakerName)).toEqual(["Alex", undefined, "Hannah"]);
    expect(letter[1]?.[0]?.start).toBe(2);
    expect(letter[2]?.[0]?.start).toBe(4);
  });

  it("labels each identifiable voice turn only once, including equal display names", () => {
    const script = ["One sentence.", "Same speaker again.", "New voice.", "First speaker returns."];
    const names = ["Alex", "Alex", "Alex", "Alex"];
    const ids = ["first", "first", "second", "first"];
    const captioned = makeTimedLetter([{text:script.join(" "),start:1,end:9}], script, 10, ids, [], names);
    expect(captioned.map(p => p[0]?.speakerName)).toEqual(["Alex", undefined, "Alex", "Alex"]);
    const fallback = makeTimedLetter([], script, 10, ids, [5,7], names);
    expect(fallback.map(p => p[0]?.speakerName)).toEqual(["Alex", undefined, "Alex", "Alex"]);
    expect(fallback[2]?.[0]?.start).toBe(5);
    expect(fallback[3]?.[0]?.start).toBe(7);
  });

  it("aligns old recordings to the script despite inserted or omitted words", () => {
    const script = ["You mean so much to me.", "Thank you for being here.", "We love you."];
    const captions = [{ text: "You really mean much to me. Thank you for being here.", start: 0, end: 4 },
      { text: "We love you.", start: 4, end: 5.5 }];
    const groups = makeTimedLetter(captions, script, 6, ["a","b","a"]);
    expect(groups.map(g=>g.map(w=>w.text).join(" "))).toEqual([
      "You really mean much to me.", "Thank you for being here.", "We love you."]);
  });

  it("uses actual recording handoffs when the transcript differs from the script", () => {
    const captions = [{ text: "We love you", start: .5, end: 2 },
      { text: "Thank you for everything", start: 5, end: 7 }];
    const groups = makeTimedLetter(captions, ["Different first script.", "Different second script."], 8, ["a","b"], [4.8]);
    expect(groups.map(g=>g.map(w=>w.text).join(" "))).toEqual(["We love you","Thank you for everything"]);
    expect(groups[1]?.[0]?.start).toBe(5);
    const withoutCaptions = makeTimedLetter([], ["A short part.", "A much longer second part."], 10, ["a","b"], [6.3]);
    expect(withoutCaptions[1]?.[0]?.start).toBeCloseTo(6.3);
  });

  it("interpolates the reveal smoothly without overshooting the spoken word's timing", () => {
    const word = { text: "Love", start: 1, end: 1.2 };
    expect(letterWordRevealAtTime(word, .99)).toBe(0);
    expect(letterWordRevealAtTime(word, 1.05)).toBeCloseTo(.25);
    expect(letterWordRevealAtTime(word, 1.1)).toBeCloseTo(.5);
    expect(letterWordRevealAtTime(word, 1.2)).toBe(1);
    expect(letterWordRevealAtTime(word, 2)).toBe(1);
  });
  it("paces words inside the original caption intervals and preserves silence", () => {
    const letter = makeTimedLetter(cues, [first, second], 30);
    const text = (time: number) => letterAtTime(letter, time).flat().map(word => word.text).join(" ");
    expect(text(0)).toBe("");
    expect(text(2)).toMatch(/^Trevor, you/);
    expect(text(2)).not.toContain("life.");
    expect(text(5)).toBe(first);
    expect(text(7.9)).toBe(first);
    expect(text(9)).toContain(first + " I will");
    expect(text(20)).toBe(first + " " + second);
    expect(text(0)).toBe(""); // backward seek removes the unwritten words
  });

  it("preserves complete sentences when older Keeps have no timed captions", () => {
    const letter = makeTimedLetter([], ["A short line.", "A second, longer line with love."], 12);
    expect(letter).toHaveLength(2);
    expect(letterAtTime(letter, 0).flat().map(word => word.text)).toEqual(["A"]);
    expect(letterAtTime(letter, 12).flat().map(word => word.text).join(" ")).toBe("A short line. A second, longer line with love.");
    expect(letterAtTime(letter, 0, true)).toEqual(letter);
    expect(makeTimedLetter([], [], 12)).toEqual([]);
  });
});

describe("Hear your Keep sentence layout and handwritten closing", () => {
  it("does not split a long sentence at any cue or word-count boundary", () => {
    const opening = Array.from({length: 38}, (_, i) => `word${i}`).join(" ");
    const firstHalf = opening + " Your warm heart and welcoming nature are true";
    const secondHalf = "gifts and I've always felt embraced by your intentionality and grace.";
    const next = "I love you.";
    const groups = makeTimedLetter([
      {text: firstHalf, start: 0, end: 20},
      {text: secondHalf, start: 20, end: 25},
      {text: next, start: 25, end: 27},
    ], [firstHalf + " " + secondHalf + " " + next], 28);
    expect(groups.map(group => group.map(word => word.text).join(" "))).toEqual([firstHalf + " " + secondHalf, next]);
    expect(groups[0]?.[47]?.start).toBeGreaterThanOrEqual(20);
    expect(groups[1]?.[0]?.start).toBe(25);
  });

  it("recovers real sentence breaks from the saved script when captions omit punctuation", () => {
    const groups = makeTimedLetter([
      {text:"Dr Smith showed us so much",start:0,end:3},
      {text:"kindness We love you",start:3,end:6},
    ], ["Dr. Smith showed us so much kindness. We love you."], 7);
    expect(groups.map(group => group.map(word => word.text).join(" "))).toEqual([
      "Dr Smith showed us so much kindness", "We love you",
    ]);
    const fallback = makeTimedLetter([], ["Your warm heart and welcoming nature are true", "gifts. We love you."], 10);
    expect(fallback.map(group => group.map(w=>w.text).join(" "))).toEqual([
      "Your warm heart and welcoming nature are true gifts.", "We love you.",
    ]);
  });

  it("writes the actual sender attribution and holds the original music until one second after the writing", async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const mix = {
      context: {} as AudioContext, play: vi.fn(async () => {}), pause: vi.fn(async () => {}), stop: vi.fn(async () => {}),
      setLevels: vi.fn(), setTrackMutes: vi.fn(), setVoiceTone: vi.fn(), setMuted: vi.fn(),
      restartMusic: vi.fn(), setNarrationDuration: vi.fn(), seekNarration: vi.fn(),
    };
    const createMix = vi.spyOn(keepAudio, "createKeepVoiceMix").mockReturnValue(mix);
    const {container} = render(<KeepRecipientExperience {...props} captionCues={[]} from="Alex & Kristen & Chad" creatorPreview initialExperience="listen" />);
    const names = "Alex, Kristen and Chad";
    expect(hearSignature("Alex & Kristen & Chad")).toBe(names);
    const writeMs = hearSignatureWritingSeconds(names) * 1000;
    expect(createMix.mock.calls[0]?.[9]).toBeCloseTo(writeMs/1000 + 1);
    expect(container.querySelector(".keep-living-letter__signature")).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", {name:"Play narration"})); });
    await act(async () => { await vi.advanceTimersByTimeAsync(keepAudio.KEEP_MUSIC_LEAD_SECONDS * 1000); });
    fireEvent.ended(container.querySelector("audio")!);
    expect(container.querySelector(".keep-living-letter__signature")).toHaveTextContent("With love,Alex, Kristen and Chad");
    const ink = Array.from(container.querySelectorAll<HTMLElement>(".keep-living-letter__signature-ink"));
    expect(ink.length).toBeGreaterThan(2);
    expect(ink.at(-1)!.style.visibility).toBe("hidden");
    await act(async () => { await vi.advanceTimersByTimeAsync(writeMs + 20); });
    expect(ink.every(word => word.style.clipPath === "none" && word.style.visibility !== "hidden")).toBe(true);
    expect(screen.queryByRole("button", {name:"Back to experiences"})).not.toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(979); });
    expect(mix.pause).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", {name:"Back to experiences"})).not.toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(2); });
    expect(mix.pause).toHaveBeenCalledOnce();
    const returnButton = screen.getByRole("button", {name:"Back to experiences"});
    expect(returnButton).toBeInTheDocument();
    expect(returnButton.closest(".keep-living-letter__return-slot")?.previousElementSibling).toBe(container.querySelector(".keep-living-letter__signature"));
    fireEvent.click(returnButton);
    expect(mix.stop).toHaveBeenCalledOnce();
  });

  it("starts the signature promptly during confirmed trailing narration silence, without masking settled strokes", async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const endingCues = [{text: "Happy birthday Hannah.", start: 24, end: 28}];
    const names = "Alex, Kristen and Chad";
    const writeSeconds = hearSignatureWritingSeconds(names);
    const tail = writeSeconds - 2 + HEAR_SIGNATURE_HOLD_SECONDS;
    const mix = {
      context: {} as AudioContext, play: vi.fn(async () => {}), pause: vi.fn(async () => {}), stop: vi.fn(async () => {}),
      setLevels: vi.fn(), setTrackMutes: vi.fn(), setVoiceTone: vi.fn(), setMuted: vi.fn(),
      restartMusic: vi.fn(), setNarrationDuration: vi.fn(), seekNarration: vi.fn(),
    };
    const createMix = vi.spyOn(keepAudio, "createKeepVoiceMix").mockReturnValue(mix);
    const {container} = render(<KeepRecipientExperience {...props} captionCues={endingCues}
      messageParagraphs={["Happy birthday Hannah."]} from="Alex & Kristen & Chad" creatorPreview initialExperience="listen" />);
    expect(createMix.mock.calls[0]?.[9]).toBeCloseTo(tail);
    await act(async () => { fireEvent.click(screen.getByRole("button", {name:"Play narration"})); });
    await act(async () => { await vi.advanceTimersByTimeAsync(keepAudio.KEEP_MUSIC_LEAD_SECONDS * 1000); });
    const audio = container.querySelector("audio")!;
    const seek = (seconds: number) => { audio.currentTime = seconds; fireEvent.timeUpdate(audio); };
    seek(27.999);
    expect(container.querySelector(".keep-living-letter__signature")).not.toBeInTheDocument();
    seek(28);
    const signature = container.querySelector(".keep-living-letter__signature");
    expect(signature).toBeInTheDocument();
    expect(mix.pause).not.toHaveBeenCalled();
    const withWord = signature!.querySelector<HTMLElement>(".keep-living-letter__signature-ink")!;
    expect(withWord.style.visibility).toBe("hidden");
    seek(28.25);
    const startedClip = withWord.style.clipPath;
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(withWord.style.clipPath).toBe(startedClip);
    seek(29.5);
    expect(withWord.style.clipPath).toBe("none");
    seek(30);
    fireEvent.ended(audio);
    await act(async () => { await vi.advanceTimersByTimeAsync(Math.round((writeSeconds - 2) * 1000) + 20); });
    const ink = Array.from(signature!.querySelectorAll<HTMLElement>(".keep-living-letter__signature-ink"));
    for (const word of ink.filter(w => /d$/.test(w.textContent ?? ""))) {
      expect(word.style.clipPath).toBe("none");
      expect(word.style.visibility).not.toBe("hidden");
    }
    expect(screen.queryByRole("button", {name:"Back to experiences"})).not.toBeInTheDocument();
    expect(mix.pause).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(979); });
    expect(screen.queryByRole("button", {name:"Back to experiences"})).not.toBeInTheDocument();
    expect(mix.pause).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2); });
    expect(screen.getByRole("button", {name:"Back to experiences"})).toBeInTheDocument();
    expect(mix.pause).toHaveBeenCalledOnce();
  });

  it("shows the return exactly one second after the ink finishes during a longer silent tail, without stopping the score", async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const mix = {
      context: {} as AudioContext, play: vi.fn(async () => {}), pause: vi.fn(async () => {}), stop: vi.fn(async () => {}),
      setLevels: vi.fn(), setTrackMutes: vi.fn(), setVoiceTone: vi.fn(), setMuted: vi.fn(),
      restartMusic: vi.fn(), setNarrationDuration: vi.fn(), seekNarration: vi.fn(),
    };
    const createMix = vi.spyOn(keepAudio, "createKeepVoiceMix").mockReturnValue(mix);
    const names = "Alex, Kristen and Chad";
    const writeSeconds = hearSignatureWritingSeconds(names);
    const {container} = render(<KeepRecipientExperience {...props} captionCues={[{text:"Happy birthday Hannah.",start:22,end:25}]}
      messageParagraphs={["Happy birthday Hannah."]} from="Alex & Kristen & Chad" creatorPreview initialExperience="listen" />);
    expect(createMix.mock.calls[0]?.[9]).toBe(1);
    await act(async () => { fireEvent.click(screen.getByRole("button", {name:"Play narration"})); });
    await act(async () => { await vi.advanceTimersByTimeAsync(keepAudio.KEEP_MUSIC_LEAD_SECONDS * 1000); });
    const audio = container.querySelector("audio")!;
    const at = (t: number) => { audio.currentTime = t; fireEvent.timeUpdate(audio); };
    at(24.999);
    expect(container.querySelector(".keep-living-letter__signature")).not.toBeInTheDocument();
    at(25);
    expect(container.querySelector(".keep-living-letter__signature")).toBeInTheDocument();
    at(25 + writeSeconds);
    const ink = Array.from(container.querySelectorAll<HTMLElement>(".keep-living-letter__signature-ink"));
    expect(ink.every(word => word.style.clipPath === "none")).toBe(true);
    expect(screen.queryByRole("button", {name:"Back to experiences"})).not.toBeInTheDocument();
    at(25 + writeSeconds + .999);
    expect(screen.queryByRole("button", {name:"Back to experiences"})).not.toBeInTheDocument();
    at(25 + writeSeconds + 1);
    expect(mix.play).toHaveBeenCalledOnce();
    expect(mix.pause).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", {name:"Pause narration"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name:"Back to experiences"}));
    expect(mix.stop).toHaveBeenCalledOnce();
  });

  it("waits for narration completion if there is no trustworthy final caption timing", () => {
    expect(hearSignatureStartSeconds([], 30)).toBe(30);
    expect(hearSignatureStartSeconds([[{text:"Incomplete",start:8,end:9}]], 30)).toBe(30);
    expect(hearSignatureStartSeconds([[{text:"Hannah.",start:27.7,end:28}]], 30)).toBe(28);
    expect(hearSignatureStartSeconds([[{text:"Hannah.",start:29.7,end:30}]], 30)).toBe(30);
    expect(hearSignatureStartSeconds([[{text:"Hannah.",start:26,end:26.5}]], 30)).toBe(26.5);
    const ending = [[{text:"Happy",start:20,end:20.2},{text:"birthday",start:20.2,end:20.6},{text:"Hannah.",start:20.6,end:21}]];
    expect(hearSignatureStartSeconds(ending, 30, ["Happy birthday Hannah!"])).toBe(21);
    expect(hearSignatureStartSeconds(ending, 30, ["Happy birthday Hannah! We love you."])).toBe(30);
  });
});
