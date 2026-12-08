import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { newProject, type KeepProject } from "@/lib/keep-project";
import {
  checkEditorQuality,
  browserQualityProbes,
  measureQualityAudio,
  repairEditorQuality,
  type QualityProbes,
} from "@/lib/keep-editor-quality";
import { KeepEditorQualityDialog } from "@/components/keep-editor-quality-dialog";

const fixture = (): KeepProject => ({
  ...newProject(),
  active: true,
  publicationId: "qa",
  stage: "editor",
  messageParagraphs: ["Thank you for everything you have done for me."],
  finalVoiceRecording: { audioId: "voice", audioUrl: "blob:voice", durationSec: 12, demo: false },
  memories: [
    {
      id: "photo",
      kind: "image",
      source: "upload",
      url: "blob:photo",
      displayDurationSec: 12,
      zoom: 1.12,
    },
  ],
  captionCues: [
    { text: "Thank you for everything", start: 0, end: 3 },
    { text: "you have done for me.", start: 3, end: 5 },
  ],
  captionStyle: "Clean",
});
const probes: QualityProbes = {
  media: async () => ({ width: 1080, height: 1920 }),
  audio: async (_url, _signal, mood) => ({
    duration: mood ? 180 : 12,
    rms: mood ? 0.04 : 0.2,
    quietRms: 0.1,
    clipped: false,
  }),
};
const scan = (project: KeepProject, custom: Partial<QualityProbes> = {}, extra = {}) => {
  const onStep = vi.fn();
  return checkEditorQuality(project, {
    signal: new AbortController().signal,
    onStep,
    probes: { ...probes, ...custom },
    ...extra,
  }).then((issues) => ({ issues, onStep }));
};

describe("editor final quality scan", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("completes all five actual checks without changing an authored Keep", async () => {
    const project = fixture(),
      original = JSON.stringify(project);
    const { issues, onStep } = await scan(project);
    expect(issues).toEqual([]);
    expect(onStep.mock.calls.flat()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(JSON.stringify(project)).toBe(original);
  });
  it("detects missing media, caption timing, invalid framing, missing music, and uncombined voices", async () => {
    const project = fixture();
    project.memories[0] = { ...project.memories[0]!, url: "", zoom: 4 };
    project.captionTimingEstimated = true;
    project.musicMood = "Missing song";
    const { issues } = await scan(project, {}, { groupValid: false });
    expect(issues.map((i) => i.id)).toEqual(
      expect.arrayContaining([
        "unreadable",
        "caption-sync",
        "framing",
        "music-read",
        "group-voice",
      ]),
    );
    expect(issues.find((i) => i.id === "unreadable")).toMatchObject({
      blocking: true,
      fix: "restore",
      momentId: "photo",
    });
  });
  it("flags an omitted displayed opening or middle phrase even when the original word timing remains", async () => {
    const project = fixture();
    project.finalVoiceRecording!.durationSec = 22;
    project.messageParagraphs = [
      "I always want you to know how much you mean to me. Thank you for being there.",
    ];
    project.captionWords = project.messageParagraphs[0]!.split(" ").map((word, index) => ({
      word,
      start: index,
      end: index + 0.8,
    }));
    project.captionCues = [
      { text: "how much you mean to me.", start: 6, end: 12 },
      { text: "Thank you for being there.", start: 12, end: 17 },
    ];
    const { issues } = await scan(project, {
      audio: async (_url, _signal, mood) => ({
        duration: mood ? 180 : 22,
        rms: 0.1,
        quietRms: 0.05,
        clipped: false,
      }),
    });
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "caption-sync", fix: "captions", blocking: true }),
      ]),
    );
  });
  it("does not confuse intentionally hidden captions, muted music, or excluded extra uploads with an error", async () => {
    const project = fixture();
    project.captionStyle = "None";
    project.captionCues = [];
    project.captionTimingEstimated = true;
    project.audioMix = {
      voiceMuted: true,
      musicMuted: true,
      ducking: true,
      fadeIn: 2.5,
      fadeOut: 3,
    };
    project.selfieBaseMedia = [
      { id: "extra", kind: "image", source: "upload", url: "", excludedFromAutoFilm: true },
    ];
    const audio = vi.fn(probes.audio);
    const { issues } = await scan(project, { audio });
    expect(issues).toEqual([]);
    expect(audio).toHaveBeenCalledTimes(1);
  });
  it("reports soft images, clipping and potentially overpowering music as suggestions, not false proof of a broken film", async () => {
    const { issues } = await scan(fixture(), {
      media: async () => ({ width: 180, height: 240 }),
      audio: async (_u, _s, mood) => ({
        duration: mood ? 180 : 12,
        rms: mood ? 0.8 : 0.03,
        quietRms: 0.015,
        clipped: !mood,
      }),
    });
    expect(issues.map((i) => i.id)).toEqual(
      expect.arrayContaining(["resolution", "voice-clipping", "voice-quiet", "balance"]),
    );
    expect(issues.every((i) => !i.blocking)).toBe(true);
  });
  it("preserves valid authored values and original sources when fixing settings", () => {
    const p = fixture();
    p.memories[0]!.focusX = -10;
    p.selfieBaseMedia = p.memories;
    p.audioMix = {
      voiceMuted: false,
      musicMuted: false,
      ducking: false,
      fadeIn: 2.5,
      fadeOut: 3,
      voiceTone: "warm",
    };
    const fixed = repairEditorQuality(repairEditorQuality(p, "framing"), "balance");
    expect(fixed.memories[0]).toMatchObject({
      id: "photo",
      url: "blob:photo",
      zoom: 1.12,
      focusX: 0,
    });
    expect(fixed.selfieBaseMedia?.[0]?.focusX).toBe(0);
    expect(fixed.audioMix).toMatchObject({ voiceTone: "warm", ducking: true });
    expect(fixed.musicMood).toBe(p.musicMood);
    expect(fixed.finalVoiceRecording).toBe(p.finalVoiceRecording);
    expect(fixed.captionCues).toBe(p.captionCues);
    expect(p.memories[0]?.focusX).toBe(-10);
  });
  it("corrects measured recording duration without touching intentional caption settings or original audio", async () => {
    const p = fixture();
    p.captionStyle = "None";
    p.finalVoiceRecording!.durationSec = 0;
    const {issues} = await scan(p);
    const issue = issues.find(i => i.id === "voice-clock")!;
    expect(issue).toMatchObject({fix:"voiceClock",measuredDuration:12,blocking:true});
    const fixed = repairEditorQuality(p,issue.fix!,issue);
    expect(fixed.finalVoiceRecording).toMatchObject({audioId:"voice",audioUrl:"blob:voice",durationSec:12});
    expect(fixed.captionStyle).toBe("None");
    expect(fixed.captionCues).toBe(p.captionCues);
    expect((await scan(fixed)).issues.find(i => i.id === "voice-clock")).toBeUndefined();
  });
  it("clamps a known video endpoint but never picks a new artistic trim", async () => {
    const p = fixture();
    p.memories = [{id:"video",source:"upload",kind:"video",url:"blob:video",videoDurationSec:10,videoStartSec:5,videoEndSec:10}];
    const probe = {media:async () => ({width:1080,height:1920,duration:9.5})};
    const issue = (await scan(p,probe)).issues.find(i => i.id === "video-metadata")!;
    expect(issue.fix).toBe("videoMetadata");
    const fixed = repairEditorQuality(p,issue.fix!,issue);
    expect(fixed.memories[0]).toMatchObject({videoStartSec:5,videoEndSec:9.5,videoDurationSec:9.5,url:"blob:video"});
    expect((await scan(fixed,probe)).issues.some(i => i.id === "video-metadata" || i.id === "video-trim")).toBe(false);
    p.memories[0]!.videoStartSec = 20;
    const invalid = (await scan(p,probe)).issues.find(i => i.id === "video-trim");
    expect(invalid).toBeDefined();
    expect(invalid?.fix).toBeUndefined();
  });
  it("uses measured audio balance and never unmutes an intentional mute", async () => {
    const p = fixture();
    p.voiceVolume = 60;
    p.musicVolume = 80;
    const custom = {audio: async (_u:string,_s:AbortSignal,mood?:string) => ({
      duration: mood ? 180 : 12, rms: mood ? .8 : .05, quietRms: .04, clipped:false,
    })};
    const issue = (await scan(p,custom)).issues.find(i => i.id === "balance")!;
    expect(issue.measuredVolume).toBeLessThan(25);
    const fixed = repairEditorQuality(p,issue.fix!,issue);
    expect(fixed.musicMood).toBe(p.musicMood);
    expect((await scan(fixed,custom)).issues.find(i => i.id === "balance")).toBeUndefined();
    fixed.audioMix = {...fixed.audioMix!, musicMuted:true};
    expect((await scan(fixed,custom)).issues.find(i => i.id === "balance")).toBeUndefined();
  });
  it("reconstructs missing captions from complete original timed words", async () => {
    const p = fixture();
    p.captionWords = p.messageParagraphs[0]!.split(" ").map((word,i) => ({word,start:i*.5,end:(i+1)*.5}));
    p.captionCues = [];
    const issue = (await scan(p)).issues.find(i => i.id === "caption-sync")!;
    expect(issue.fix).toBe("captionRestore");
    const fixed = repairEditorQuality(p,issue.fix!,issue);
    expect(fixed.captionWords).toBe(p.captionWords);
    expect(fixed.captionCues.map(c => c.text).join(" ")).toBe(p.messageParagraphs[0]);
    expect((await scan(fixed)).issues.find(i => i.id === "caption-sync")).toBeUndefined();
  });
  it("measures quiet later audio, silence and clipping from decoded samples", () => {
    const data = new Float32Array(8000 * 4);
    data.fill(0.2, 0, 8000);
    data.fill(0.015, 8000, 16000);
    data.fill(0.99, 24000);
    const stats = measureQualityAudio({
      duration: 4,
      sampleRate: 8000,
      numberOfChannels: 1,
      getChannelData: () => data,
    });
    expect(stats.clipped).toBe(true);
    expect(stats.quietRms).toBeCloseTo(0.015);
    const silent = measureQualityAudio({
      duration: 1,
      sampleRate: 8000,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(8000),
    });
    expect(silent.rms).toBe(0);
  });
  it("shows a repair, re-checks updated settings, and waits for explicit approval", async () => {
    vi.spyOn(browserQualityProbes, "media").mockImplementation(probes.media);
    vi.spyOn(browserQualityProbes, "audio").mockImplementation(probes.audio);
    const initial = fixture();
    initial.visualStyle = "Unknown";
    const onContinue = vi.fn();
    function Flow() {
      const [p, setP] = useState(initial);
      return (
        <KeepEditorQualityDialog
          getProject={() => p}
          captionFailed={false}
          groupValid
          onClose={() => {}}
          onReview={() => {}}
          onContinue={onContinue}
          onFix={async (issue) => {
            setP((old) => repairEditorQuality(old, issue.fix!));
            return true;
          }}
        />
      );
    }
    render(<Flow />);
    expect(screen.getByRole("progressbar", { name: "Checking your Keep" })).toBeInTheDocument();
    const issue = await screen.findByText(
      "An older visual setting is unavailable",
      {},
      { timeout: 3000 },
    );
    expect(onContinue).not.toHaveBeenCalled();
    fireEvent.click(
      within(issue.closest("section")!).getByRole("button", { name: "Fix this for me" }),
    );
    const approve = await screen.findByRole(
      "button",
      { name: "Save changes & continue" },
      { timeout: 3000 },
    );
    expect(onContinue).not.toHaveBeenCalled();
    fireEvent.click(approve);
    expect(onContinue).toHaveBeenCalledOnce();
  });
  it("does not enable continuing with a missing file and offers retry and targeted review", async () => {
    vi.spyOn(browserQualityProbes, "media").mockRejectedValue(new Error("Missing file"));
    vi.spyOn(browserQualityProbes, "audio").mockImplementation(probes.audio);
    const project = fixture(),
      onReview = vi.fn(),
      onContinue = vi.fn();
    render(
      <KeepEditorQualityDialog
        getProject={() => project}
        captionFailed={false}
        groupValid
        onClose={() => {}}
        onReview={onReview}
        onContinue={onContinue}
        onFix={async () => false}
      />,
    );
    const review = await screen.findByRole("button", { name: "Review photos" }, { timeout: 3000 });
    expect(screen.getByRole("button", { name: "Continue to final touches" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
    fireEvent.click(review);
    expect(onReview).toHaveBeenCalledWith(
      expect.objectContaining({ id: "unreadable", momentId: "photo" }),
    );
    expect(onContinue).not.toHaveBeenCalled();
  });
});

describe("mobile voice quality recovery", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("uses the playable voice URL without requiring a separate IndexedDB copy", async () => {
    const buffer = {
      duration: 12,
      sampleRate: 8000,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(8000).fill(0.2),
    };
    const decodeAudioData = vi.fn().mockResolvedValue(buffer);
    vi.stubGlobal(
      "OfflineAudioContext",
      class {
        decodeAudioData = decodeAudioData;
      },
    );
    const bytes = new ArrayBuffer(16);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => ({ arrayBuffer: async () => bytes }),
      }),
    );
    const result = await browserQualityProbes.audio(
      "blob:voice",
      new AbortController().signal,
      undefined,
      "voice",
    );
    expect(decodeAudioData).toHaveBeenCalledWith(bytes);
    expect(result).toMatchObject({ duration: 12, clipped: false });
    expect(result.levelsUnverified).toBeUndefined();
  });

  it("keeps native playback available when the Web Audio decoder rejects a valid recording", async () => {
    vi.stubGlobal(
      "OfflineAudioContext",
      class {
        decodeAudioData = vi.fn().mockRejectedValue(new Error("Unsupported decode"));
      },
    );
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue({
          ok: true,
          blob: async () => ({ arrayBuffer: async () => new ArrayBuffer(16) }),
        }),
    );
    vi.spyOn(HTMLMediaElement.prototype, "duration", "get").mockReturnValue(12);
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(function (
      this: HTMLMediaElement,
    ) {
      if (this.getAttribute("src")) queueMicrotask(() => this.dispatchEvent(new Event("canplay")));
    });
    const result = await browserQualityProbes.audio(
      "blob:voice",
      new AbortController().signal,
      undefined,
      "voice",
    );
    expect(result).toMatchObject({ duration: 12, levelsUnverified: true });
    const { issues } = await scan(fixture(), {
      audio: async (url, signal, mood) => (mood ? probes.audio(url, signal, mood) : result),
    });
    expect(issues).toEqual([]);
    const { issues: diagnosticIssues } = await scan(fixture(), {
      audio: async (url, signal, mood) => (mood ? probes.audio(url, signal, mood) : result),
    }, { reportUnverifiedVoiceLevels: true });
    expect(diagnosticIssues).toEqual([expect.objectContaining({ id: "voice-analysis" })]);
    const wrongClock = fixture();
    wrongClock.finalVoiceRecording!.durationSec = 8;
    expect((await scan(wrongClock, {
      audio: async (url, signal, mood) => (mood ? probes.audio(url, signal, mood) : result),
    })).issues).toContainEqual(expect.objectContaining({ id: "voice-clock", blocking: true }));
  });

  it("opens final touches automatically for Crew's playable voice without a level analysis warning", async () => {
    vi.spyOn(browserQualityProbes, "media").mockImplementation(probes.media);
    vi.spyOn(browserQualityProbes, "audio").mockImplementation(async (url, signal, mood) =>
      mood ? probes.audio(url, signal, mood) : { duration: 90, rms: 0, quietRms: 0, clipped: false, levelsUnverified: true });
    const project = fixture();
    project.finalVoiceRecording!.durationSec = 90;
    project.captionStyle = "None";
    const onContinue = vi.fn();
    function Flow() {
      const [ready, setReady] = useState(false);
      return ready ? <h1>Final touches</h1> : <KeepEditorQualityDialog
        getProject={() => project} captionFailed={false} groupValid onClose={() => {}}
        onReview={() => {}} onContinue={() => { onContinue(); setReady(true); }} onFix={async () => false} />;
    }
    render(<Flow />);
    expect(await screen.findByRole("heading", { name: "Final touches" }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByText("Your voice is available")).not.toBeInTheDocument();
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("explains a temporarily blocked continuation and retries without changing the recording", async () => {
    vi.spyOn(browserQualityProbes, "media").mockImplementation(probes.media);
    vi.spyOn(browserQualityProbes, "audio").mockImplementation(probes.audio);
    const project = fixture();
    const onContinue = vi.fn().mockReturnValueOnce("Captions are still syncing. Wait for them to finish, then continue.").mockReturnValue(undefined);
    render(<KeepEditorQualityDialog getProject={() => project} captionFailed={false} groupValid
      onClose={() => {}} onReview={() => {}} onContinue={onContinue} onFix={async () => false} />);
    expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent("Captions are still syncing");
    expect(onContinue).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Continue to final touches" }));
    expect(onContinue).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(project.finalVoiceRecording?.audioId).toBe("voice");
  });

  it("allows an optional measured voice suggestion to be skipped and uses a premium accessible player", async () => {
    vi.spyOn(browserQualityProbes, "media").mockImplementation(probes.media);
    vi.spyOn(browserQualityProbes, "audio").mockImplementation(async (url, signal, mood) =>
      mood ? probes.audio(url, signal, mood) : { duration: 12, rms: 0.2, quietRms: 0.1, clipped: true });
    const project = fixture();
    const onContinue = vi.fn();
    render(<KeepEditorQualityDialog getProject={() => project} captionFailed={false} groupValid
      onClose={() => {}} onReview={() => {}} onContinue={onContinue} onFix={async () => false} />);
    const player = await screen.findByRole("region", { name: "Your saved voice" }, { timeout: 3000 });
    expect(player).toHaveClass("keep-answer-player--quality");
    expect(within(player).getByRole("button", { name: "Play saved voice" })).toBeEnabled();
    expect(within(player).getByRole("slider", { name: "Saved voice playback position" })).toHaveAttribute("max", "12");
    expect(player.querySelector("audio")).not.toHaveAttribute("controls");
    fireEvent.click(screen.getByRole("button", { name: "Continue to final touches" }));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("allows confirmation only after real playback when automated checks are inconclusive", async () => {
    vi.spyOn(browserQualityProbes, "media").mockImplementation(probes.media);
    vi.spyOn(browserQualityProbes, "audio").mockImplementation(async (url, signal, mood) => {
      if (mood) return probes.audio(url, signal, mood);
      throw new Error("Browser cannot inspect audio");
    });
    const project = fixture(),
      onContinue = vi.fn();
    render(
      <KeepEditorQualityDialog
        getProject={() => project}
        captionFailed={false}
        groupValid
        onClose={() => {}}
        onReview={() => {}}
        onContinue={onContinue}
        onFix={async () => false}
      />,
    );
    const acknowledge = await screen.findByRole(
      "button",
      { name: "I listened — my voice sounds good" },
      { timeout: 3000 },
    );
    const continueButton = screen.getByRole("button", { name: "Continue to final touches" });
    expect(acknowledge).toBeDisabled();
    expect(continueButton).toBeDisabled();
    const audio = screen.getByLabelText("Listen to your saved voice") as HTMLAudioElement;
    Object.defineProperties(audio, {
      paused: { value: false },
      duration: { value: 12 },
      currentTime: { value: 0.5 },
    });
    fireEvent.timeUpdate(audio);
    expect(acknowledge).toBeEnabled();
    fireEvent.click(acknowledge);
    expect(continueButton).toBeEnabled();
    fireEvent.click(continueButton);
    expect(onContinue).toHaveBeenCalledOnce();
    fireEvent.error(audio);
    expect(continueButton).toBeDisabled();
  });

  it("does not offer an override when the required original recording is absent", async () => {
    const project = fixture();
    project.finalVoiceRecording = null;
    const { issues } = await scan(project);
    expect(issues).toContainEqual(expect.objectContaining({ id: "voice-missing", blocking: true }));
    expect(issues.some((i) => i.id === "voice-analysis" || i.id === "voice-read")).toBe(false);
  });
});
