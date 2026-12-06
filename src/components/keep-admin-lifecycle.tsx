import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, CircleAlert, RefreshCw } from "lucide-react";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";
import { lifecycleProgress, savedStage, type LifecycleKind, type LifecycleRecord, type LifecycleStep } from "@/lib/keep-admin-lifecycle";
import type { KeepSession } from "@/lib/keep-cloud";

function StepList({steps,label,small=false}:{steps:LifecycleStep[];label:string;small?:boolean}) {
  return <ol className={"keep-lifecycle-steps"+(small?" keep-lifecycle-steps--production":"")} aria-label={label}>
    {steps.map((s,i)=><li key={s.title} className={"keep-lifecycle-step is-"+s.state} aria-current={s.state==="current"?"step":undefined}>
      <span className="keep-lifecycle-node" aria-hidden="true">{s.state==="complete"?<Check size={15}/>:s.state==="attention"?<CircleAlert size={15}/>:i+1}</span>
      <div><strong>{s.title}</strong><span className="keep-lifecycle-state">{s.state==="complete"?"Complete":s.state==="current"?"Current step":s.state==="attention"?"Needs attention":"Not completed"}</span><p>{s.description}</p></div>
    </li>)}
  </ol>;
}

export function KeepLifecycleDiagram({record,showOrderLink=false}:{record:LifecycleRecord;showOrderLink?:boolean}) {
  const progress=lifecycleProgress(record);
  const {purchase,keep,fulfillment}=record;
  return <div className="keep-lifecycle-diagram">
    <header className="keep-lifecycle-header">
      <div><span className="keep-lifecycle-kicker">{purchase?fulfillment?.order_reference?`Order ${fulfillment.order_reference}`:"Customer order":"Internal Keep"}</span>
        <h4>{keep?.recipient_name || purchase?.package_tier || "Keep"} </h4></div>
      {showOrderLink&&purchase&&<a className="keep-admin-record-id" href={"/admin?order="+encodeURIComponent(purchase.id)}>Open order <ChevronRight size={14} aria-hidden="true"/></a>}
    </header>
    <div className="keep-lifecycle-focus"><span>{purchase?(progress.current?`Step ${progress.current} of 8`:progress.shipped?"Shipped":"Order status"):"Internal testing"}</span><strong>{progress.status}</strong></div>
    {purchase ? <>
      <StepList steps={progress.steps} label="Order lifecycle steps"/>
      <div className="keep-lifecycle-production"><h5>Production checklist</h5><StepList steps={progress.production} label="Production checklist progress" small/></div>
      <p className="keep-lifecycle-note">Based on saved order, Keep and email records. “Sent” means accepted for sending, not proof of inbox delivery. Shipping confirmation is not delivery confirmation.</p>
    </> : <><p className="keep-lifecycle-note">{progress.published?"Published internal Keep":savedStage(record)}. Payment, customer notifications and manufacturing do not apply.</p></>}
  </div>;
}

export function KeepAdminLifecycle({kind,id,verifiedSession,refresh=0}:{kind:LifecycleKind;id:string;verifiedSession:()=>Promise<KeepSession>;refresh?:number}) {
  const sessionRef=useRef(verifiedSession);
  sessionRef.current=verifiedSession;
  const [records,setRecords]=useState<LifecycleRecord[]|null>(null);
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    setRecords(null);setError(false);
    void sessionRef.current().then(session=>keepCommerceRequest<LifecycleRecord[]>("/rest/v1/rpc/keep_admin_lifecycle",session,{method:"POST",body:JSON.stringify({p_kind:kind,p_id:id})})).then(rows=>{
      if(active)setRecords(Array.isArray(rows)?rows:[]);
    }).catch(()=>{if(active)setError(true);});
    return ()=>{active=false;};
  },[kind,id,refresh,attempt]);
  return <section className="keep-admin-lifecycle" aria-label="Keep order lifecycle">
    <div className="keep-lifecycle-heading"><div><h3>Keep order lifecycle</h3><p>See exactly where this Keep stands, from purchase to shipment.</p></div>
      <button type="button" className="keep-admin-button" onClick={()=>setAttempt(x=>x+1)} aria-label="Refresh lifecycle"><RefreshCw size={15} aria-hidden="true"/> Refresh</button></div>
    {error?<p role="alert" className="keep-lifecycle-note">Unable to load lifecycle progress. Use Refresh to try again.</p>:records===null?<p role="status" className="keep-lifecycle-note">Loading lifecycle…</p>:!records.length?<p className="keep-lifecycle-note">No linked orders or Keeps found.</p>:records.map(r=><KeepLifecycleDiagram key={r.purchase?.id ?? r.keep?.id} record={r} showOrderLink={kind!=="order"}/>)}
  </section>;
}
