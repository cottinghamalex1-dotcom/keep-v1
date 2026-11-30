import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { KeepReadLetter } from "@/components/keep-read-letter";

const props = {
  name: "Hannah", from: "Alex", year: "DEC 1 2026",
  paragraphs: ["You are so deeply loved.", "Thank you for everything."],
  musicMood: "Warm + Nostalgic", onBack: vi.fn(), onFinish: vi.fn(),
};
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });
afterEach(cleanup);

it("opens directly to the letter, with discreet optional music and a personal signature", () => {
  const { container } = render(<KeepReadLetter {...props} />);
  expect(screen.getByRole("heading", { name: "Hannah" })).toBeTruthy();
  expect(screen.getByText("You are so deeply loved.")).toBeTruthy();
  expect(screen.queryByText(/a personal keep|set the mood|warm \+ nostalgic|some things are worth keeping/i)).toBeNull();
  expect(container.querySelector(".keep-read__rule, .keep-read__hairline")).toBeNull();
  expect(screen.getByText("With love,")).toBeTruthy();
  expect(screen.getByText("Alex")).toHaveClass("keep-read__signature");
  const music = screen.getByRole("button", { name: "Music" });
  const settings = screen.getByRole("button", { name: "Reading settings" });
  for (const [trigger, label] of [[music, "Music"], [settings, "Reading settings"]] as const) {
    expect(trigger.textContent?.trim()).toBe(label);
    expect(trigger.querySelectorAll("svg")).toHaveLength(1);
    expect(trigger.querySelector("svg")).toHaveClass("lucide-chevron-down");
  }
  expect(container.querySelector(".keep-read__aa, .keep-read__music-indicator")).toBeNull();
  expect(music).toHaveAttribute("aria-expanded", "false");
  expect(container.querySelector("audio")).toBeNull(); // no autoplay or streaming soundtrack decoder
  fireEvent.click(music);
  expect(screen.getByRole("button", { name: "Play background music" })).toBeTruthy();
  expect(screen.getByRole("slider", { name: "Background music volume" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reading settings" }));
  expect(music).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("slider", { name: "Background music volume" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Finish reading" }));
  expect(props.onFinish).toHaveBeenCalledOnce();
});

it("lets the reader change and reset all five reading preferences, including across visits", () => {
  const { unmount } = render(<KeepReadLetter {...props} />);
  const letter = screen.getByRole("region", { name: "Read the Keep for Hannah" });
  const trigger = screen.getByRole("button", { name: "Reading settings" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: "Increase text size" }));
  fireEvent.click(screen.getByRole("button", { name: "Increase letter spacing" }));
  fireEvent.click(screen.getByRole("button", { name: "Increase line spacing" }));
  fireEvent.click(screen.getByRole("button", { name: "Sans serif" }));
  fireEvent.click(screen.getByRole("button", { name: "Night" }));
  expect(letter).toHaveAttribute("data-theme", "Night");
  expect(letter).toHaveAttribute("data-font", "Sans serif");
  expect(letter.style.getPropertyValue("--read-font-size")).toBe("27px");
  expect(letter.style.getPropertyValue("--read-letter-spacing")).toBe("0em");
  expect(letter.style.getPropertyValue("--read-line-height")).toBe("1.8");
  fireEvent.keyDown(screen.getByRole("button", { name: "Night" }), { key: "Escape" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(trigger).toHaveFocus();
  unmount();
  render(<KeepReadLetter {...props} />);
  const reopened = screen.getByRole("region", { name: "Read the Keep for Hannah" });
  expect(reopened).toHaveAttribute("data-theme", "Night");
  expect(reopened.style.getPropertyValue("--read-font-size")).toBe("27px");
  fireEvent.click(screen.getByRole("button", { name: "Reading settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(reopened).toHaveAttribute("data-theme", "Ivory");
  expect(reopened).toHaveAttribute("data-font", "Editorial");
  expect(reopened.style.getPropertyValue("--read-font-size")).toBe("24px");
  expect(reopened.style.getPropertyValue("--read-line-height")).toBe("1.55");
});

it("keeps creator previews separate from recipient preferences and supports multiple speakers", () => {
  render(<KeepReadLetter {...props} creatorPreview speakerNames={["Alex", "Andi"]} from="Alex & Andi" />);
  const letter = screen.getByRole("region", { name: "Read the Keep for Hannah" });
  fireEvent.click(screen.getByRole("button", { name: "Reading settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Sepia" }));
  expect(letter).toHaveAttribute("data-theme", "Sepia");
  expect(localStorage.getItem("keep.recipient.read.preferences.v1")).toBeNull();
  expect(within(letter).getByText("Andi")).toHaveClass("keep-read__speaker");
  expect(within(letter).getByText("Alex & Andi")).toHaveClass("keep-read__signature");
});

it("does not show a dangling comma or blank signature when no sender is known", () => {
  const { container } = render(<KeepReadLetter {...props} from="  " />);
  expect(screen.getByText("With love")).toHaveClass("keep-read__signoff");
  expect(container.querySelector(".keep-read__signature")).toBeNull();
});
