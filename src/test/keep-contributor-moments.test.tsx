import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepContributorMoments } from "@/components/keep-contributor-moments";
import { listRemoteMedia, type RemoteMediaItem } from "@/lib/keep-remote";
import type { MediaItem } from "@/lib/keep-project";
vi.mock("@/lib/keep-remote", () => ({ listRemoteMedia: vi.fn() }));
const photo = (id: string, contributorName: string): RemoteMediaItem => ({ id, contributorId: contributorName, contributorName, kind: "image", name: id + ".jpg", mimeType: "image/jpeg", bytes: 1000, durationSec: null, signedUrl: "/old/" + id, uploadedAt: "2026-11-30" });
const shared = [photo("one", "Diane"), photo("two", "Mark"), { ...photo("selfie", "Mark"), purpose: "selfie" as const }];
const present: MediaItem = { id: "local", kind: "image", source: "upload", url: "/local", remoteMediaId: "one" };
beforeEach(() => { vi.mocked(listRemoteMedia).mockReset(); vi.mocked(listRemoteMedia).mockResolvedValue({ media: shared }); });
afterEach(cleanup);
describe("contributor photo recovery", () => {
  it("lists original uploads by contributor and re-signs selected missing media without duplicating current photos", async () => {
    const onImport = vi.fn(async () => 1);
    const onReview = vi.fn();
    render(<KeepContributorMoments keepId="keep" moments={[present]} onImport={onImport} onReview={onReview} onClose={() => {}}/>);
    expect(await screen.findByText("Diane", {exact:false})).toBeInTheDocument();
    expect(screen.getByRole("checkbox", {name:"Select one.jpg from Diane"})).toBeDisabled();
    expect(screen.queryByRole("checkbox", {name:/selfie/})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name:"Select all not in film"}));
    vi.mocked(listRemoteMedia).mockResolvedValueOnce({media: shared.map(item => ({...item, signedUrl:"/fresh/"+item.id}))});
    fireEvent.click(screen.getByRole("button", {name:"Add 1 selected moment"}));
    await waitFor(() => expect(onImport).toHaveBeenCalledWith([expect.objectContaining({id:"two", signedUrl:"/fresh/two"})]));
    fireEvent.click(await screen.findByRole("button", {name:"Review photo & video framing"}));
    expect(onReview).toHaveBeenCalledOnce();
  });
  it("does not import if a selected source is no longer available", async () => {
    const onImport = vi.fn(async () => 0);
    render(<KeepContributorMoments keepId="keep" moments={[]} onImport={onImport} onReview={() => {}} onClose={() => {}}/>);
    fireEvent.click(await screen.findByRole("checkbox", {name:"Select one.jpg from Diane"}));
    vi.mocked(listRemoteMedia).mockResolvedValueOnce({media:[]});
    fireEvent.click(screen.getByRole("button", {name:"Add 1 selected moment"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer available");
    expect(onImport).not.toHaveBeenCalled();
  });
});
