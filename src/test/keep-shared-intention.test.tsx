import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KeepSharedIntention } from "@/components/keep-shared-intention";

describe("KeepSharedIntention", () => {
  it("shows the same styled intention, feelings and audience-specific note", () => {
    const { rerender } = render(
      <KeepSharedIntention message="Thank you for everything." feelings={["Appreciated", "Grateful"]} note="Creator note." />,
    );
    const card = screen.getByRole("region", { name: "Our shared intention" });
    expect(card.classList.contains("keep-shared-intention")).toBe(true);
    expect(within(card).getByText("Thank you for everything.")).toBeTruthy();
    expect(within(card).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Appreciated", "Grateful"]);
    expect(within(card).getByText("Creator note.")).toBeTruthy();
    rerender(<KeepSharedIntention message="Thank you for everything." feelings={["Grateful"]} note="Contributor note." />);
    expect(within(card).getByText("Contributor note.")).toBeTruthy();
    expect(within(card).queryByText("Creator note.")).toBeNull();
  });

  it("does not render an empty card and supports feelings without a message", () => {
    const { rerender } = render(<KeepSharedIntention note="Contributor note." />);
    expect(screen.queryByRole("region", { name: "Our shared intention" })).toBeNull();
    rerender(<KeepSharedIntention feelings={["Proud"]} note="Contributor note." />);
    expect(screen.getByText("Proud")).toBeTruthy();
  });
});
