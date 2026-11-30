import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepDetailsDialog } from "@/components/keep-details-dialog";
import type { KeepLibraryItem } from "@/components/keep-library-card";
import { loadKeepDetails, savedKeepCounts, savedKeepFilmSeconds } from "@/lib/keep-details";

vi.mock("@/lib/keep-cloud", () => ({
  activeKeepSession: async () => ({ access_token: "owner-token", user: { id: "owner-1" } }),
}));
const keep: KeepLibraryItem = {
  id: "mom",
  recipient_name: "Mom",
  occasion: "Thank You",
  status: "ready",
  recipient_token: "recipient-token",
  created_at: "2026-11-28",
  published_at: "2026-11-28",
  published_project: {
    voiceMode: "together",
    contributors: [
      { id: "a", name: "Alex" },
      { id: "h", name: "Hannah" },
    ],
    paragraphSpeakers: ["a", "h", "a"],
    messageParagraphs: ["We love you.", "You've always been there.", "Thank you, Mom."],
    openingMessage: "Thanks for being so good with our kids!",
    closingLine: "We love you.",
    voiceDuration: 90,
    memories: [
      { id: "photo", kind: "image", source: "upload", zoom: 1.5, motion: "in", transition: "fade" },
      { id: "video", kind: "video", source: "upload", videoDurationSec: 5 },
      { id: "selfie", kind: "video", source: "upload", isSelfie: true, selfieRole: "outro" },
      { id: "text", kind: "image", source: "text" },
    ],
    captionStyle: "Reel",
    captionPosition: "middle",
    captionSize: 120,
    captionLines: 3,
    visualStyle: "Natural",
    musicMood: "Warm + Nostalgic",
    voiceVolume: 70,
    musicVolume: 35,
    audioMix: {
      voiceTone: "warm",
      musicMuted: false,
      voiceMuted: false,
      ducking: true,
      fadeIn: 2.5,
      fadeOut: 3,
    },
    cardEngraving: ["MOM", "FROM ALEX & HANNAH", "2026"],
    engraveOpeningMessage: true,
  },
};
const response = (body: unknown) => new Response(JSON.stringify(body));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Private Keep details", () => {
  it("shows accurate saved settings, private notes, contributor-ordered transcript and film status without starting a render", async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url.includes("/rest/v1/keeps?")
        ? response([
            {
              published_project: keep.published_project,
              intent: "Thank her for caring for our kids",
              feelings: ["Loved", "Appreciated"],
              relationship: "Parent",
              recording_location: "remote",
              message_source: "ai",
              interview_summary: "Family memories",
              contributors: [
                {
                  id: "a",
                  name: "Alex",
                  story: {
                    relationship: "Son",
                    interviewMode: "guided",
                    answers: [{ transcript: "private raw interview" }],
                  },
                },
              ],
            },
          ])
        : response({ project: {voiceUrl:"/voice.wav",memories:[{url:"/photo.jpg"}],renderedVideoUrl: "https://example.com/film.mp4"} }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<KeepDetailsDialog keep={keep} />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    const dialog = screen.getByRole("dialog", { name: "Details" });
    expect(within(dialog).getByText("For Mom")).toBeInTheDocument();
    const stats = within(dialog).getByLabelText("Keep at a glance");
    expect(stats).toHaveTextContent("1Photos");
    expect(stats).toHaveTextContent("2Video clips");
    expect(within(dialog).getByText("Reel")).toBeInTheDocument();
    expect(within(dialog).getByText("120%")).toBeInTheDocument();
    expect(within(dialog).getByText("Warm + Nostalgic")).toBeInTheDocument();
    expect(within(dialog).getByText("Warm")).toBeInTheDocument();
    expect(within(dialog).getByText("FROM ALEX & HANNAH")).toBeInTheDocument();
    expect(
      await within(dialog).findByText("Thank her for caring for our kids"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Loved")).toBeInTheDocument();
    expect(within(dialog).getByText("Appreciated")).toBeInTheDocument();
    expect(within(dialog).getByText("Family memories")).toBeInTheDocument();
    expect(within(dialog).queryByText("private raw interview")).toBeNull();
    const transcript = within(dialog)
      .getByRole("heading", { name: "The words you kept" })
      .closest("section")!;
    expect([...transcript.querySelectorAll("h4")].map((h) => h.textContent)).toEqual([
      "Alex",
      "Hannah",
      "Alex",
    ]);
    expect(await within(dialog).findByText("Keep ready to experience")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Keep & card options" })).toHaveAttribute(
      "href",
      "/checkout?keep=mom",
    );
    const notesRequest = fetchMock.mock.calls.find(([url]) => url.includes("/rest/v1/keeps?"))!;
    expect(new URL(notesRequest[0]).searchParams.get("owner_id")).toBe("eq.owner-1");
    expect(new URL(notesRequest[0]).searchParams.get("id")).toBe("eq.mom");
    expect(notesRequest[1]?.headers).toMatchObject({ Authorization: "Bearer owner-token" });
    expect(
      fetchMock.mock.calls
        .filter(([url]) => url.includes("/functions/v1/keep-render"))
        .map(([, init]) => JSON.parse(String(init?.body)).action),
    ).toEqual([]);
    const back = within(dialog).getByRole("button", { name: "Back to your Keeps" });
    expect(back).toHaveClass("keep-home-create-cta", "keep-library-view-button");
    expect(back).not.toHaveClass("keep-premium-action");
    expect(back.querySelector(".keep-library-view-button__content")).toHaveTextContent(
      "Back to your Keeps",
    );
    fireEvent.click(back);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Details" })).toHaveFocus());
  });

  it("does not fabricate zero counts or settings for older Keeps, and handles a notes/status failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(
      <KeepDetailsDialog
        keep={{ ...keep, published_project: { openingMessage: "My old story" } }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    const dialog = screen.getByRole("dialog", { name: "Details" });
    expect(within(dialog).getByLabelText("Keep at a glance")).toHaveTextContent(
      "—Approx. film length—Photos—Video clips",
    );
    expect(within(dialog).getByText("My old story")).toBeInTheDocument();
    expect(
      await within(dialog).findByText(/Creation notes couldn’t be loaded/),
    ).toBeInTheDocument();
    expect(await within(dialog).findByText("Keep status unavailable")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Refresh Keep status" })).toBeEnabled();
  });

  it("retains same-snapshot prior-render availability", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("/rest/v1/keeps?")
        ? response([{ published_project: keep.published_project }])
        : url.includes("/keep-render")
          ? response({ status: "not_started" })
          : response({ project: {voiceUrl:"/voice.wav",memories:[{url:"/photo.jpg"}],renderedVideoUrl: "https://example.com/prior.mp4" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<KeepDetailsDialog keep={keep} />);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(await screen.findByText("Keep ready to experience")).toBeInTheDocument();
    expect(
      screen.getByText(/A previously saved MP4 is also available/),
    ).toBeInTheDocument();
  });

  it("counts actual saved visual clips, excluding generated text, and calculates length with the canonical opening and ending", () => {
    expect(savedKeepCounts(keep.published_project!)).toEqual({
      photos: 1,
      videos: 2,
      selfies: 1,
      samples: 0,
    });
    expect(savedKeepCounts({})).toBeUndefined();
    expect(savedKeepFilmSeconds({ voiceDuration: 90, openingMessage: "" })).toBe(104);
    expect(savedKeepFilmSeconds({})).toBeUndefined();
  });

  it("rejects missing owner-filtered records", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([])));
    await expect(loadKeepDetails("other", new AbortController().signal)).rejects.toThrow(
      "no longer available",
    );
  });
});
