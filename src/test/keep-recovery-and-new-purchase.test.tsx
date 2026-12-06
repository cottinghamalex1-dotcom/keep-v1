import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { KeepPasswordRecovery } from "@/components/keep-password-recovery";
import { KeepCreateCTA } from "@/components/keep-create-cta";

afterEach(cleanup);
it("shows and hides each new password without erasing it, and does not offer another code after verification", async () => {
  const email = "qa@example.test";
  const user = { id: "test-user", email };
  const api = vi.fn(async (path: string) => {
    if (path === "/auth/v1/verify") return { access_token: "recovery-token", user, expires_in: 3600 };
    if (path === "/auth/v1/user") return user;
    if (path.startsWith("/auth/v1/token")) return { access_token: "login-token", refresh_token: "refresh", user, expires_in: 3600 };
    return {};
  });
  const onAuthenticated = vi.fn();
  render(<KeepPasswordRecovery initialEmail={email} api={api} onBack={vi.fn()} onAuthenticated={onAuthenticated} />);
  fireEvent.click(screen.getByRole("button", { name: "Send my passcode" }));
  const code = await screen.findByLabelText("Your passcode");
  fireEvent.change(code, { target: { value: "12345678" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify my passcode" }));
  const password = await screen.findByLabelText("New password", { exact: true });
  const confirm = screen.getByLabelText("Confirm new password", { exact: true });
  expect(screen.queryByText(/request a fresh code|send a new code/i)).toBeNull();
  fireEvent.change(password, { target: { value: "Sample-password123" } });
  fireEvent.change(confirm, { target: { value: "Sample-password123" } });
  fireEvent.click(screen.getByRole("button", { name: "Show new password" }));
  expect(screen.getByLabelText("New password", { exact: true })).toHaveAttribute("type", "text");
  expect(screen.getByLabelText("New password", { exact: true })).toHaveValue("Sample-password123");
  expect(screen.getByLabelText("Confirm new password", { exact: true })).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "Show confirmation password" }));
  expect(screen.getByLabelText("Confirm new password", { exact: true })).toHaveAttribute("type", "text");
  fireEvent.click(screen.getByRole("button", { name: "Hide new password" }));
  expect(screen.getByLabelText("New password", { exact: true })).toHaveAttribute("type", "password");
  expect(screen.getByLabelText("New password", { exact: true })).toHaveValue("Sample-password123");
  fireEvent.click(screen.getByRole("button", { name: "Reset my password" }));
  await waitFor(() => expect(onAuthenticated).toHaveBeenCalledOnce());
  expect(api).toHaveBeenCalledWith("/auth/v1/user", expect.objectContaining({ method: "PUT", body: JSON.stringify({password:"Sample-password123"}) }), "recovery-token");
});

it("always sends a new purchase to the environment-specific shop rather than creating an unpaid draft", () => {
  render(<KeepCreateCTA newPurchase internalTest requirePayment={false} />);
  expect(screen.getByRole("link", { name: "Buy a new Keep" })).toHaveAttribute("href", "/shop");
});
