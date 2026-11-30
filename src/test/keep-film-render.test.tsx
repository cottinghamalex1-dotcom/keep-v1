import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeepFilmRender } from "@/components/keep-film-render";

vi.mock("@/lib/keep-cloud", () => ({
  activeKeepSession: async () => ({ access_token: "test-token" }),
}));

const response = (data: unknown) => new Response(JSON.stringify(data));
const renderFilm = () => render(<KeepFilmRender keepId="test-keep" musicMood="Intentional" />);
const flush = async () => { await act(async () => {}); };

describe("finished Keep film recovery", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does not offer another render until the current job status is confirmed", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(response({status: "rendering", providerStatus: "rendering"}));
    vi.stubGlobal("fetch", fetchMock);
    renderFilm();
    await flush();
    expect(screen.queryByRole("button", {name: "Render my 1080p film"})).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't check the saved film");
    fireEvent.click(screen.getByRole("button", {name: "Check film status"}));
    await flush();
    expect(screen.getByRole("status")).toHaveTextContent("Preparing your finished MP4");
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).action)).toEqual(["status", "status"]);
  });

  it("recovers after a temporary polling failure without another render request", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({status: "rendering", providerStatus: "rendering"}))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(response({status: "ready", videoUrl: "https://example.com/private-film.mp4"}));
    vi.stubGlobal("fetch", fetchMock);
    renderFilm();
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
    expect(screen.getByRole("alert")).toHaveTextContent("automatically");
    await act(async () => { await vi.advanceTimersByTimeAsync(14000); });
    expect(screen.getByLabelText("Completed, seekable Keep film")).toHaveAttribute("src", "https://example.com/private-film.mp4");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).action)).toEqual(["status", "status", "status"]);
  });

  it("exposes a render button only after the service reports not_started", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({status: "not_started"}));
    vi.stubGlobal("fetch", fetchMock);
    renderFilm();
    expect(screen.getByRole("button", {name: "Checking saved film…"})).toBeDisabled();
    await flush();
    expect(screen.getByRole("button", {name: "Render my 1080p film"})).toBeEnabled();
  });
  it("offers a new render, not a saving recovery, when submission was rejected", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({
      status:"failed", id:"failed-job", hasProviderRender:false, error:"Could not submit the film."
    }));
    vi.stubGlobal("fetch",fetchMock);
    renderFilm();
    await flush();
    expect(screen.getByRole("button",{name:"Render again"})).toBeEnabled();
    expect(screen.queryByRole("button",{name:"Retry saving existing MP4"})).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not submit the film");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("renders a muted soundtrack without requiring unavailable music metadata", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({status:"not_started"}))
      .mockResolvedValueOnce(response({status:"rendering"}));
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepFilmRender keepId="test-keep" musicMood="Unavailable soundtrack" musicMuted />);
    await flush();
    fireEvent.click(screen.getByRole("button",{name:"Render my 1080p film"}));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toMatchObject({action:"start"});
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).not.toHaveProperty("musicDurationSec");
  });

  it("prepares all caption artwork in bounded batches before requesting a new render",async()=>{
    const fetchMock=vi.fn()
      .mockResolvedValueOnce(response({status:"not_started",captionPreparation:true}))
      .mockResolvedValueOnce(response({revision:"revision-1",frames:[{height:100,y:1100}],nextCursor:1}))
      .mockResolvedValueOnce(response({revision:"revision-1",frames:[{height:130,y:1000}],nextCursor:null}))
      .mockResolvedValueOnce(response({status:"rendering",captionPreparation:true}));
    vi.stubGlobal("fetch",fetchMock);
    render(<KeepFilmRender keepId="test-keep" musicMood="Unavailable soundtrack" musicMuted />);
    await flush();
    fireEvent.click(screen.getByRole("button",{name:"Render my 1080p film"}));
    await flush();
    const requests=fetchMock.mock.calls.map(([,init])=>JSON.parse(init.body));
    expect(requests.map(r=>r.action)).toEqual(["status","prepare-captions","prepare-captions","start"]);
    expect(requests[2]).toMatchObject({cursor:1,captionRevision:"revision-1"});
    expect(requests[3]).toMatchObject({captionRevision:"revision-1",captionFrames:[{height:100,y:1100},{height:130,y:1000}]});
  });
  it("retains the nonbillable recovery option for a job with a provider render", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({
      status:"failed", id:"saved-job", hasProviderRender:true, error:"Could not save the completed film."
    }));
    vi.stubGlobal("fetch",fetchMock);
    renderFilm();
    await flush();
    expect(screen.getByRole("button",{name:"Retry saving existing MP4"})).toBeEnabled();
    expect(screen.queryByRole("button",{name:"Render again"})).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("offers a nonbillable check instead of an indefinite spinner for a stalled render", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({status:"rendering",providerStatus:"preprocessing",stalled:true,delayed:true,hasProviderRender:true}))
      .mockResolvedValueOnce(response({status:"ready",videoUrl:"https://example.com/film.mp4"}));
    vi.stubGlobal("fetch",fetchMock);
    renderFilm(); await flush();
    expect(screen.getByText(/taking a little longer/)).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Render again"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Check existing film"})); await flush();
    expect(screen.getByLabelText("Completed, seekable Keep film")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([,init])=>JSON.parse(init.body).action)).toEqual(["status","check"]);
  });
  it("allows a new film only after confirmed provider failure",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(response({status:"failed",hasProviderRender:true,providerStatus:"failed",canRetry:true,canRecover:false})));
    renderFilm(); await flush();
    expect(screen.getByRole("button",{name:"Render again"})).toBeEnabled();
    expect(screen.queryByRole("button",{name:"Retry saving existing MP4"})).toBeNull();
  });

});
