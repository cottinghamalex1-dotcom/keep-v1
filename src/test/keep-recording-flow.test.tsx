import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepSelfieBackup } from "@/components/keep-selfie-backup";
import { KeepMomentsUploader } from "@/components/keep-moments-uploader";
import { hasSavedVoice, nextAfterMessage, nextAfterMedia, nextAfterVoice, resumeKeepRecordingFlow } from "@/lib/keep-recording-flow";
import { newProject, type KeepProject } from "@/lib/keep-project";

const photo = { id: "photo", kind: "image" as const, source: "upload" as const, url: "/photo.jpg" };
const voice = { audioId: "voice", audioUrl: "/voice.webm", durationSec: 60, demo: false };
const draft = (patch: Partial<KeepProject> = {}): KeepProject => ({ ...newProject(), active: true, messageParagraphs: ["Happy birthday!"], ...patch });

afterEach(cleanup);

describe("Photo-first recording flow", () => {
  it("collects photos after the script before the first solo or in-person group take", () => {
    expect(nextAfterMessage(draft(), false)).toBe("memories");
    expect(nextAfterMessage(draft({ voiceMode: "together" }), false)).toBe("memories");
  });
  it("only offers the backup with zero uploaded moments for solo and together", () => {
    for (const project of [draft(), draft({voiceMode: "together"})]) {
      expect(nextAfterMedia(project, 0)).toBe("offerSelfie");
      for (const count of [1, 5, 12, 30]) expect(nextAfterMedia(project, count)).toBe("recordPrep");
    }
  });
  it("does not ask to record again when someone already has a narration", () => {
    const recorded = draft({ finalVoiceRecording: voice, memories: [photo] });
    expect(nextAfterMedia(recorded, 0)).toBe("storyStyle");
    expect(nextAfterVoice(recorded)).toBe("memories");
    expect(nextAfterVoice({ ...recorded, recordingVisualMode: "photos" })).toBe("storyStyle");
    expect(nextAfterVoice({ ...recorded, recordingVisualMode: "selfie" })).toBe("storyStyle");
  });
  it("preserves editing and remote collaboration", () => {
    expect(nextAfterMessage(draft(), true)).toBe("recordPrep");
    const remote = draft({ voiceMode: "together", voiceRecordingLocation: "remote" });
    expect(nextAfterMessage(remote, false)).toBe("remoteInvite");
    expect(nextAfterMedia(remote, 0)).toBe("storyStyle");
  });
  it("skips the duplicate media and framing steps after combining remote voices", () => {
    const framedPhoto = { ...photo, remoteMediaId: "shared-photo", focusX: 72, focusY: 35, zoom: 1.22 };
    const shared = draft({
      voiceMode: "together", voiceRecordingLocation: "remote", collaborativeCreative: true,
      stage: "recorded", finalVoiceRecording: voice, memories: [framedPhoto], selfieBaseMedia: [framedPhoto],
    });
    expect(nextAfterVoice(shared)).toBe("storyStyle");
    // No extra upload is required even when contributors intentionally shared no photos.
    expect(nextAfterVoice({ ...shared, memories: [], selfieBaseMedia: [] })).toBe("storyStyle");
    // The same handoff applies to remote groups that wrote a single shared script.
    expect(nextAfterVoice({ ...shared, collaborativeCreative: false })).toBe("storyStyle");
    expect(shared.memories).toEqual([framedPhoto]);
    expect(shared.selfieBaseMedia).toEqual([framedPhoto]);
  });
  it("recovers saved remote drafts stuck in the redundant media flow without skipping explicit edits", () => {
    const shared = draft({
      voiceMode: "together", voiceRecordingLocation: "remote", collaborativeCreative: true,
      finalVoiceRecording: voice, memories: [photo],
    });
    expect(resumeKeepRecordingFlow({ ...shared, stage: "memories" })).toBe("storyStyle");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "framing", framingReviewOrigin: "memories" })).toBe("storyStyle");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "framing" })).toBe("storyStyle");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "framing", framingReviewOrigin: "editor" })).toBe("framing");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "framing", framingReviewOrigin: "remoteInvite" })).toBe("framing");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "framing", framingReviewOrigin: "sharedMoments" })).toBe("framing");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "remoteInvite" })).toBe("remoteInvite");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "memories", finalVoiceRecording: null })).toBe("memories");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "framing", finalVoiceRecording: null })).toBe("framing");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "memories", voiceMode: "solo" })).toBe("memories");
    expect(resumeKeepRecordingFlow({ ...shared, stage: "memories", voiceRecordingLocation: "in_person" })).toBe("memories");
  });
  it("does not jump into the editor after uploading photos before recording", () => {
    expect(resumeKeepRecordingFlow(draft({ stage: "memories", memories: [photo] }))).toBe("memories");
    expect(resumeKeepRecordingFlow(draft({ stage: "framing", framingReviewIndex: 0, memories: [photo] }))).toBe("framing");
    expect(resumeKeepRecordingFlow(draft({ stage: "framing", framingReviewOrigin: "editor", memories: [photo], finalVoiceRecording: voice }))).toBe("framing");
    expect(resumeKeepRecordingFlow(draft({ stage: "message", memories: [photo] }))).toBe("message");
    expect(resumeKeepRecordingFlow(draft({ stage: "recordPrep", memories: [photo], recordingVisualMode: "selfie" }))).toBe("recordPrep");
    expect(resumeKeepRecordingFlow(draft({ stage: "record", memories: [photo], recordingVisualMode: "photos" }))).toBe("record");
    expect(resumeKeepRecordingFlow(draft({ stage: "recorded", memories: [photo], finalVoiceRecording: voice, recordingVisualMode: "photos" }))).toBe("recorded");
    expect(resumeKeepRecordingFlow(draft({ stage: "editor", memories: [photo], finalVoiceRecording: voice }))).toBe("editor");
  });
  it("moves older, not-yet-recorded drafts to photo selection but preserves saved group parts", () => {
    expect(resumeKeepRecordingFlow(draft({ stage: "record" }))).toBe("memories");
    const partial = draft({ stage: "groupRecord", voiceMode: "together", voiceParts: [{
      paragraphIndex: 0, contributorId: "one", textFingerprint: "Happy birthday!", audioId: "part", durationSec: 3,
    }] });
    expect(hasSavedVoice(partial)).toBe(true);
    expect(resumeKeepRecordingFlow(partial)).toBe("groupRecord");
    expect(nextAfterMedia(partial, 0)).toBe("recordPrep");
  });
});

describe("Optional camera backup", () => {
  it("never shows the backup once at least one photo or video has been added", () => {
    const actions = { onClose: vi.fn(), onVoice: vi.fn(), onSelfie: vi.fn() };
    const view = render(<KeepSelfieBackup open momentCount={1} {...actions} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    view.rerender(<KeepSelfieBackup open momentCount={0} {...actions} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    view.rerender(<KeepSelfieBackup open momentCount={2} {...actions} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("keeps the initial upload page free from camera choices", () => {
    const actions = { onClose: vi.fn(), onVoice: vi.fn(), onSelfie: vi.fn() };
    const upload = vi.fn();
    render(<><KeepMomentsUploader moments={[]} busy={false} onAdd={vi.fn()} onRemove={vi.fn()} onContinue={upload} continueLabel="Continue to recording" />
      <KeepSelfieBackup open={false} momentCount={0} {...actions} /></>);
    expect(screen.queryByRole("button", { name: "Record a selfie video" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue to recording" }));
    expect(upload).toHaveBeenCalledOnce();
  });
  it("offers voice first and captures face and voice as a single optional take", () => {
    const actions = { onClose: vi.fn(), onVoice: vi.fn(), onSelfie: vi.fn() };
    render(<KeepSelfieBackup open momentCount={0} {...actions} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/capturing your face and voice in the same take/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue with voice only" }));
    fireEvent.click(screen.getByRole("button", { name: "Record a selfie video" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to photos & videos" }));
    expect(actions.onVoice).toHaveBeenCalledOnce();
    expect(actions.onSelfie).toHaveBeenCalledOnce();
    expect(actions.onClose).toHaveBeenCalledOnce();
  });
});


it("opens final touches directly only for successfully restored published Keeps", () => {
  const finished = draft({ stage: "editor", publicationId: "existing-id", publicationToken: "same-link", memories: [photo], finalVoiceRecording: voice });
  expect(resumeKeepRecordingFlow(finished)).toBe("editor");
  expect(resumeKeepRecordingFlow(finished, true)).toBe("card");
  expect(resumeKeepRecordingFlow({ ...finished, publicationToken: "" }, true)).toBe("editor");
  expect(resumeKeepRecordingFlow({ ...finished, restoreIncomplete: true }, true)).toBe("editor");
});

it("opens published Keeps in the full editor regardless of their last final touches checkpoint", () => {
  const finished = draft({ publicationId: "existing-id", publicationToken: "same-link", memories: [photo], finalVoiceRecording: voice });
  for (const stage of ["card", "finalizing", "success", "editor"]) {
    expect(resumeKeepRecordingFlow({ ...finished, stage }, false, true)).toBe("editor");
  }
  const finalTouches = { ...finished, stage: "card" };
  expect(resumeKeepRecordingFlow(finalTouches)).toBe("card");
  expect(resumeKeepRecordingFlow(finalTouches, true)).toBe("card");
  expect(resumeKeepRecordingFlow({ ...finalTouches, publicationToken: undefined }, false, true)).toBe("card");
  expect(resumeKeepRecordingFlow({ ...finished, stage: "record", finalVoiceRecording: null, recordingVisualMode: "photos" }, false, true)).toBe("record");
  expect(resumeKeepRecordingFlow({ ...finalTouches, restoreIncomplete: true }, false, true)).toBe("editor");
});
