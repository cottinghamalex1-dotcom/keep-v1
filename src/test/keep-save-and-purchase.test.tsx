import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepSaveAndPurchase } from "@/routes/checkout";
import { KeepFinishingDialog } from "@/components/keep-finishing-dialog";
import { keepCheckoutPath, loadCheckoutKeep, type CheckoutKeep } from "@/lib/keep-checkout";

const keepId = "00000000-1111-2222-3333-444444444444";
const keep: CheckoutKeep = {
  id: keepId, recipient_name: "Mom",
  published_project: {musicMood:"Intentional", audioMix:{musicMuted:true}, voiceMode:"solo"},
};
vi.mock("@/lib/keep-cloud", () => ({
  activeKeepSession: async () => ({access_token:"token",user:{id:"owner"}}),
}));
const savedKeep = {...keep,published_at:"2026-12-16T19:00:00Z"};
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
  it("shows a saved confirmation without a duplicate package picker or Shotstack",()=>{
    const fetchMock=vi.fn();
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepSaveAndPurchase keep={keep}/>);
    expect(screen.queryByRole("group",{name:"Keep package"})).toBeNull();
    expect(screen.queryByRole("button",{name:"Checkout opening soon"})).toBeNull();
    expect(screen.getByRole("link", {name:/Edit opening, closing & card/})).toHaveAttribute("href", "/?edit="+keepId+"&final=1");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("preserves archived MP4 downloads, but only checks when the creator opens the archive section",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(response({project:{renderedVideoUrl:"https://example.test/private.mp4"}}));
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepSaveAndPurchase keep={keep}/>);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("link",{name:"Preview Keep"})).toHaveAttribute("href","/recipient?owner="+keepId);
    expect(screen.getByRole("button",{name:"Share Keep"})).toBeInTheDocument();
    const summary=screen.getByText("Previously saved film");
    const details=summary.closest("details")!;
    details.open=true;
    fireEvent(details,new Event("toggle"));
    expect(await screen.findByRole("link",{name:"Download previously saved film"})).toHaveAttribute("href","https://example.test/private.mp4");
    expect(fetchMock.mock.calls[0]![0]).toContain("/keep-publish");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({action:"resolve-owner",keepId});
    expect(screen.getByRole("link",{name:"Preview Keep"})).toHaveAttribute("href","/recipient?owner="+keepId);
  });
  it("does not block checkout if the optional archive lookup fails",async()=>{
    const fetchMock=vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepSaveAndPurchase keep={keep}/>);
    const details=screen.getByText("Previously saved film").closest("details")!;
    details.open=true;
    fireEvent(details,new Event("toggle"));
    await waitFor(()=>expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole("group",{name:"Keep package"})).toBeNull();
    expect(screen.queryByRole("link",{name:/Download previously/})).toBeNull();
  });
  it("does not ask collaborative Keeps to buy a second package",()=>{
    render(<KeepSaveAndPurchase keep={{...keep,published_project:{...keep.published_project,voiceMode:"together",contributors:[{},{}]}}}/>);
    expect(screen.queryByRole("button",{name:/Signature Keep/})).toBeNull();
    expect(screen.queryByRole("button",{name:/Basic Keep/})).toBeNull();
  });
  it("verifies the saved online sources when reopening checkout, without resolving an MP4",async()=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(response([savedKeep]))
      .mockResolvedValueOnce(response({project:{voiceUrl:"/voice.wav",memories:[{url:"/moment.jpg"}]}}));
    vi.stubGlobal("fetch",fetchMock);
    expect(await loadCheckoutKeep(keepId)).toEqual(savedKeep);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({action:"resolve-owner",keepId,includeArchive:false});
    expect(fetchMock.mock.calls.every(([url])=>!String(url).includes("/keep-render"))).toBe(true);
  });
  it("uses the selected verified cover rather than the first photo",async()=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(response([savedKeep]))
      .mockResolvedValueOnce(response({project:{voiceUrl:"/voice.wav",coverPhotoId:"chosen",memories:[{id:"first",kind:"image",url:"/first.jpg"},{id:"chosen",kind:"image",url:"/chosen.jpg"}]}}));
    vi.stubGlobal("fetch",fetchMock);
    expect((await loadCheckoutKeep(keepId)).completionCoverUrl).toBe("/chosen.jpg");
  });
  it("does not open checkout if the saved voice or source media is missing",async()=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(response([savedKeep]))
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

describe("post-save recovery", () => {
  afterEach(()=>{cleanup();vi.unstubAllGlobals();});
  const published={...keep,published_at:"2026-12-07T23:48:58Z"};
  it("returns the verified saved film without depending on production review",async()=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(response([published]))
      .mockResolvedValueOnce(response({project:{voiceUrl:"/voice.wav",memories:[{kind:"image",url:"/moment.jpg"}]}}));
    vi.stubGlobal("fetch",fetchMock);
    expect((await loadCheckoutKeep(keepId)).id).toBe(keepId);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("keeps the completed film visible when card review fails and retries only review",async()=>{
    const fetchMock=vi.fn().mockRejectedValueOnce(new TypeError("Load failed"))
      .mockResolvedValueOnce(response({classification:"simulated_order",approved:false}));
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepSaveAndPurchase keep={published}/>);
    expect(screen.getByRole("heading",{name:"Your Keep is ready."})).toBeInTheDocument();
    expect(await screen.findByRole("button",{name:"Retry card review"})).toBeInTheDocument();
    expect(screen.queryByText("Load failed")).not.toBeInTheDocument();
    expect(screen.getByRole("link",{name:"Preview Keep"})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:/Approve & send/})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Retry card review"}));
    expect(await screen.findByRole("button",{name:"Send to production"})).toBeInTheDocument();
    expect(screen.getByRole("link",{name:"Back to editor"})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:/Approve & send/})).toBeNull();
    expect(fetchMock.mock.calls.every(([url,init])=>String(url).includes("/keep-production")&&JSON.parse(init.body).action==="preview")).toBe(true);
  });
  it("opens final review for a deferred sandbox order, then only sends on explicit consent",async()=>{
    const review={classification:"simulated_order",revision:"revision",digest:"digest",approved:false,artworks:[{design:{variant:"signature"},quantity:3,artwork:{svg:"<svg></svg>",warnings:[]}}],shipping:{name:"Test",address1:"123 Test",city:"Test",region:"MI",postalCode:"12345",country:"US"}};
    const fetchMock=vi.fn().mockResolvedValueOnce(response(review)).mockResolvedValueOnce(response({classification:"simulated_approved",approved:true}));
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepSaveAndPurchase keep={published} promptReview/>);
    expect(await screen.findByRole("dialog",{name:"One final look."})).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button",{name:"Not yet — save for later"}));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button",{name:"Send to production"}));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button",{name:"Confirm & send to production"}));
    expect(await screen.findByText("Sent to simulated production")).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Send to production"})).toBeNull();
  });
  it("preserves genuine production approval for a verified customer",async()=>{
    const fetchMock=vi.fn().mockResolvedValueOnce(response({classification:"published_customer",revision:"revision",digest:"digest",approved:false,artworks:[{design:{variant:"signature"},quantity:3,artwork:{svg:"<svg></svg>",warnings:[]}}],shipping:{name:"Test",address1:"123 Test",city:"Test",region:"MI",postalCode:"12345",country:"US"}}))
      .mockResolvedValueOnce(response({classification:"production_approved",approved:true}));
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepSaveAndPurchase keep={published}/>);
    fireEvent.click(await screen.findByRole("button",{name:"Send to production"}));
    const approve=screen.getByRole("button",{name:"Confirm & send to production"});
    expect(approve).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(approve);
    expect(await screen.findByText("Sent to production")).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({action:"approve",keepId,revision:"revision",digest:"digest"});
    expect(screen.queryByRole("link",{name:"Back to editor"})).toBeNull();
  });
});
