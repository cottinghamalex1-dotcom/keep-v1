import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepSaveAndPurchase } from "@/routes/checkout";
import { KeepFinishingDialog } from "@/components/keep-finishing-dialog";
import { keepCheckoutPath, loadCheckoutKeep, type CheckoutKeep } from "@/lib/keep-checkout";

const keepId = "00000000-1111-2222-3333-444444444444";
const keep: CheckoutKeep = {
  id: keepId, recipient_name: "Mom", recipient_token: "private",
  published_project: {musicMood:"Intentional", audioMix:{musicMuted:true}, voiceMode:"solo"},
};
vi.mock("@/lib/keep-cloud", () => ({
  activeKeepSession: async () => ({access_token:"token",user:{id:"owner"}}),
}));
const response = (data:unknown, status=200) => new Response(JSON.stringify(data),{status});
describe("online-first saving and purchase handoff",()=>{
  beforeEach(()=>{ sessionStorage.clear(); });
  afterEach(()=>{ cleanup();vi.unstubAllGlobals(); });
  it("shows real upload progress on the final words screen without making any render requests",()=>{
    const fetchMock=vi.fn();
    vi.stubGlobal("fetch",fetchMock);
    render(<><h1>Choose your opening and closing lines.</h1><KeepFinishingDialog savingStatus="Saving memories 2 of 4…"/></>);
    expect(screen.getByRole("dialog",{name:"Bringing it all together."})).toBeInTheDocument();
    expect(screen.getByRole("progressbar",{name:"Saving media"})).toHaveAttribute("aria-valuenow","50");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("makes checkout available immediately for a published Keep without calling Shotstack",()=>{
    const fetchMock=vi.fn();
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepSaveAndPurchase keep={keep}/>);
    expect(screen.getByRole("group",{name:"Keep package"})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Checkout opening soon"})).toBeDisabled();
    expect(screen.getByRole("link", {name:/Edit opening, closing & card/})).toHaveAttribute("href", "/?edit="+keepId+"&final=1");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("preserves archived MP4 downloads, but only checks when the creator opens the link section",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(response({project:{renderedVideoUrl:"https://example.test/private.mp4"}}));
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepSaveAndPurchase keep={keep}/>);
    expect(fetchMock).not.toHaveBeenCalled();
    const summary=screen.getByText("Experience your Keep & share its link");
    const details=summary.closest("details")!;
    details.open=true;
    fireEvent(details,new Event("toggle"));
    expect(await screen.findByRole("link",{name:"Download previously saved film"})).toHaveAttribute("href","https://example.test/private.mp4");
    expect(fetchMock.mock.calls[0]![0]).toContain("/keep-publish");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({action:"resolve",token:"private"});
    expect(screen.getByRole("link",{name:"Experience your Keep"})).toHaveAttribute("href","/recipient?keep=private&preview=true");
  });
  it("does not block checkout if the optional archive lookup fails",async()=>{
    const fetchMock=vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepSaveAndPurchase keep={keep}/>);
    const details=screen.getByText("Experience your Keep & share its link").closest("details")!;
    details.open=true;
    fireEvent(details,new Event("toggle"));
    await waitFor(()=>expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByRole("group",{name:"Keep package"})).toBeInTheDocument();
    expect(screen.queryByRole("link",{name:/Download previously/})).toBeNull();
  });
  it("still requires Signature for multiple voices and preserves the current price",()=>{
    render(<KeepSaveAndPurchase keep={{...keep,published_project:{...keep.published_project,voiceMode:"together",contributors:[{},{}]}}}/>);
    expect(screen.getByRole("button",{name:/Signature Keep/})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByText("$99.00")).toBeInTheDocument();
    expect(screen.getByRole("button",{name:/Basic Keep/})).toBeDisabled();
  });
  it("verifies the saved online sources when reopening checkout, without resolving an MP4",async()=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(response([keep]))
      .mockResolvedValueOnce(response({project:{voiceUrl:"/voice.wav",memories:[{url:"/moment.jpg"}]}}));
    vi.stubGlobal("fetch",fetchMock);
    expect(await loadCheckoutKeep(keepId)).toEqual(keep);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({action:"resolve",token:"private",includeArchive:false});
    expect(fetchMock.mock.calls.every(([url])=>!String(url).includes("/keep-render"))).toBe(true);
  });
  it("does not open checkout if the saved voice or source media is missing",async()=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(response([keep]))
      .mockResolvedValueOnce(response({project:{memories:[{url:"/moment.jpg"}]}}));
    vi.stubGlobal("fetch",fetchMock);
    await expect(loadCheckoutKeep(keepId)).rejects.toThrow("could not be verified");
  });
  it("checks ownership before triggering any render",async()=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(response([]));
    vi.stubGlobal("fetch",fetchMock);
    await expect(loadCheckoutKeep(keepId)).rejects.toThrow("hasn't been saved");
    const url=new URL(fetchMock.mock.calls[0]![0]);
    expect(url.searchParams.get("id")).toBe("eq."+keepId);
    expect(url.searchParams.get("owner_id")).toBe("eq.owner");
    expect(keepCheckoutPath(keepId)).toBe("/checkout?keep="+keepId);
  });
});
