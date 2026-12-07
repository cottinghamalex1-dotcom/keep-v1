import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KeepCaptionRecovery } from "@/components/keep-caption-recovery";
import { captionRecoveryStatus, isCaptionRecoveryScreen } from "@/lib/keep-caption-recovery";
import { newProject } from "@/lib/keep-project";

const valid = {
  ...newProject(),
  captionStyle: "Reel",
  finalVoiceRecording: { audioId: "joined-recording", durationSec: 30, demo: false },
  captionCues: [{ text: "I love these memories.", start: 1, end: 3 }],
};

describe("automatic creator caption recovery", () => {
  it("leaves the post-recording handoff and creative-level screen free of a second popup", () => {
    expect(isCaptionRecoveryScreen("recorded")).toBe(false);
    expect(isCaptionRecoveryScreen("storyStyle")).toBe(false);
    expect(isCaptionRecoveryScreen("editor")).toBe(true);
    expect(isCaptionRecoveryScreen("card")).toBe(true);
  });
  it("detects missing, estimated, invalid and failed timing for the saved combined voice", () => {
    expect(captionRecoveryStatus(valid, false, false)).toBe("ready");
    expect(captionRecoveryStatus({ ...valid, captionCues: [] }, false, false)).toBe("missing");
    expect(captionRecoveryStatus({ ...valid, captionTimingEstimated: true }, false, false)).toBe("timing");
    expect(captionRecoveryStatus({ ...valid, captionCues: [{ text: "Broken", start: 50, end: 51 }] }, false, false)).toBe("timing");
    expect(captionRecoveryStatus(valid, false, true)).toBe("failed");
    expect(captionRecoveryStatus(valid, true, true)).toBe("syncing");
  });
  it("does not ask to repair intentionally disabled captions or demo/missing recordings", () => {
    expect(captionRecoveryStatus({ ...valid, captionStyle: "None" }, false, true)).toBeNull();
    expect(captionRecoveryStatus({ ...valid, finalVoiceRecording: null }, false, true)).toBeNull();
    expect(captionRecoveryStatus({ ...valid, finalVoiceRecording: { durationSec: 30, demo: true } }, false, true)).toBeNull();
    expect(captionRecoveryStatus({ ...valid, finalVoiceRecording: { durationSec: 30, demo: false } }, false, true)).toBeNull();
  });
  it("offers immediate repair, progress, and retry without entering the captions editor", () => {
    const onResync = vi.fn();
    const { rerender } = render(<KeepCaptionRecovery status="failed" onResync={onResync} />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't sync your captions.");
    fireEvent.click(screen.getByRole("button", { name: "Re-sync captions" }));
    expect(onResync).toHaveBeenCalledOnce();
    rerender(<KeepCaptionRecovery status="syncing" progress={{ completed: 1, total: 2 }} onResync={onResync} />);
    expect(screen.getByRole("status")).toHaveTextContent("Section 1 of 2 completed");
    expect(screen.queryByRole("button", { name: "Re-sync captions" })).toBeNull();
    rerender(<KeepCaptionRecovery status="failed" onResync={onResync} />);
    expect(screen.getByRole("button", { name: "Re-sync captions" })).toBeVisible();
    rerender(<KeepCaptionRecovery status="ready" onResync={onResync} />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Re-sync captions" })).toBeNull();
  });
  it("offers a distinct troubleshooting action after a failed sync and shows repair progress", () => {
    const onResync = vi.fn();
    const onTroubleshoot = vi.fn();
    const {rerender} = render(<KeepCaptionRecovery status="failed" onResync={onResync} onTroubleshoot={onTroubleshoot} errorMessage="Caption timing could not be verified for section 7 of 7. 6 of 7 sections are safely aligned for this session. Use Troubleshoot captions to reprocess only the remaining audio." />);
    expect(screen.getByRole("alert")).toHaveTextContent("section 7 of 7");
    expect(screen.getByRole("alert")).toHaveTextContent("6 of 7 sections are safely aligned");
    fireEvent.click(screen.getByRole("button", {name:"Troubleshoot captions"}));
    expect(onTroubleshoot).toHaveBeenCalledOnce();
    expect(onResync).not.toHaveBeenCalled();
    rerender(<KeepCaptionRecovery status="syncing" troubleshooting progress={{completed:6,total:7}} onResync={onResync} onTroubleshoot={onTroubleshoot}/>);
    expect(screen.getByRole("status")).toHaveTextContent("Troubleshooting captions…");
    expect(screen.getByRole("status")).toHaveTextContent("Section 6 of 7 completed");
    expect(screen.queryByRole("button", {name:"Troubleshoot captions"})).toBeNull();
  });

  it("never renders a floating reminder when captions are ready, including on initial mount", () => {
    const { container, rerender } = render(<KeepCaptionRecovery status="ready" onResync={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<KeepCaptionRecovery status="missing" onResync={vi.fn()} />);
    expect(screen.getByRole("alert")).toBeVisible();
    rerender(<KeepCaptionRecovery status="ready" onResync={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("can minimize and reopen a real issue, then hides the reminder after successful recovery", () => {
    const onResync = vi.fn();
    const { container, rerender } = render(<KeepCaptionRecovery status="timing" onResync={onResync} />);
    fireEvent.click(screen.getByRole("button", { name: "Minimize caption reminder" }));
    fireEvent.click(screen.getByRole("button", { name: "Caption sync needs attention" }));
    fireEvent.click(screen.getByRole("button", { name: "Re-sync captions" }));
    expect(onResync).toHaveBeenCalledOnce();
    rerender(<KeepCaptionRecovery status="ready" onResync={onResync} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<KeepCaptionRecovery status="failed" onResync={onResync} />);
    expect(screen.getByRole("alert")).toBeVisible();
  });
});
