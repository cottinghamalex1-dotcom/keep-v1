import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { KeepSaveAndPurchase } from "@/routes/checkout";
import type { CheckoutKeep } from "@/lib/keep-checkout";

afterEach(cleanup);

const keep: CheckoutKeep = {
  id: "keep-1",
  recipient_name: "Hannah",
  recipient_token: "private-token",
  published_project: { musicMood: "Warm" },
  completionCoverUrl: "/personal-cover.jpg",
};

describe("premium Keep completion", () => {
  it("celebrates the recipient and exposes viewing and sharing without a dropdown", () => {
    const { container } = render(<KeepSaveAndPurchase keep={keep} />);
    expect(screen.getByRole("heading", { name: "Your Keep is ready." })).toBeInTheDocument();
    expect(screen.getByText("Hannah")).toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute("src", "/personal-cover.jpg");
    const watch = screen.getByRole("link", { name: "Experience your Keep" });
    const share = screen.getByRole("button", { name: "Copy viewing link" });
    expect(watch).toHaveAttribute("href", "/recipient?keep=private-token&preview=true");
    expect(watch.closest("details")).toBeNull();
    expect(share.closest("details")).toBeNull();
    expect(watch.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("preserves both editing paths and My Keeps without requiring a cover photo", () => {
    const { container } = render(<KeepSaveAndPurchase keep={{ ...keep, completionCoverUrl: undefined }} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("link", { name: "Edit opening, closing & card" })).toHaveAttribute("href", "/?edit=keep-1&final=1");
    expect(screen.getByRole("link", { name: "Back to editor" })).toHaveAttribute("href", "/?edit=keep-1");
    expect(screen.getByRole("link", { name: "My Keeps" })).toHaveAttribute("href", "/app");
    expect(screen.getByText("Previously saved film").closest("details")).not.toHaveAttribute("open");
  });
});
