import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attachSharePreviewMeta, recipientPreviewImage, selectShareCover, sharePreviewMeta,
} from "@/lib/keep-share-preview";

const origin = "https://open.mykeepcard.com/recipient";
const token = "v1.test";
const signed = (name: string) => `https://lwkzhpwugtosbidxvdcr.supabase.co/storage/v1/object/sign/keep-media/${name}?token=private`;
const first = { id: "first", kind: "image", url: signed("first") };
const cover = { id: "cover", kind: "image", url: signed("cover") };
const video = { id: "video", kind: "video", url: signed("video") };
const resolution = (project = { coverPhotoId: "cover", memories: [video, first, cover] }) =>
  new Response(JSON.stringify({ project, expiresAt: Date.now() + 500000 }));
const imageRequest = () => new Request(origin + "?view=" + token + "&thumbnail=1");
afterEach(() => vi.unstubAllGlobals());

describe("private personalized shared-link previews", () => {
  it("uses the selected published image and falls back to the first photo, never a video", () => {
    expect(selectShareCover({ coverPhotoId: "cover", memories: [video, first, cover] })).toBe(cover.url);
    expect(selectShareCover({ coverPhotoId: "video", memories: [video, first, cover] })).toBe(first.url);
    expect(selectShareCover({ memories: [video] })).toBeNull();
    expect(selectShareCover({ memories: [{ ...first, url: "https://example.com/unsafe" }] })).toBeNull();
  });
  it("publishes image metadata in the original HTML without revealing private storage URLs", async () => {
    const fetcher = vi.fn().mockResolvedValue(resolution());
    vi.stubGlobal("fetch", fetcher);
    const meta = await sharePreviewMeta(new Request(origin + "?view=" + token));
    expect(meta).toContain('property="og:image"');
    expect(meta).toContain("view=v1.test&amp;thumbnail=1");
    expect(meta).not.toContain("supabase");
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({ action: "resolve", token, includeArchive: false });
    const response = await attachSharePreviewMeta(new Response("<html><head><title>A Keep for you</title></head><body>Keep</body></html>", {
      headers: { "content-type": "text/html", "cache-control": "private, no-store", "content-length": "10" },
    }), meta);
    const html = await response.text();
    expect(html).toContain(meta + "</head>");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.has("content-length")).toBe(false);
  });
  it("does not resolve owner previews or permanent card credentials", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    for (const query of ["?owner=123", "?keep=123", "?view=v1.test&owner=123", "?view=v1.test&preview=true"]) {
      expect(await sharePreviewMeta(new Request(origin + query))).toBe("");
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("fails closed for rejected or expired grants, missing photos or outages", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    fetcher.mockResolvedValueOnce(new Response("expired", { status: 410 }));
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ project: { memories: [cover] }, expiresAt: Date.now() - 1 })));
    fetcher.mockResolvedValueOnce(resolution({ coverPhotoId: "", memories: [video] }));
    fetcher.mockRejectedValueOnce(new Error("network"));
    for (let i = 0; i < 4; i++) expect(await sharePreviewMeta(new Request(origin + "?view=" + token))).toBe("");
  });
  it("revalidates the grant before serving only the cover image with no-store headers", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(resolution()).mockResolvedValueOnce(
      new Response("image pixels", { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } }),
    ).mockResolvedValueOnce(new Response("expired", { status: 410 }));
    vi.stubGlobal("fetch", fetcher);
    const response = await recipientPreviewImage(imageRequest());
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-type")).toBe("image/jpeg");
    expect(response?.headers.get("cache-control")).toContain("no-store");
    expect(await response?.text()).toBe("image pixels");
    expect(fetcher.mock.calls[1]![0]).toBe(cover.url);
    expect((await recipientPreviewImage(imageRequest()))?.status).toBe(404);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("never exposes active content or exchanges card tokens on the image endpoint", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(resolution()).mockResolvedValueOnce(
      new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }),
    );
    vi.stubGlobal("fetch", fetcher);
    expect((await recipientPreviewImage(imageRequest()))?.status).toBe(404);
    expect((await recipientPreviewImage(new Request(origin + "?keep=raw&thumbnail=1")))?.status).toBe(404);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
