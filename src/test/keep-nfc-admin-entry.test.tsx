import { render, screen } from "@testing-library/react";
import { beforeEach, it, expect, vi } from "vitest";
import { KeepNfcAdminEntry } from "@/components/keep-nfc-admin-entry";

const { active, role, read } = vi.hoisted(() => ({ active: vi.fn(), role: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/keep-cloud", () => ({ activeKeepSession: active, readKeepSession: read, SESSION_KEY: "test-session" }));
vi.mock("@/lib/keep-commerce-client", () => ({ isKeepAdmin: role }));

beforeEach(() => {
  vi.resetAllMocks();
  const session = { access_token: "test" };
  active.mockResolvedValue(session);
  read.mockReturnValue(session);
});
it("links verified operators to the specific Keep, never a viewing credential", async () => {
  role.mockResolvedValue(true);
  render(<KeepNfcAdminEntry keepId="example" />);
  const link = await screen.findByRole("link", {name:"Manage permanent NFC link"});
  const url = new URL(link.getAttribute("href")!);
  expect(url.pathname).toEqual("/admin");
  expect([...url.searchParams]).toEqual([["keep", "example"]]);
});
it.each([false, undefined])("fails closed for an unverified admin role (%s)", async (value) => {
  role.mockResolvedValue(value);
  render(<KeepNfcAdminEntry keepId="example" />);
  await active.mock.results[0].value;
  expect(screen.queryByRole("link")).toBeNull();
});
