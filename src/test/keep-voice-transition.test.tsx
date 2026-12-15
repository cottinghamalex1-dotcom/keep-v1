import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepVoiceTransition } from "@/components/keep-voice-transition";

const defaults = {
  isSaving: false,
  isSyncing: false,
  hasCaptions: true,
  syncError: false,
  isDemo: false,
  isPersisted: true,
  hasRecording: true,
  returnToEditor: false,
  onContinue: vi.fn(),
  onRetry: vi.fn(),
  onRecordAgain: vi.fn(),
};

afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

describe("voice confirmation after recording", () => {
  it("replaces the playback screen with a modal and an honest saving indicator", () => {
    render(<KeepVoiceTransition {...defaults} isSaving hasCaptions={false} hasRecording={false} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Holding onto your words.")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "22");
    expect(screen.getByText("Est. 22%")).toBeInTheDocument();
    expect(screen.getByLabelText("Estimated time remaining")).toHaveTextContent(/About .* left/);
    expect(screen.queryByRole("button", { name: /Continue my Keep/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Play recording/ })).not.toBeInTheDocument();
  });

  it("keeps voice saving and caption alignment in the same popup, then allows continuing", () => {
    const { rerender } = render(<KeepVoiceTransition {...defaults} isSaving hasCaptions={false} hasRecording={false}/>);
    const dialog = screen.getByRole("dialog");
    rerender(<KeepVoiceTransition {...defaults} isSyncing hasCaptions={false}/>);
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(screen.getByText("Holding onto your words.")).toBeInTheDocument();
    expect(screen.getByText("Preparing your recording")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "35");
    expect(dialog).not.toHaveTextContent(/caption/i);
    expect(screen.queryByRole("button", { name: /Continue my Keep/ })).not.toBeInTheDocument();
    expect(defaults.onContinue).not.toHaveBeenCalled();

    rerender(<KeepVoiceTransition {...defaults}/>);
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(screen.getByText("Your voice is kept.")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    fireEvent.click(screen.getByRole("button", { name: /Continue my Keep/ }));
    expect(defaults.onContinue).toHaveBeenCalledOnce();
  });

  it("shows the service failure with a safe way to continue after saving", () => {
    const reason = "Automatic captions are unavailable right now. Your recording is safe. Try again later.";
    render(<KeepVoiceTransition {...defaults} hasCaptions={false} syncError syncErrorMessage={reason} />);
    expect(screen.getByRole("alert")).toHaveTextContent(reason);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue my Keep" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Retry caption sync" })).toBeEnabled();
  });

  it("offers a sandbox exit from caption matching only after a real take is saved", () => {
    const skip = vi.fn();
    const { rerender } = render(<KeepVoiceTransition {...defaults} isSaving isSyncing hasCaptions={false} onContinueWithoutCaptions={skip} />);
    const name = "Continue without captions";
    expect(screen.queryByRole("button", {name})).not.toBeInTheDocument();
    rerender(<KeepVoiceTransition {...defaults} isSyncing isPersisted={false} hasCaptions={false} onContinueWithoutCaptions={skip} />);
    expect(screen.queryByRole("button", {name})).not.toBeInTheDocument();
    rerender(<KeepVoiceTransition {...defaults} isSyncing hasCaptions={false} />);
    expect(screen.queryByRole("button", {name})).not.toBeInTheDocument();
    rerender(<KeepVoiceTransition {...defaults} isSyncing hasCaptions={false} onContinueWithoutCaptions={skip} />);
    fireEvent.click(screen.getByRole("button", {name}));
    expect(skip).toHaveBeenCalledOnce();
    expect(defaults.onRecordAgain).not.toHaveBeenCalled();
  });

  it("advances only when real saving and alignment milestones arrive", () => {
    vi.useFakeTimers();
    const { rerender } = render(<KeepVoiceTransition {...defaults} isSaving saveProgress={{ stage: "finalizing" }} recordingDurationSec={150}/>);
    expect(screen.getByText("Finalizing your recording")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "5");
    rerender(<KeepVoiceTransition {...defaults} isSaving saveProgress={{ stage: "saving" }} recordingDurationSec={150}/>);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "22");
    rerender(<KeepVoiceTransition {...defaults} isSyncing captionProgress={{ completed: 0, total: 5 }}/>);
    expect(screen.getByText("Matching your words to your voice")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "35");
    expect(screen.getByText("10s elapsed")).toBeInTheDocument();
    rerender(<KeepVoiceTransition {...defaults} isSyncing captionProgress={{ completed: 2, total: 5 }}/>);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "59");
    expect(screen.getByText("2 of 5 sections prepared")).toBeInTheDocument();
    rerender(<KeepVoiceTransition {...defaults} isSyncing captionProgress={{ completed: 5, total: 5 }}/>);
    expect(screen.getByText("Checking everything is in sync")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "95");
    expect(screen.queryByRole("button", { name: /Continue my Keep/ })).not.toBeInTheDocument();
    rerender(<KeepVoiceTransition {...defaults}/>);
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("reports a slow stage honestly without advancing the bar or promising completion", () => {
    vi.useFakeTimers();
    render(<KeepVoiceTransition {...defaults} isSyncing captionProgress={{ completed: 1, total: 3 }}/>);
    act(() => vi.advanceTimersByTime(60000));
    expect(screen.getByText("Taking longer than estimated")).toBeInTheDocument();
    expect(screen.getByText("1m 0s elapsed")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "55");
  });

  it("shows contributor collection progress and estimates for the combined message", () => {
    render(<KeepVoiceTransition {...defaults} isSaving saveProgress={{ stage: "collecting", completed: 2, total: 4 }} recordingDurationSec={120}/>);
    expect(screen.getByText("Gathering contributors’ recordings")).toBeInTheDocument();
    expect(screen.getByText("2 of 4 recordings collected")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "10");
    expect(screen.getByLabelText("Estimated time remaining")).toHaveTextContent(/About .* min left/);
  });

  it("names the next step explicitly after combining remote voices", () => {
    render(<KeepVoiceTransition {...defaults} continueLabel="Continue to finishing touches" />);
    fireEvent.click(screen.getByRole("button", { name: "Continue to finishing touches" }));
    expect(defaults.onContinue).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Continue my Keep" })).not.toBeInTheDocument();
  });

  it("gives an editor re-recording an appropriate return button", () => {
    render(<KeepVoiceTransition {...defaults} returnToEditor/>);
    fireEvent.click(screen.getByRole("button", { name: /Back to my Keep/ }));
    expect(defaults.onContinue).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /Record again/ }));
    expect(defaults.onRecordAgain).toHaveBeenCalledOnce();
  });

  it("permits continuing if caption sync fails, but exposes a retry action", () => {
    render(<KeepVoiceTransition {...defaults} hasCaptions={false} syncError/>);
    expect(screen.getByText(/Captions need another look/)).toBeInTheDocument();
    expect(screen.queryByText("100%")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry caption sync/ }));
    expect(defaults.onRetry).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /Continue my Keep/ }));
    expect(defaults.onContinue).toHaveBeenCalledOnce();
  });

  it("does not claim a missing voice recording was saved", () => {
    render(<KeepVoiceTransition {...defaults} hasRecording={false} isPersisted={false} hasCaptions={false}/>);
    expect(screen.getByText("Your recording needs another try.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Continue my Keep/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Record again/ }));
    expect(defaults.onRecordAgain).toHaveBeenCalledOnce();
  });

  it("does not pretend the demo contains real recorded audio", () => {
    render(<KeepVoiceTransition {...defaults} isDemo hasRecording isPersisted hasCaptions={false} />);
    expect(screen.getByText("Ready for a preview.")).toBeInTheDocument();
    expect(screen.getByText("DEMO · NO VOICE ATTACHED")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continue my Keep/ })).toBeEnabled();
  });

  it("distinguishes an in-session recording from one stored on the device", () => {
    render(<KeepVoiceTransition {...defaults} isPersisted={false}/>);
    expect(screen.getByRole("alert")).toHaveTextContent("couldn't be saved to device storage");
  });
});
