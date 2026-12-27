import { act, cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { issueViewingGrant, verifyViewingGrant, viewingMediaSeconds } from "../../supabase/functions/keep-publish/access";
import { recipientCardRedirect } from "@/lib/keep-view-access";
import { createTemporaryViewingLink, resolveRecipientKeep, ViewingLinkExpired } from "@/lib/keep-publish";
import { SESSION_KEY } from "@/lib/keep-cloud";
import { Recipient, Route } from "@/routes/recipient";
import { ViewingLink } from "@/components/keep-publish-panel";

vi.mock("@/components/keep-published-experience",()=>({
  KeepPublishedExperience:({contributor,onFirstExperience}:{contributor?:{name:string};onFirstExperience?:()=>void})=> <div data-testid="private-film">{contributor ? contributor.name+" contributor view" : "The private Keep"}{onFirstExperience?" recipient tracking":""}</div>,
}));
const keepId="11111111-2222-3333-4444-555555555555";
const card="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const secret="test-key-only";
const now=Date.UTC(2026,11,4);
const grantToken="v1.example";
const project={memories:[],messageParagraphs:["Private"],captionCues:[],readMemoryOrder:[],cardEngraving:[]};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status});

afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();localStorage.clear();});

describe("signed ten-minute access",()=>{
  it("issues unique grants that contain no permanent card credential and expire exactly at the server deadline",async()=>{
    vi.stubGlobal("crypto",webcrypto);
    const first=await issueViewingGrant(secret,keepId,now);
    const second=await issueViewingGrant(secret,keepId,now);
    expect(first.token).not.toBe(second.token);
    expect(first.token).not.toContain(card);
    expect(first.expiresAt).toBe(now+600000);
    expect(await verifyViewingGrant(secret,first.token,now+599999)).toEqual({keepId,expiresAt:first.expiresAt});
    expect(await verifyViewingGrant(secret,first.token,now+600000)).toBeNull();
    expect(await verifyViewingGrant(secret,card,now)).toBeNull();
  });
  it("keeps contributor grants scoped and expiring, without turning an invitation into a card key",async()=>{
    vi.stubGlobal("crypto",webcrypto);
    const signed=await issueViewingGrant(secret,keepId,now,"chad");
    expect(signed.token.startsWith("v2.")).toBe(true);
    expect(await verifyViewingGrant(secret,signed.token,now+500000)).toEqual({keepId,expiresAt:now+600000,contributorId:"chad"});
    expect(await verifyViewingGrant(secret,signed.token,now+600000)).toBeNull();
    expect(await verifyViewingGrant(secret,signed.token.replace(/^v2\./,"v1."),now)).toBeNull();
  });
  it("rejects tampering, a different signer, and expiry extensions",async()=>{
    vi.stubGlobal("crypto",webcrypto);
    const first=await issueViewingGrant(secret,keepId,now);
    const parts=first.token.split(".");
    const changed=[...parts];changed[2]=String(now/1000+1200);
    expect(await verifyViewingGrant(secret,changed.join("."),now)).toBeNull();
    changed[2]=String(now/1000+599);
    expect(await verifyViewingGrant(secret,changed.join("."),now)).toBeNull();
    expect(await verifyViewingGrant("wrong-secret",first.token,now)).toBeNull();
    expect(await verifyViewingGrant(secret,first.token.replace(keepId,card),now)).toBeNull();
    expect(viewingMediaSeconds(first.expiresAt,now)).toBe(597);
    expect(viewingMediaSeconds(first.expiresAt,now+590000)).toBe(7);
    expect(viewingMediaSeconds(first.expiresAt,now+599999)).toBe(0);
  });
  it("redirects a tap to a temporary address and never exchanges a refresh or owner preview",async()=>{
    const fetcher=vi.fn().mockResolvedValue(reply({token:grantToken,expiresAt:now+600000}));
    vi.stubGlobal("fetch",fetcher);
    const redirect=await recipientCardRedirect(new Request("https://open.mykeepcard.com/recipient?keep="+card));
    expect(redirect?.status).toBe(302);
    expect(redirect?.headers.get("location")).toBe("/recipient?view="+grantToken);
    expect(redirect?.headers.get("cache-control")).toContain("no-store");
    expect(redirect?.headers.get("referrer-policy")).toBe("no-referrer");
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({action:"exchange-card",token:card,supportsRecipientProtection:true,supportsVaultProof:true,supportsPrivatePlayback:true});
    expect(await recipientCardRedirect(new Request(window.location.origin+"/recipient?view="+grantToken))).toBeNull();
    expect(await recipientCardRedirect(new Request("https://app.mykeepcard.com/recipient?owner="+keepId))).toBeNull();
    expect(await recipientCardRedirect(new Request("https://app.mykeepcard.com/recipient?keep="+card+"&preview=true"))).toBeNull();
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("requires the creator's account before minting a share link",async()=>{
    const fetcher=vi.fn().mockResolvedValue(reply({token:grantToken,expiresAt:now+600000}));
    vi.stubGlobal("fetch",fetcher);
    await expect(createTemporaryViewingLink(keepId)).rejects.toThrow("Sign in");
    expect(fetcher).not.toHaveBeenCalled();
    localStorage.setItem(SESSION_KEY,JSON.stringify({user:{id:"owner"},access_token:"owner-jwt",refresh_token:"refresh"}));
    expect(await createTemporaryViewingLink(keepId)).toBe(window.location.origin+"/recipient?view="+grantToken);
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({action:"share",keepId});
    expect(fetcher.mock.calls[0]![1].headers.Authorization).toBe("Bearer owner-jwt");
  });
  it("never retries an expired link or treats a manifest without a server deadline as valid",async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(reply({error:"Expired"},410)).mockResolvedValueOnce(reply({project}));
    vi.stubGlobal("fetch",fetcher);
    await expect(resolveRecipientKeep(grantToken,new AbortController().signal)).rejects.toBeInstanceOf(ViewingLinkExpired);
    expect(fetcher).toHaveBeenCalledOnce();
    await expect(resolveRecipientKeep(grantToken,new AbortController().signal)).rejects.toBeInstanceOf(ViewingLinkExpired);
  });
  it("unmounts the private experience when the ten-minute window ends",async()=>{
    vi.useFakeTimers();vi.setSystemTime(now);
    vi.spyOn(Route,"useSearch").mockReturnValue({view:"v1."+keepId+".test"} as never);
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(reply({project,serverNow:now,expiresAt:now+600000})));
    render(<Recipient/>);
    await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
    expect(screen.getByTestId("private-film")).toBeInTheDocument();
    await act(async()=>{await vi.advanceTimersByTimeAsync(599000);});
    expect(screen.getByTestId("private-film")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1s");
    await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});
    expect(screen.queryByTestId("private-film")).toBeNull();
    expect(screen.getByRole("heading",{name:"Your viewing time has ended."})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Try again"})).toBeNull();
  });
  it("renders the dedicated contributor view without recipient tracking and removes it at expiry",async()=>{
    vi.useFakeTimers();vi.setSystemTime(now);
    vi.spyOn(Route,"useSearch").mockReturnValue({view:"v2."+keepId+".test"} as never);
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(reply({project,serverNow:now,expiresAt:now+60000,contributor:{name:"Chad",cardVariant:"signature"}})));
    render(<Recipient/>);
    await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
    expect(screen.getByTestId("private-film")).toHaveTextContent("Chad contributor view");
    expect(screen.getByTestId("private-film")).not.toHaveTextContent("recipient tracking");
    await act(async()=>{await vi.advanceTimersByTimeAsync(60000);});
    expect(screen.queryByTestId("private-film")).toBeNull();
  });
  it("creates a new share on every explicit click, including when clipboard access fails",async()=>{
    localStorage.setItem(SESSION_KEY,JSON.stringify({user:{id:"owner"},access_token:"owner-jwt",refresh_token:"refresh"}));
    const fetcher=vi.fn().mockResolvedValueOnce(reply({token:"v1.first",expiresAt:now+600000})).mockResolvedValueOnce(reply({token:"v1.second",expiresAt:now+600001}));
    vi.stubGlobal("fetch",fetcher);
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:vi.fn().mockRejectedValue(new Error("denied"))}});
    render(<ViewingLink keepId={keepId}/>);
    fireEvent.click(screen.getByRole("button",{name:"Share Keep"}));
    expect(await screen.findByRole("textbox",{name:"10-minute viewing link"})).toHaveValue(window.location.origin+"/recipient?view=v1.first");
    fireEvent.click(screen.getByRole("button",{name:"Share Keep"}));
    await waitFor(()=>expect(screen.getByRole("textbox",{name:"10-minute viewing link"})).toHaveValue(window.location.origin+"/recipient?view=v1.second"));
  });
});
