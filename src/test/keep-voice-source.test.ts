import { afterEach, describe, expect, it, vi } from "vitest";
import { getBlob } from "@/lib/keep-media-store";
import { readVoiceSourceBlob } from "@/lib/keep-voice-source";

vi.mock("@/lib/keep-media-store", () => ({ getBlob: vi.fn() }));

describe("reading the original voice for saving", () => {
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });
  it("uses the stored original when available", async () => {
    const voice = new Blob(["voice"], { type: "audio/wav" });
    vi.mocked(getBlob).mockResolvedValue(voice);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await readVoiceSourceBlob("original", "blob:voice")).toBe(voice);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("recovers exact preview bytes when IndexedDB is unavailable", async () => {
    const voice = new Blob(["voice"], { type: "audio/wav" });
    vi.mocked(getBlob).mockResolvedValue(null);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: async () => voice }));
    expect(await readVoiceSourceBlob("original", "blob:voice")).toBe(voice);
  });
  it("never substitutes another recording or accepts an empty source", async () => {
    vi.mocked(getBlob).mockResolvedValue(null);
    const fetch = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob([]) });
    vi.stubGlobal("fetch", fetch);
    expect(await readVoiceSourceBlob("missing", "https://external.invalid/file")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(await readVoiceSourceBlob("missing", "blob:missing")).toBeNull();
  });
});
