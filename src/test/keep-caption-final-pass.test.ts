import { describe, expect, it } from "vitest";
import { groupTimedWords, needsFinalCaptionAlignment } from "@/lib/keep-caption-timing";

describe("final caption check before entering the editor", () => {
  const voice = { audioId: "fictional-take", durationSec: 2 };
  const words = [{ word: "Thank", start: .2, end: .4 }, { word: "you", start: .45, end: .72 }];
  const base = { captionStyle: "Minimal", captionCues: groupTimedWords(words), captionWords: words, finalVoiceRecording: voice };
  it("repairs missing and estimated automatic timing", () => {
    expect(needsFinalCaptionAlignment({ ...base, captionCues: [] })).toBe(true);
    expect(needsFinalCaptionAlignment({ ...base, captionTimingEstimated: true })).toBe(true);
  });
  it("does not reprocess validated cues, disabled captions or demo audio", () => {
    expect(needsFinalCaptionAlignment(base)).toBe(false);
    expect(needsFinalCaptionAlignment({ ...base, captionStyle: "None", captionCues: [] })).toBe(false);
    expect(needsFinalCaptionAlignment({ ...base, captionCues: [], finalVoiceRecording: { ...voice, demo: true } })).toBe(false);
  });
  it("never replaces a caption edited by the creator", () => {
    expect(needsFinalCaptionAlignment({ ...base, captionTimingEstimated: true, captionCues: base.captionCues.map(c => ({ ...c, text: "Thank you, always." })) })).toBe(false);
  });
});
