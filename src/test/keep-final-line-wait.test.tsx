import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { KeepFinalLineEditor } from "@/components/keep-final-line-editor";

const choices = ["You make our home brighter.", "Thank you for every ordinary day.", "I treasure the life we share."];

function pendingIdeas() {
  let resolve!: (ideas: string[]) => void;
  const promise = new Promise<string[]>(done => { resolve = done; });
  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it.each(["opening", "closing"] as const)("shows live wait feedback in the %s suggestions and reveals real results immediately", async mode => {
  vi.useFakeTimers();
  const first = pendingIdeas();
  const second = pendingIdeas();
  const onGenerate = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  render(<KeepFinalLineEditor mode={mode} value="My original words" recipient="Hannah" sender="Alex"
    onChange={vi.fn()} onGenerate={onGenerate} hasTranscript />);

  fireEvent.click(screen.getByRole("button", { name: `Generate 3 ${mode} options` }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("progressbar", { name: "Generating your suggestions" })).toBeTruthy();
  expect(within(dialog).getByRole("timer")).toHaveTextContent("0s elapsed");
  expect(within(dialog).getByText("Est. ~30s left")).toBeTruthy();

  act(() => vi.advanceTimersByTime(12_000));
  expect(within(dialog).getByRole("timer")).toHaveTextContent("12s elapsed");
  expect(within(dialog).getByText("Est. ~20s left")).toBeTruthy();

  act(() => vi.advanceTimersByTime(23_000));
  expect(within(dialog).getByRole("timer")).toHaveTextContent("35s elapsed");
  expect(within(dialog).getByText("Taking a little longer than expected…")).toBeTruthy();
  expect(within(dialog).getByText("Still working")).toBeTruthy();
  expect(within(dialog).queryByText(/Est\./)).toBeNull();

  await act(async () => first.resolve(choices));
  expect(within(dialog).getByText(choices[0])).toBeTruthy();
  expect(within(dialog).queryByRole("progressbar")).toBeNull();

  fireEvent.click(within(dialog).getByRole("button", { name: "Generate 3 new options" }));
  expect(within(dialog).getByRole("timer")).toHaveTextContent("0s elapsed");
  expect(within(dialog).getByText("Est. ~35s left")).toBeTruthy();

  // No forced wait: a quick retry is visible immediately even if the estimate is longer.
  await act(async () => second.resolve(choices));
  expect(within(dialog).getByText(choices[0])).toBeTruthy();
  expect(within(dialog).queryByRole("timer")).toBeNull();
});

it("starts a fresh timer after closing and reopening, and ignores an abandoned request", async () => {
  vi.useFakeTimers();
  const abandoned = pendingIdeas();
  const current = pendingIdeas();
  const onGenerate = vi.fn().mockReturnValueOnce(abandoned.promise).mockReturnValueOnce(current.promise);
  const onChange = vi.fn();
  render(<KeepFinalLineEditor mode="opening" value="My original words" recipient="Hannah" sender="Alex"
    onChange={onChange} onGenerate={onGenerate} hasTranscript />);
  const generateButton = screen.getByRole("button", { name: "Generate 3 opening options" });
  fireEvent.click(generateButton);
  act(() => vi.advanceTimersByTime(16_000));
  fireEvent.click(screen.getByRole("button", { name: "Close opening suggestions" }));
  expect(screen.queryByRole("timer")).toBeNull();
  fireEvent.click(generateButton);
  expect(screen.getByRole("timer")).toHaveTextContent("0s elapsed");

  await act(async () => abandoned.resolve(choices));
  expect(screen.getByRole("timer")).toHaveTextContent("0s elapsed");
  expect(screen.queryByText(choices[0])).toBeNull();
  await act(async () => current.resolve(choices));
  expect(screen.getByText(choices[0])).toBeTruthy();
  expect(onChange).not.toHaveBeenCalled();
});
