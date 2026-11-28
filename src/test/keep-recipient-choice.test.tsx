import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KeepRecipientChoice } from "@/components/keep-recipient-choice";

describe("KeepRecipientChoice", () => {
  it("preserves the relationship label, selection semantics, and click action", () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <KeepRecipientChoice relationship="Spouse / Partner" selected={false} onClick={onClick} />,
    );
    const choice = screen.getByRole("button", { name: "Spouse / Partner" });
    expect(choice.getAttribute("type")).toBe("button");
    expect(choice.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(choice);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<KeepRecipientChoice relationship="Spouse / Partner" selected={true} onClick={onClick} />);
    expect(choice.getAttribute("aria-pressed")).toBe("true");
  });
});
