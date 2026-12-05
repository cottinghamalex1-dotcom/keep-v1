import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEEP_DESKTOP_QUERY, isKeepDesktopWorkspace } from "@/lib/keep-desktop-workspace";
import { KEEP_PHONE_URL, KeepPhoneTip } from "@/components/keep-phone-tip";

const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X)";
const ipad = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Mobile";

function device(userAgent: string, platform: string, points: number, widePointer: boolean) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
  Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: points });
  vi.spyOn(window, "matchMedia").mockImplementation(query => ({
    matches: query === KEEP_DESKTOP_QUERY && widePointer,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "maxTouchPoints");
  Reflect.deleteProperty(navigator, "clipboard");
  sessionStorage.clear();
});

describe("Desktop-only Keep workspace", () => {
  it("uses a large fine-pointer viewport, including touchscreen laptops, but excludes tablets and phones", () => {
    expect(isKeepDesktopWorkspace(mac, "MacIntel", 0, true)).toBe(true);
    expect(isKeepDesktopWorkspace("Mozilla/5.0 (Windows NT 10.0)", "Win32", 10, true)).toBe(true);
    expect(isKeepDesktopWorkspace(mac, "MacIntel", 0, false)).toBe(false);
    expect(isKeepDesktopWorkspace(mac, "MacIntel", 5, true)).toBe(false);
    expect(isKeepDesktopWorkspace(ipad, "iPad", 5, true)).toBe(false);
    expect(isKeepDesktopWorkspace("Mozilla/5.0 (Linux; Android 15; Tablet)", "Linux", 5, true)).toBe(false);
    expect(isKeepDesktopWorkspace("Mozilla/5.0 (iPhone)", "iPhone", 5, true)).toBe(false);
  });
  it("shows the desktop handoff in a dismissible dialog, copies the same app link, and does not show again in the session", async () => {
    device(mac, "MacIntel", 0, true);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const view = render(<KeepPhoneTip />);
    const dialog = await screen.findByRole("dialog", { name: "Creating on your phone can be even easier." });
    expect(dialog).toHaveTextContent("Scan to continue on your phone.");
    expect(screen.getByRole("img", { name: "QR code to open Keep on your phone" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Copy link instead" }));
    await screen.findByRole("button", { name: "Link copied — send it to your phone" });
    expect(writeText).toHaveBeenCalledWith(KEEP_PHONE_URL);
    fireEvent.click(screen.getByRole("button", { name: "Continue on this computer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    view.unmount();
    render(<KeepPhoneTip />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("lets desktop visitors dismiss the upload nudge with Escape", async () => {
    device(mac, "MacIntel", 0, true);
    render(<KeepPhoneTip variant="upload" />);
    const dialog = await screen.findByRole("dialog", { name: "Your favorite moments may already be on your phone." });
    expect(dialog).toHaveTextContent("Continue Editing");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
  it("keeps the existing inline tablet reminder even when an iPad has a trackpad", async () => {
    device(mac, "MacIntel", 5, true);
    render(<KeepPhoneTip />);
    expect(await screen.findByRole("complementary", { name: "A tip for creating your Keep" })).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Continue on this computer" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss phone suggestion" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });
  it("does not present the reminder on iPhone", () => {
    device("Mozilla/5.0 (iPhone)", "iPhone", 5, false);
    render(<KeepPhoneTip />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});
