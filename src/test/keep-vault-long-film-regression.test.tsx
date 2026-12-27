import {act,cleanup,render,screen} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {webcrypto} from "node:crypto";
import {issueViewingGrant,verifyViewingGrant,viewingMediaSeconds} from "../../supabase/functions/keep-publish/access";
import {issuePrivateCardSession,verifyPrivateCardSession,privatePlaybackSeconds} from "../../supabase/functions/keep-publish/private-playback";
import {Recipient,Route} from "@/routes/recipient";
import {SESSION_KEY} from "@/lib/keep-cloud";
import {privatePlaybackResponse,privatePlaybackCookie,privatePlaybackCookieName} from "@/lib/keep-vault-server";
import {recipientCardRedirect} from "@/lib/keep-view-access";

vi.mock("@/components/keep-published-experience",()=>({
  KeepPublishedExperience:({recipientVault}:{recipientVault?:React.ReactNode})=><div data-testid="private-film">Synthetic 12-minute Family film{recipientVault}</div>,
}));
const now=Date.UTC(2026,11,26,20);
const id="11111111-2222-3333-4444-555555555555";
const secret="fictional-test-only";
const project={voiceDuration:720,memoryItems:[],memories:[],messageParagraphs:["Synthetic Family test"],captionCues:[],readMemoryOrder:[],cardEngraving:[]};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();localStorage.clear();sessionStorage.clear()});

describe("Long Family playback release gate",()=>{
  it.each([{label:"physical card",cardOrigin:true,vaultReturn:false},{label:"vault reopen",cardOrigin:false,vaultReturn:true}])("keeps $label mounted through 12 minutes, with no transferable long grant",async({cardOrigin,vaultReturn})=>{
    vi.stubGlobal("crypto",webcrypto);
    const grant=await issueViewingGrant(secret,id,now,undefined,cardOrigin);
    expect(viewingMediaSeconds(grant.expiresAt,now)).toBe(597);
    expect(await verifyViewingGrant(secret,grant.token,now+605000)).toBeNull();
    const expiresAt=now+privatePlaybackSeconds(720)*1000;
    vi.useFakeTimers();vi.setSystemTime(now);
    if(!cardOrigin)localStorage.setItem(SESSION_KEY,JSON.stringify({user:{id:"recipient-account"},access_token:"fake",refresh_token:"fake"}));
    vi.spyOn(Route,"useSearch").mockReturnValue((cardOrigin?{view:grant.token}:{vault:id,vaultReturn}) as never);
    const fetcher=vi.fn().mockImplementation(async()=>reply({project,serverNow:now,expiresAt,privateView:true,actionToken:grant.token}));
    vi.stubGlobal("fetch",fetcher);
    render(<Recipient/>);
    await act(async()=>{await vi.advanceTimersByTimeAsync(0)});
    expect(screen.getByTestId("private-film")).toBeInTheDocument();
    expect(fetcher.mock.calls[0][0]).toContain(cardOrigin?"/api/keep-private-view":"keep-publish-vault-long-qa");
    if(!cardOrigin)expect(fetcher.mock.calls[0][1].headers.Authorization).toBe("Bearer fake");
    await act(async()=>{await vi.advanceTimersByTimeAsync(595000)});
    expect(screen.getByTestId("private-film")).toBeInTheDocument();
    await act(async()=>{await vi.advanceTimersByTimeAsync(10000)});
    expect(screen.getByTestId("private-film")).toBeInTheDocument();
    await act(async()=>{await vi.advanceTimersByTimeAsync(115000)});
    expect(screen.getByTestId("private-film")).toBeInTheDocument();
    expect(screen.queryByRole("heading",{name:"Your viewing time has ended."})).toBeNull();
    if(cardOrigin)expect(screen.getByRole("button",{name:"Add to my private vault"})).toBeInTheDocument();
    else expect(screen.getByRole("link",{name:"Back to my private vault"})).toBeInTheDocument();
    expect(await verifyViewingGrant(secret,grant.token,now+720000)).toBeNull();
    if(!cardOrigin){
     await act(async()=>{localStorage.removeItem(SESSION_KEY);fireStorage();});
     expect(screen.queryByTestId("private-film")).toBeNull();
    }
  });
  it.each(["v1","v3"])("keeps copied/public %s links hard-expiring without a private cookie",async(version)=>{
    vi.stubGlobal("crypto",webcrypto);
    const grant=await issueViewingGrant(secret,id,now,undefined,version==="v3");
    expect(await verifyViewingGrant(secret,grant.token,now+599999)).not.toBeNull();
    expect(await verifyViewingGrant(secret,grant.token,now+600000)).toBeNull();
    vi.useFakeTimers();vi.setSystemTime(now);
    vi.spyOn(Route,"useSearch").mockReturnValue({view:grant.token} as never);
    vi.stubGlobal("fetch",vi.fn().mockImplementation(async(url:string)=>url==="/api/keep-private-view"?reply({},403):reply({project,serverNow:now,expiresAt:grant.expiresAt})));
    render(<Recipient/>);await act(async()=>{await vi.advanceTimersByTimeAsync(0)});
    expect(screen.getByTestId("private-film")).toBeInTheDocument();
    await act(async()=>{await vi.advanceTimersByTimeAsync(600000)});
    expect(screen.queryByTestId("private-film")).toBeNull();
  });
  it("fails closed for a signed-out vault URL without issuing an open link",async()=>{
    vi.spyOn(Route,"useSearch").mockReturnValue({vault:id,vaultReturn:true} as never);
    const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
    render(<Recipient/>);
    expect(await screen.findByText("Sign in to your private vault.")).toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("binds the extended capability to one exact card grant and limits lifetime",async()=>{
    vi.stubGlobal("crypto",webcrypto);
    const grant=await issueViewingGrant(secret,id,now,undefined,true);
    const other=await issueViewingGrant(secret,id,now,undefined,true);
    const privateSession=await issuePrivateCardSession(secret,grant.token,720,now);
    expect(await verifyPrivateCardSession(secret,grant.token,privateSession.proof,now+720000)).toEqual({keepId:id,expiresAt:privateSession.expiresAt,cardOrigin:true});
    expect(await verifyPrivateCardSession(secret,other.token,privateSession.proof,now+720000)).toBeNull();
    expect(await verifyPrivateCardSession("different-env",grant.token,privateSession.proof,now+720000)).toBeNull();
    expect(await verifyPrivateCardSession(secret,grant.token,privateSession.proof,privateSession.expiresAt)).toBeNull();
    expect(privatePlaybackSeconds(7200)).toBe(15300);
  });
  it("sets a private cookie without adding the proof to the URL and does not forward copied/cross-origin URLs",async()=>{
    vi.stubGlobal("crypto",webcrypto);
    const grant=await issueViewingGrant(secret,id,Date.now(),undefined,true);
    const privateSession=await issuePrivateCardSession(secret,grant.token,720);
    const fetcher=vi.fn().mockResolvedValueOnce(reply({...grant,privateSession})).mockResolvedValueOnce(reply({privateView:true}));
    vi.stubGlobal("fetch",fetcher);
    const origin="https://example.invalid",route=origin+"/api/keep-private-view";
    const redirect=await recipientCardRedirect(new Request(origin+"/recipient?keep="+id));
    expect(redirect?.headers.get("location")).not.toContain(privateSession.proof);
    expect(redirect?.headers.get("set-cookie")).toContain("HttpOnly; SameSite=Strict");
    const cookie=privatePlaybackCookieName(grant.token)+"="+privateSession.proof;
    const req=(site:string,proof?:string)=>new Request(route,{method:"POST",headers:{Origin:site,...(proof?{Cookie:proof}:{})},body:JSON.stringify({action:"resolve",token:grant.token})});
    expect((await privatePlaybackResponse(req(origin)))?.status).toBe(403);
    expect((await privatePlaybackResponse(req("https://wrong.invalid",cookie)))?.status).toBe(403);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect((await privatePlaybackResponse(req(origin,cookie)))?.status).toBe(200);
    expect(JSON.parse(fetcher.mock.calls[1][1].body).privateProof).toBe(privateSession.proof);
    expect(privatePlaybackCookie(grant.token,privateSession,privateSession.expiresAt)).toBeNull();
  });
});
function fireStorage(){window.dispatchEvent(new StorageEvent("storage",{key:SESSION_KEY}));}
