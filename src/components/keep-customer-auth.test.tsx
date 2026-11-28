import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KeepCustomerAuth } from "./keep-customer-auth";

function props(overrides: Partial<Parameters<typeof KeepCustomerAuth>[0]> = {}) {
  return {
    register: false, busy: false, email: "customer@example.com", password: "password123", name: "",
    onEmailChange: vi.fn(), onPasswordChange: vi.fn(), onNameChange: vi.fn(),
    onToggleRegister: vi.fn(), onSubmit: vi.fn((event) => event.preventDefault()),
    ...overrides,
  };
}

describe("Keep customer authentication presentation", () => {
  it("preserves the login form, submission and package link", () => {
    const handlers = props();
    render(<KeepCustomerAuth {...handlers} />);
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveAttribute("autocomplete", "email");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "new@example.com" } });
    expect(handlers.onEmailChange).toHaveBeenCalledWith("new@example.com");
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "newPassword123" } });
    expect(handlers.onPasswordChange).toHaveBeenCalledWith("newPassword123");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(handlers.onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
    expect(handlers.onToggleRegister).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Explore Keep packages" })).toHaveAttribute(
      "href", "https://keep-official-review-nov9.candypesto.chatgpt.site/shop",
    );
  });

  it("keeps account creation and password manager fields available", () => {
    const handlers = props({ register: true });
    render(<KeepCustomerAuth {...handlers} />);
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Your name")).toBeRequired();
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Alex Example" } });
    expect(handlers.onNameChange).toHaveBeenCalledWith("Alex Example");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(handlers.onToggleRegister).toHaveBeenCalledTimes(1);
  });

  it("allows password visibility changes without submitting or changing the stored value", () => {
    const handlers = props();
    render(<KeepCustomerAuth {...handlers} />);
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    expect(password).toHaveValue("password123");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
    expect(handlers.onSubmit).not.toHaveBeenCalled();
    expect(handlers.onPasswordChange).not.toHaveBeenCalled();
  });

  it("disables submission and mode switching during an in-flight request", () => {
    const handlers = props({ busy: true });
    render(<KeepCustomerAuth {...handlers} />);
    expect(screen.getByRole("button", { name: "Please wait…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Create an account" })).toBeDisabled();
  });
});
