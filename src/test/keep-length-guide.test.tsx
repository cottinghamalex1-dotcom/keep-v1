import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KeepLengthGuide } from "@/components/keep-length-guide";
const message = (words: number) => Array(words).fill("word").join(" ");
describe("finished-film length estimates", () => {
  it("recalculates as the creator edits a transcript", () => {
    const { rerender } = render(<KeepLengthGuide text={message(300)} />);
    expect(screen.getByText("300 words · about 1:44 finished")).toBeVisible();
    rerender(<KeepLengthGuide text={message(200)} />);
    expect(screen.getByText("200 words · about 1:14 finished")).toBeVisible();
  });
  it("includes the actual opening and protects Basic package limits", () => {
    const opening = "a".repeat(160);
    const { rerender } = render(<KeepLengthGuide text={message(130)} tier="basic" opening={opening} />);
    expect(screen.getByText("130 words · about 0:57 finished")).toBeVisible();
    expect(screen.getByText(/actual recording time determines eligibility/)).toBeVisible();
    rerender(<KeepLengthGuide text={message(160)} tier="basic" opening={opening} />);
    expect(screen.getByText(/Your script may be too long/)).toBeVisible();
  });
  it("uses the combined recommendation rather than a solo target for a group", () => {
    render(<KeepLengthGuide text={message(400)} contributorCount={2} />);
    expect(screen.getByText("400 words · about 2:14 finished")).toBeVisible();
    expect(screen.getByText(/370–430 words/)).toBeVisible();
    expect(screen.getByText(/sweet spot for a heartfelt group Keep/)).toBeVisible();
  });
});
