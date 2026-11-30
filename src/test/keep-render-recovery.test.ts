import { describe, expect, it } from "vitest";
import { DELAY_MS, STALL_MS, PAUSE_MS, renderHealth, nextCheckAt, knownProviderStatus } from "../../supabase/functions/keep-render/recovery";
const now = Date.parse("2026-11-30T02:30:00Z");
const job = {status:"rendering",provider_render_id:"paid-id",created_at:new Date(now-STALL_MS-1).toISOString(),provider_status:"preprocessing"};
describe("durable render reconciliation",()=>{
  it("detects a stall from persistent job age, while prohibiting a paid retry",()=>{
    expect(renderHealth(job,now)).toMatchObject({delayed:true,stalled:true,canRetry:false,canRecover:true});
    expect(nextCheckAt(job,now)).toBe(new Date(now+120_000).toISOString());
  });
  it("does not mistake a recent stage change for a stall",()=>{
    expect(renderHealth({...job,last_progress_at:new Date(now-1000).toISOString()},now)).toMatchObject({delayed:true,stalled:false});
  });
  it("permits explicit rerender only after definite provider failure or an unsubmitted failure",()=>{
    expect(renderHealth({...job,status:"failed",provider_status:"done"},now)).toMatchObject({canRetry:false,canRecover:true});
    expect(renderHealth({...job,status:"failed",provider_status:"failed"},now)).toMatchObject({canRetry:true,canRecover:false});
    expect(renderHealth({...job,status:"failed",provider_render_id:null},now).canRetry).toBe(true);
  });
  it("preserves ambiguous submissions and never reissues them",()=>{
    const unknown={...job,status:"queued",provider_render_id:null,provider_status:"submission_unknown",created_at:new Date(now-DELAY_MS).toISOString()};
    expect(renderHealth(unknown,now)).toMatchObject({submissionUnknown:true,canRetry:false,canRecover:false});
  });
  it("backs off status errors and stops automatic checks after a day without allowing paid duplicates",()=>{
    expect(nextCheckAt(job,now,9)).toBe(new Date(now+300_000).toISOString());
    const old={...job,created_at:new Date(now-PAUSE_MS).toISOString()};
    expect(nextCheckAt(old,now)).toBeNull();
    expect(renderHealth(old,now)).toMatchObject({paused:true,canRetry:false,canRecover:true});
  });
  it("recognizes real provider preprocessing without trusting arbitrary provider text",()=>{
    expect(knownProviderStatus("preprocessing")).toBe("preprocessing");
    expect(knownProviderStatus("unknown raw response")).toBe("processing");
  });
});
