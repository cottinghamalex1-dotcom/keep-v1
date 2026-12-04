import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePlaybackWatchdog } from "@/lib/keep-playback-watchdog";
import { resolveRecipientKeep } from "@/lib/keep-publish";
import { KeepPlayer } from "@/components/keep-player";
import { KeepRecipientExperience } from "@/components/keep-recipient-experience";

const project = { memories: [], messageParagraphs: ["You are loved."], captionCues: [], readMemoryOrder: [], cardEngraving: [] };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), {status});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("recipient resolution", () => {
  it("retries a transient 503 with a fresh read-only resolution", async () => {
    const fetcher=vi.fn().mockResolvedValueOnce(reply(503,{error:"Unavailable"})).mockResolvedValueOnce(reply(200,{project,serverNow:1000,expiresAt:601000}));
    vi.stubGlobal("fetch",fetcher);
    expect(await resolveRecipientKeep("link",new AbortController().signal)).toEqual({project,serverNow:1000,expiresAt:601000});
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetcher.mock.calls[1]![1].body)).toEqual({action:"resolve",token:"link"});
  });
  it("does not retry a permanently unavailable link", async () => {
    const fetcher=vi.fn().mockResolvedValue(reply(404,{error:"This Keep is unavailable."}));
    vi.stubGlobal("fetch",fetcher);
    await expect(resolveRecipientKeep("link",new AbortController().signal)).rejects.toThrow("This Keep is unavailable");
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("interrupts a hanging fetch, retries once, and gives the viewer a clear error", async () => {
    vi.useFakeTimers();
    const fetcher=vi.fn((_url:string,opts:RequestInit)=>new Promise<Response>((_resolve,reject)=>opts.signal?.addEventListener("abort",()=>reject(new DOMException("Aborted","AbortError")))));
    vi.stubGlobal("fetch",fetcher);
    const result=expect(resolveRecipientKeep("link",new AbortController().signal,1000)).rejects.toThrow("Check your connection");
    await vi.advanceTimersByTimeAsync(2000);
    await result;
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("cancels an obsolete resolution without retrying", async () => {
    const controller=new AbortController();
    const fetcher=vi.fn((_url:string,opts:RequestInit)=>new Promise<Response>((_resolve,reject)=>opts.signal?.addEventListener("abort",()=>reject(new DOMException("Aborted","AbortError")))));
    vi.stubGlobal("fetch",fetcher);
    const result=expect(resolveRecipientKeep("link",controller.signal)).rejects.toMatchObject({name:"AbortError"});
    controller.abort(); await result;
    expect(fetcher).toHaveBeenCalledOnce();
  });
});

describe("playback stall recovery", () => {
  it("detects a silent stall, clears when progress resumes, and ignores deliberate pause", () => {
    vi.useFakeTimers();
    const {result,rerender}=renderHook(({active,progress})=>usePlaybackWatchdog(active,progress),{initialProps:{active:true,progress:0}});
    act(()=>vi.advanceTimersByTime(14999)); expect(result.current).toBe(false);
    act(()=>vi.advanceTimersByTime(1)); expect(result.current).toBe(true);
    rerender({active:true,progress:1}); act(()=>vi.advanceTimersByTime(1000)); expect(result.current).toBe(false);
    rerender({active:false,progress:1}); act(()=>vi.advanceTimersByTime(30000)); expect(result.current).toBe(false);
    rerender({active:true,progress:1}); act(()=>vi.advanceTimersByTime(14999)); expect(result.current).toBe(false);
  });
  it("offers watch recovery when the first frame never decodes", () => {
    vi.useFakeTimers();
    const failure = vi.fn();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(()=>{});
    render(<KeepPlayer name="Dad" from="Alex" year="2026" recipient onExit={()=>{}} onPlaybackError={failure}
      media={[{url:"/photo.jpg",kind:"image"}]} audioUrl="/voice.wav"/>);
    act(()=>vi.advanceTimersByTime(15_000));
    expect(screen.getByRole("status")).toHaveTextContent("Still loading your Keep");
    fireEvent.click(screen.getByRole("button",{name:"Try again or choose another way"}));
    expect(failure).toHaveBeenCalledOnce();
  });
  it("recovers a stalled listening experience without losing access to the written words", async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
    render(<KeepRecipientExperience name="Dad" from="Alex" year="2026" visitId="listen-stall" persistVisit={false} preferOnline
      audioUrl="/voice.wav" messageParagraphs={["You are loved."]}/>);
    fireEvent.click(screen.getByRole("button",{name:"Other ways to experience"}));
    fireEvent.click(screen.getByRole("button",{name:"Hear their words"}));
    fireEvent.click(screen.getByRole("button",{name:"Play narration"}));
    await act(async()=>{await vi.advanceTimersByTimeAsync(15_000);});
    expect(screen.getByRole("alert")).toHaveTextContent("taking longer to load");
    expect(screen.getByRole("button",{name:"Resume narration"})).toBeEnabled();
    fireEvent.click(screen.getByRole("button",{name:"Back to experiences"}));
    expect(screen.getByRole("button",{name:"Read their letter"})).toBeEnabled();
  });
  it("returns to the recipient's alternative experiences after narration error and can reload fresh media", () => {
    vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
    const reload=vi.fn();
    const first=vi.fn();
    const {container}=render(<KeepRecipientExperience name="Dad" from="Alex" year="2026" visitId="recovery-test" persistVisit={false} preferOnline
      media={[{url:"/photo.jpg",kind:"image"}]} audioUrl="/voice.wav" onRefreshMedia={reload} onFirstExperience={first}
      messageParagraphs={["You are loved."]}/>);
    fireEvent.click(screen.getByRole("button",{name:"Other ways to experience"}));
    fireEvent.click(screen.getByRole("button",{name:"Hear their words"}));
    fireEvent.error(container.querySelector("audio")!);
    expect(screen.getByRole("alert")).toHaveTextContent("couldn’t load fully");
    expect(screen.getByRole("button",{name:"Read their letter"})).toBeEnabled();
    fireEvent.click(screen.getByRole("button",{name:"Reload your Keep"}));
    expect(reload).toHaveBeenCalledOnce(); expect(first).not.toHaveBeenCalled();
  });
});
