import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepAccountCommerce } from "@/components/keep-account-commerce";

const mocks = vi.hoisted(() => ({ activeSession: vi.fn(), listPurchases: vi.fn() }));
vi.mock("@/lib/keep-cloud", () => ({ activeKeepSession: mocks.activeSession }));
vi.mock("@/lib/keep-commerce-client", () => ({ listOwnPurchases: mocks.listPurchases }));

const session = { user: { id: "customer" }, access_token: "token" };
const purchase = { id: "purchase", package_tier: "deluxe", created_at: "2026-12-05T12:00:00Z", stripe_total_cents: 18700 };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.activeSession.mockResolvedValue(session);
  mocks.listPurchases.mockResolvedValue([]);
});
afterEach(cleanup);

describe("customer order cards", () => {
  it("shows a reserved order with its true total, date and resume link", async () => {
    mocks.listPurchases.mockResolvedValue([{ ...purchase, status: "reserved", keep_id: "keep-1" }]);
    render(<KeepAccountCommerce accountId="customer" />);
    expect(await screen.findByRole("heading", { name: "Keep Deluxe" })).toBeVisible();
    expect(screen.getByText("Creation in progress")).toBeVisible();
    expect(screen.getByText("Dec 5, 2026")).toBeVisible();
    expect(screen.getByText("Order total")).toBeVisible();
    expect(screen.getByText("$187.00")).toBeVisible();
    expect(screen.getByRole("link", { name: "Resume your Keep" })).toHaveAttribute("href", "/?resume=1&local=keep-1");
    expect(mocks.listPurchases).toHaveBeenCalledWith(session);
  });

  it("retains the paid checkout session link and omits unknown totals", async () => {
    mocks.listPurchases.mockResolvedValue([{ ...purchase, status: "paid", keep_id: null, stripe_checkout_session_id: "cs_test_abc", stripe_total_cents: null }]);
    render(<KeepAccountCommerce accountId="customer" />);
    expect(await screen.findByText("Ready to create")).toBeVisible();
    expect(screen.getByRole("link", { name: "Start your purchased Keep" })).toHaveAttribute("href", "/?create=1&session_id=cs_test_abc");
    expect(screen.queryByText("Order total")).toBeNull();
  });

  it.each(["approved", "in_production", "shipped"])("retains the finished order destination for %s", async (status) => {
    mocks.listPurchases.mockResolvedValue([{ ...purchase, status, keep_id: "keep-2" }]);
    render(<KeepAccountCommerce accountId="customer" />);
    expect(await screen.findByRole("link", { name: "View your finished Keep" })).toHaveAttribute("href", "/checkout?keep=keep-2");
  });

  it("shows an empty state without a fabricated order", async () => {
    render(<KeepAccountCommerce accountId="customer" />);
    expect(await screen.findByText("No orders yet")).toBeVisible();
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("keeps the retry action and ownership boundary", async () => {
    mocks.listPurchases.mockRejectedValueOnce(new Error("failed"));
    render(<KeepAccountCommerce accountId="customer" />);
    expect(await screen.findByRole("alert")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No orders yet")).toBeVisible();
    cleanup();
    mocks.listPurchases.mockClear();
    mocks.activeSession.mockResolvedValue({ user: { id: "other" } });
    render(<KeepAccountCommerce accountId="customer" />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
    expect(mocks.listPurchases).not.toHaveBeenCalled();
  });
});
