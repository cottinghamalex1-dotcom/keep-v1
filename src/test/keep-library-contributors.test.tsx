import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepLibraryCard, type KeepLibraryItem } from "@/components/keep-library-card";
import { KeepMyKeepsCollection } from "@/components/keep-my-keeps-collection";
import { additionalContributorLabel, keepLibraryContributorLabel } from "@/lib/keep-library-contributors";

const keep: KeepLibraryItem = {
  id: "keep-1", recipient_name: "Mom", occasion: "Birthday",
  status: "ready", recipient_token: "private-link", published_at: "2026-11-30",
};
const contributors = [
  { id: "creator", name: "Creator" },
  { id: "guest-1", name: " Jordan " },
  { id: "guest-2", name: "Taylor" },
];

const callbacks = { onToggle: vi.fn(), onCopy: vi.fn(), onDelete: vi.fn() };
function HomeCard({ item }: { item: KeepLibraryItem }) {
  return <KeepLibraryCard keep={item} expanded={false} copied={false} deleting={false} {...callbacks} />;
}
function ArchiveCard({ item }: { item: KeepLibraryItem }) {
  return <KeepMyKeepsCollection keeps={[item]} thumbnails={{}} expandedId={null} copiedId={null} deletingId={null} {...callbacks} />;
}
afterEach(cleanup);

describe("Contributor names on creation cards", () => {
  it.each([HomeCard, ArchiveCard])("displays extra participants in the collapsed card (%p)", Card => {
    render(<Card item={{ ...keep, published_project: { voiceMode: "together", contributors } }} />);
    const label = screen.getByText("With Jordan, Taylor");
    expect(label).toHaveClass("text-[10px]", "break-words");
    expect(label).not.toHaveClass("truncate");
    expect(screen.getByRole("button", { name: "Options for Mom" })).toContainElement(label);
    expect(screen.queryByText(/With Creator/)).toBeNull();
  });

  it.each([HomeCard, ArchiveCard])("shows named contributors on unfinished Keeps (%p)", Card => {
    render(<Card item={{ ...keep, status: "draft", published_at: null, voice_mode: "together", draft_contributors: contributors }} />);
    expect(screen.getByText("With Jordan, Taylor")).toBeInTheDocument();
  });

  it.each([HomeCard, ArchiveCard])("does not label solo or legacy solo Keeps as collaborative (%p)", Card => {
    const { rerender } = render(<Card item={{ ...keep, published_project: { voiceMode: "solo", contributors } }} />);
    expect(screen.queryByText(/^With /)).toBeNull();
    rerender(<Card item={keep} />);
    expect(screen.queryByText("Collaborative Keep")).toBeNull();
  });

  it("uses the published roster rather than the newer uncommitted draft roster", () => {
    expect(keepLibraryContributorLabel({
      ...keep, published_project: { voiceMode: "together", contributors },
      voice_mode: "solo", draft_contributors: [],
    })).toBe("With Jordan, Taylor");
  });

  it("reads a draft roster when an older publication has no roster", () => {
    expect(keepLibraryContributorLabel({
      ...keep, published_project: { voiceMode: "together" }, draft_contributors: contributors,
    })).toBe("With Jordan, Taylor");
  });

  it("does not show stale names after switching to solo", () => {
    expect(additionalContributorLabel("solo", contributors, true)).toBeUndefined();
  });

  it("does not print blank names or invent participants for incomplete collaboration", () => {
    expect(additionalContributorLabel("together", [{ name: "Creator" }, { name: " " }, { name: "Jordan" }])).toBe("With Jordan");
    expect(additionalContributorLabel("together", [{ name: "Creator" }, { name: "" }])).toBe("Collaborative Keep");
    expect(additionalContributorLabel(undefined, undefined, true)).toBe("Collaborative Keep");
    expect(additionalContributorLabel(undefined, undefined)).toBeUndefined();
  });
});
