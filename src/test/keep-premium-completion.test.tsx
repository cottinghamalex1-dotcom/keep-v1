import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepCompletionRecovery, KeepSaveAndPurchase } from "@/routes/checkout";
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
    const share = screen.getByRole("button", { name: "Copy 10-minute viewing link" });
    expect(watch).toHaveAttribute("href", "/recipient?owner="+keep.id);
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

describe("premium completion recovery",()=>{
  it("distinguishes a saved film with unavailable media from an unverified save",()=>{
    const id="00000000-1111-2222-3333-444444444444";
    const retry=vi.fn();
    const {rerender}=render(<KeepCompletionRecovery kind="media" keepId={id} retry={retry}/>);
    expect(screen.getByRole("heading",{name:"Your Keep is saved."})).toBeInTheDocument();
    expect(screen.getByRole("link",{name:"Return to final touches"})).toHaveAttribute("href","/?edit="+id+"&final=1");
    fireEvent.click(screen.getByRole("button",{name:"Try again"}));
    expect(retry).toHaveBeenCalledTimes(1);
    rerender(<KeepCompletionRecovery kind="connection" keepId={id} retry={retry}/>);
    expect(screen.queryByRole("heading",{name:"Your Keep is saved."})).toBeNull();
    expect(screen.queryByRole("link",{name:"Return to final touches"})).toBeNull();
  });
});
