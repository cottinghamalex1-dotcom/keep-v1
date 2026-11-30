import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepInterviewSummary } from "@/components/keep-interview-summary";
afterEach(cleanup);
const initial = "Celebrate the moments you have shared.\nRemember the everyday kindness that made them special.";
function renderReview(options: { summary?: string; aiReady?: boolean; onRefine?: (summary: string, instruction: string) => Promise<string> } = {}) {
  const onCreate = vi.fn(), onWrite = vi.fn(), onChange = vi.fn();
  const onRefine = options.onRefine ?? vi.fn(async () => "Celebrate the everyday kindness.");
  function Harness() {
    const [summary, setSummary] = useState(options.summary ?? initial);
    const [original, setOriginal] = useState<string>();
    return <KeepInterviewSummary summary={summary} originalSummary={original} aiReady={options.aiReady ?? true}
      onCreate={onCreate} onWrite={onWrite} onRefine={onRefine}
      onChange={value => { onChange(value); setOriginal(current => current ?? summary); setSummary(value); }} />;
  }
  render(<Harness />);
  return { onCreate, onWrite, onChange, onRefine };
}
describe("Keep interview summary", () => {
  it("shows the entire generated summary and preserves both message paths", () => {
    const { onCreate, onWrite } = renderReview();
    expect(screen.getByRole("heading", { name: "I think we have it." })).toBeInTheDocument();
    expect(screen.getByText(/Celebrate the moments you have shared/).textContent).toBe(initial);
    fireEvent.click(screen.getByRole("button", { name: "Approve & Create My Message" }));
    expect(onCreate).toHaveBeenCalledWith(initial);
    expect(onWrite).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Write it myself" }));
    expect(onWrite).toHaveBeenCalledOnce();
  });
  it("allows a small deletion to be saved and approved without redoing questions", () => {
    const { onCreate, onChange } = renderReview();
    fireEvent.click(screen.getByRole("button", { name: "Edit wording" }));
    const editor = screen.getByRole("textbox", { name: "Edit the heart of your Keep" });
    expect(editor).toHaveValue(initial);
    const updated = "Remember the everyday kindness that made them special.";
    fireEvent.change(editor, { target: { value: updated } });
    expect(onChange).toHaveBeenCalledWith(updated);
    expect(screen.getByRole("button", { name: "Approve & Create My Message" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Done editing" }));
    expect(screen.getByText(updated)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve & Create My Message" }));
    expect(onCreate).toHaveBeenCalledWith(updated);
    fireEvent.click(screen.getByRole("button", { name: "Restore original" }));
    expect(screen.getByText(/Celebrate the moments you have shared/).textContent).toBe(initial);
  });
  it("cannot approve an empty edited summary", () => {
    const { onCreate } = renderReview();
    fireEvent.click(screen.getByRole("button", { name: "Edit wording" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Edit the heart of your Keep" }), { target: { value: "  " } });
    expect(screen.getByRole("button", { name: "Done editing" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Approve & Create My Message" })).toBeDisabled();
    expect(onCreate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Restore original" }));
    expect(screen.getByRole("button", { name: "Approve & Create My Message" })).toBeEnabled();
  });
  it("previews a requested adjustment and only saves the accepted version", async () => {
    const onRefine = vi.fn(async () => "Celebrate the everyday kindness.");
    const { onCreate, onChange } = renderReview({ onRefine });
    fireEvent.click(screen.getByRole("button", { name: "Ask Keep to adjust" }));
    fireEvent.change(screen.getByRole("textbox", { name: "What would you like to change?" }), { target: { value: "  Focus on kindness.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest adjustment" }));
    await screen.findByText("Suggested adjustment");
    expect(onRefine).toHaveBeenCalledWith(initial, "Focus on kindness.");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Celebrate the moments you have shared/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use this version" }));
    expect(onChange).toHaveBeenCalledWith("Celebrate the everyday kindness.");
    fireEvent.click(screen.getByRole("button", { name: "Approve & Create My Message" }));
    expect(onCreate).toHaveBeenCalledWith("Celebrate the everyday kindness.");
  });
  it("keeps the current wording if an adjustment fails or is cancelled", async () => {
    const { onChange } = renderReview({ onRefine: vi.fn().mockRejectedValue(new Error("offline")) });
    fireEvent.click(screen.getByRole("button", { name: "Ask Keep to adjust" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Remove the first sentence." } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest adjustment" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Your original words are safe."));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Celebrate the moments you have shared/).textContent).toBe(initial);
  });
  it("retains a fallback and the writing option when AI is unavailable", () => {
    const { onCreate, onWrite } = renderReview({ summary: "  ", aiReady: false });
    expect(screen.getByText("You've shared what matters. Let's put it into words.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve & Create My Message" })).toBeDisabled();
    expect(screen.getByText("You can still write your message in your own words.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Write it myself" }));
    expect(onWrite).toHaveBeenCalledOnce();
    expect(onCreate).not.toHaveBeenCalled();
  });
});
