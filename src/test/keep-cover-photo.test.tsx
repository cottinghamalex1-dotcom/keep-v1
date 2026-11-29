import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepLibraryCard, type KeepLibraryItem } from "@/components/keep-library-card";
import { KeepMyKeepsCollection } from "@/components/keep-my-keeps-collection";
import {
  coverPhotos,
  loadKeepLibraryThumbnails,
  saveKeepCoverPhoto,
  selectedKeepCover,
} from "@/lib/keep-cover-photo";
import { KeepPublishedExperience } from "@/components/keep-published-experience";
import { KeepFirstPlayReveal } from "@/components/keep-first-play-reveal";
import { newProject } from "@/lib/keep-project";
import { publishedCoverPhotoId } from "../../supabase/functions/keep-publish/schema";
import { SESSION_KEY } from "@/lib/keep-cloud";

const keep: KeepLibraryItem = {
  id: "keep-1",
  recipient_name: "Mom",
  status: "ready",
  recipient_token: "recipient-1",
  published_at: "2026-11-20",
};
const moments = [
  { id: "first", kind: "image", url: "/first.jpg" },
  { id: "video", kind: "video", url: "/movie.mp4" },
  { id: "second", kind: "image", url: "/second.jpg" },
  { id: "missing", kind: "image" },
];
const session = { user: { id: "owner" }, access_token: "token", refresh_token: "refresh" };
const callbacks = () => ({
  onToggle: vi.fn(),
  onCopy: vi.fn(),
  onDelete: vi.fn(),
  onCoverChange: vi.fn(),
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function mockFetch() {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return vi.fn(async (_url: string, options: RequestInit) => {
    if (options.method === "PATCH") {
      const choice = JSON.parse(String(options.body)).cover_photo_id;
      return Response.json([{ id: keep.id, cover_photo_id: choice }]);
    }
    return Response.json({ project: { memories: moments } });
  });
}

describe("finished Keep cover photos", () => {
  it("uses only actual published photos and falls back if the selected photo is removed", () => {
    const photos = coverPhotos([...moments, moments[0]]);
    expect(photos.map((p) => p.id)).toEqual(["first", "second"]);
    expect(selectedKeepCover(photos, "second")?.url).toBe("/second.jpg");
    expect(selectedKeepCover(photos, "removed")?.url).toBe("/first.jpg");
    expect(selectedKeepCover([], "removed")).toBeUndefined();
  });

  it("loads saved selections from the cloud rather than persisting signed URLs", async () => {
    const fetchMock = mockFetch();
    vi.stubGlobal("fetch", fetchMock);
    const result = vi.fn();
    await loadKeepLibraryThumbnails([{ ...keep, cover_photo_id: "second" }], result, () => false);
    expect(result).toHaveBeenCalledWith(keep.id, "/second.jpg");
  });

  it("opens the shared More menu on Home and saves the chosen image only", async () => {
    const fetchMock = mockFetch();
    vi.stubGlobal("fetch", fetchMock);
    const cb = callbacks();
    render(<KeepLibraryCard keep={keep} expanded copied={false} deleting={false} {...cb} />);
    expect(screen.queryByRole("button", { name: "Change cover photo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "Change cover photo" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(await within(dialog).findByRole("button", { name: "Select photo 2" }));
    expect(within(dialog).getByAltText("Cover preview")).toHaveAttribute("src", "/second.jpg");
    expect(within(dialog).queryByRole("button", { name: "Select photo 3" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Save cover photo" }));
    await waitFor(() =>
      expect(cb.onCoverChange).toHaveBeenCalledWith({ id: "second", url: "/second.jpg" }),
    );
    const call = fetchMock.mock.calls.find(([, opts]) => opts.method === "PATCH")!;
    expect(JSON.parse(String(call[1].body))).toEqual({ cover_photo_id: "second" });
    const params = new URL(call[0]).searchParams;
    expect(params.get("owner_id")).toBe("eq.owner");
    expect(params.get("status")).toBe("eq.ready");
    expect(params.get("published_project->memories")).toBe('cs.[{"id":"second","kind":"image"}]');
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("supports resetting to automatic from the full My Keeps archive", async () => {
    vi.stubGlobal("fetch", mockFetch());
    const cb = callbacks();
    const selectedKeep = { ...keep, cover_photo_id: "second" };
    render(
      <KeepMyKeepsCollection
        keeps={[selectedKeep]}
        thumbnails={{ [keep.id]: "/second.jpg" }}
        expandedId={keep.id}
        copiedId={null}
        deletingId={null}
        {...cb}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "Change cover photo" }));
    const dialog = screen.getByRole("dialog");
    const automatic = await within(dialog).findByRole("button", {
      name: "Automatic (first photo)",
    });
    expect(within(dialog).getByAltText("Cover preview")).toHaveAttribute("src", "/second.jpg");
    fireEvent.click(automatic);
    expect(within(dialog).getByAltText("Cover preview")).toHaveAttribute("src", "/first.jpg");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save cover photo" }));
    await waitFor(() =>
      expect(cb.onCoverChange).toHaveBeenCalledWith(selectedKeep, { id: null, url: "/first.jpg" }),
    );
  });

  it("keeps the picker out of drafts", () => {
    render(
      <KeepLibraryCard
        keep={{ ...keep, status: "draft", published_at: null }}
        expanded
        copied={false}
        deleting={false}
        {...callbacks()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("button", { name: "Change cover photo" })).toBeNull();
  });

  it("does not report success if the owner's update matches no current published photo", async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json([])),
    );
    await expect(saveKeepCoverPhoto(keep.id, "second")).rejects.toThrow("may have changed");
  });

  it("shows a clear error without closing or updating the card after a failed save", async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, opts) =>
        opts.method === "PATCH"
          ? Response.json({}, { status: 403 })
          : Response.json({ project: { memories: moments } }),
      ),
    );
    const cb = callbacks();
    render(<KeepLibraryCard keep={keep} expanded copied={false} deleting={false} {...cb} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "Change cover photo" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(await within(dialog).findByRole("button", { name: "Select photo 2" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save cover photo" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("couldn't be saved");
    expect(cb.onCoverChange).not.toHaveBeenCalled();
  });
});

describe("one cover across recipient and library views", () => {
  const media = [
    { id: "first", kind: "image" as const, source: "upload" as const, url: "/first.jpg" },
    { id: "video", kind: "video" as const, source: "upload" as const, url: "/movie.mp4" },
    { id: "second", kind: "image" as const, source: "upload" as const, url: "/second.jpg" },
  ];
  const project = {
    ...newProject(),
    recipientName: "Emma",
    memories: media,
    voiceDuration: 100,
    coverPhotoId: "second",
  };

  it("resolves only existing published image IDs, never video or removed IDs", () => {
    expect(publishedCoverPhotoId(media, "second")).toBe("second");
    expect(publishedCoverPhotoId(media, "video")).toBeNull();
    expect(publishedCoverPhotoId(media, "removed")).toBeNull();
    expect(publishedCoverPhotoId(media, null)).toBeNull();
  });

  it("shows the same selected image as the home and archive thumbnails without changing media order", async () => {
    const fetchMock = mockFetch();
    vi.stubGlobal("fetch", fetchMock);
    const result = vi.fn();
    await loadKeepLibraryThumbnails(
      [{ ...keep, cover_photo_id: project.coverPhotoId }],
      result,
      () => false,
    );
    const { container } = render(
      <KeepPublishedExperience project={project} experienceKey="recipient" />,
    );
    const image = container.querySelector(".keep-first-play__cover");
    expect(image).toHaveAttribute("src", result.mock.calls[0]?.[1]);
    expect(image).toHaveAttribute("alt", "");
    expect(container.querySelector(".keep-first-play__scrim")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Emma" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Experience your Keep" })).toBeEnabled();
    expect(project.memories.map((m) => m.id)).toEqual(["first", "video", "second"]);
  });

  it.each([null, "removed", "video"] as const)(
    "uses the first photo for an automatic or invalid cover (%s)",
    (coverPhotoId) => {
      const { container } = render(
        <KeepPublishedExperience
          project={{ ...project, coverPhotoId }}
          experienceKey="recipient"
        />,
      );
      expect(container.querySelector(".keep-first-play__cover")).toHaveAttribute(
        "src",
        "/first.jpg",
      );
    },
  );

  it("keeps the clean ivory screen and tappable button when no photos are available", () => {
    const { container } = render(
      <KeepPublishedExperience
        project={{ ...project, memories: [media[1]!] }}
        experienceKey="recipient"
      />,
    );
    expect(container.querySelector(".keep-first-play--photo")).toBeNull();
    expect(screen.getByRole("button", { name: "Experience your Keep" })).toBeEnabled();
  });

  it("falls back gracefully if a signed photo fails to load and supports a changed photo", () => {
    const onOpen = vi.fn();
    const { container, rerender } = render(
      <KeepFirstPlayReveal
        name="Emma"
        coverPhotoUrl="/bad.jpg"
        onOpen={onOpen}
        showExperienceNotice
      />,
    );
    fireEvent.error(container.querySelector(".keep-first-play__cover")!);
    expect(container.querySelector(".keep-first-play--photo")).toBeNull();
    expect(screen.getByRole("heading", { name: "Emma" })).toBeInTheDocument();
    rerender(
      <KeepFirstPlayReveal
        name="Emma"
        coverPhotoUrl="/good.jpg"
        onOpen={onOpen}
        showExperienceNotice
      />,
    );
    expect(container.querySelector(".keep-first-play__cover")).toHaveAttribute("src", "/good.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Experience your Keep" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
