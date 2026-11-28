import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { KeepAccountDashboard } from "@/components/keep-account-dashboard";
import { resolveKeepAccountName } from "@/lib/keep-account-name";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
afterEach(cleanup);
function setup(displayName = "Alex Test") {
  const onSaveName = vi.fn(async () => {});
  const onChangePassword = vi.fn(async () => {});
  const onExport = vi.fn();
  const onSignOut = vi.fn();
  render(<KeepAccountDashboard displayName={displayName} email="alex@example.invalid"
    created={4} published={3} drafts={1} given={2} received={0}
    onSaveName={onSaveName} onChangePassword={onChangePassword} onExport={onExport} onSignOut={onSignOut}>
    <section aria-label="Customer orders">Orders go here</section>
  </KeepAccountDashboard>);
  return { onSaveName, onChangePassword, onExport, onSignOut };
}
describe("redesigned account", () => {
  it("puts the personal overview above orders and preserves all account destinations", () => {
    const { onExport, onSignOut } = setup();
    const overview = screen.getByRole("region", { name: "Alex Test" });
    expect(within(overview).getByText("alex@example.invalid")).toBeTruthy();
    expect(screen.queryByText("Your personal space")).toBeNull();
    expect(screen.queryByText("Your profile")).toBeNull();
    expect(screen.queryByText("Your Keep account")).toBeNull();
    expect(within(overview).getByText("4")).toBeTruthy();
    expect(within(overview).getByText("3")).toBeTruthy();
    expect(within(overview).getByText("1")).toBeTruthy();
    expect(screen.getAllByRole("region")[0]).toBe(overview);
    expect(screen.getAllByRole("region")[1]).toBe(screen.getByRole("region", { name: "Customer orders" }));
    expect(screen.getByRole("link", { name: "Manage all my Keeps" })).toHaveAttribute("href", "/my-keeps");
    expect(screen.getByRole("link", { name: "Contact Keep support" })).toHaveAttribute("href", "/support");
    expect(screen.getByRole("link", { name: "Email support" })).toHaveAttribute("href", expect.stringContaining("mailto:"));
    fireEvent.click(screen.getByRole("button", { name: "Download my Keep details" }));
    expect(screen.queryByText("Some things are worth keeping.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onExport).toHaveBeenCalledOnce();
    expect(onSignOut).toHaveBeenCalledOnce();
  });
  it("saves a changed display name and shows feedback beside its form", async () => {
    const { onSaveName } = setup();
    const save = screen.getByRole("button", { name: "Save name" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Display name" }), { target: { value: "Alex Updated" } });
    fireEvent.click(save);
    expect(onSaveName).toHaveBeenCalledWith("Alex Updated");
    expect(await within(screen.getByRole("region", { name: "Your details" })).findByRole("status")).toHaveTextContent("Display name updated.");
  });
  it("validates matching passwords before saving and reports success", async () => {
    const { onChangePassword } = setup();
    const change = screen.getByRole("button", { name: "Change password" });
    fireEvent.click(change);
    expect(change).toHaveAttribute("aria-expanded", "true");
    fireEvent.change(screen.getByLabelText("New password", { exact: true }), { target: { value: "new-pass-123" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "different-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(screen.getByRole("alert")).toHaveTextContent("The new passwords do not match.");
    expect(onChangePassword).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "new-pass-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(onChangePassword).toHaveBeenCalledWith("new-pass-123");
    expect(await screen.findByRole("status")).toHaveTextContent("Password updated.");
    expect(change).toHaveAttribute("aria-expanded", "false");
  });
});

describe("account name", () => {
  it("prefers the saved full name over registration metadata", () => {
    expect(resolveKeepAccountName(" Alex Test ", { display_name: "Old Name" })).toBe("Alex Test");
  });
  it("uses the registered name when no profile name is saved", () => {
    setup(resolveKeepAccountName("", { display_name: "Alex Test" }));
    expect(screen.getByRole("heading", { name: "Alex Test" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Display name" })).toHaveValue("Alex Test");
  });
  it("supports full name and separate given and family names", () => {
    expect(resolveKeepAccountName("", { full_name: "Alex Test" })).toBe("Alex Test");
    expect(resolveKeepAccountName("", { given_name: "Alex", family_name: "Test" })).toBe("Alex Test");
    expect(resolveKeepAccountName("", { first_name: "Alex", last_name: "Test" })).toBe("Alex Test");
  });
  it("prompts the user to add their name rather than inventing one", () => {
    setup(resolveKeepAccountName("", null));
    expect(screen.getByRole("heading", { name: "Add your name" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Display name" })).toHaveValue("");
  });
});
