import { useEffect,useState } from "react";

type Props={
  role:"creator"|"reviewer";
  id:string;
  enabled:boolean;
  // Inject the scoped, authenticated request from the QA wrapper.
  request:(input:{role:"creator"|"reviewer";id:string},range:string,signal:AbortSignal)=>Promise<Response>;
  onApproveProof?:(proofId:string,consent:true)=>Promise<void>;
};
const chunk = 512*1024;
const limit = 48*1024*1024;

export function KeepExactArtifactPreview(props:Props){
  if(!props.enabled)return null;
  return <Preview key={props.role+":"+props.id} {...props}/>;
}

function Preview({role,id,request,onApproveProof}:Props){
  const [url,setUrl]=useState("");
  const [ended,setEnded]=useState(false);
  const [consent,setConsent]=useState(false);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const [approved,setApproved]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    let objectUrl="";
    setEnded(false);setConsent(false);setApproved(false);setUrl("");setError("");
    async function load(){
      const parts:Blob[]=[];
      let start=0,total=Infinity,marker="";
      while(start<total){
        const max=Math.min(start+chunk-1,total-1);
        const response=await request({role,id},"bytes="+start+"-"+max,controller.signal);
        if(response.status!==206)throw Error("Preview unavailable or authorization changed.");
        const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("content-range")??"");
        if(!match || response.headers.get("content-type")!=="video/mp4" || Number(match[1])!==start)
          throw Error("Preview response was invalid.");
        const receivedMarker=response.headers.get("x-keep-artifact")??"";
        if(!/^[a-f0-9]{64}$/.test(receivedMarker)||(marker && marker!==receivedMarker)) {
          throw Error("The approved film changed. Reload the preview.");
        }
        marker=receivedMarker;
        const end=Number(match[2]);
        const size=Number(match[3]);
        if(size>limit || size<1024 || end!==Math.min(max,size-1) || (total!==Infinity && total!==size))
          throw Error("This preview is not available in the sandbox player.");
        total=size;
        if(Number(response.headers.get("content-length"))!==end-start+1)
          throw Error("Preview response was invalid.");
        const bytes=await response.blob();
        if(bytes.size!==end-start+1)throw Error("Preview was interrupted.");
        parts.push(bytes);
        start=end+1;
      }
      if(controller.signal.aborted)return;
      objectUrl=URL.createObjectURL(new Blob(parts,{type:"video/mp4"}));
      setUrl(objectUrl);
    }
    void load().catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:"Preview unavailable.");});
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[request,role,id]);
  return <section aria-label={role==="creator"?"Exact film proof":"Assigned review film"}>
    {error?<p role="alert">{error}</p>:url?<video aria-label="Bound Keep film" controls playsInline preload="metadata" src={url} onEnded={()=>setEnded(true)} />:<p role="status">Preparing the private film preview…</p>}
    {role==="creator"&&onApproveProof&&url&&<div>
      <p>Watch the exact film a Keep expert would review.</p>
      <label><input type="checkbox" checked={consent} disabled={saving||approved||!ended} onChange={event=>setConsent(event.target.checked)}/> I approve this exact film and authorize my assigned Keep reviewer to view it privately.</label>
      <button type="button" disabled={!consent||!ended||saving||approved} onClick={async()=>{
        setSaving(true);
        try{await onApproveProof(id,true);setApproved(true);}
        catch{setError("Could not approve this proof. Reload it before trying again.");}
        finally{setSaving(false);}
      }}>{approved?"Approved":"Approve this film and continue"}</button>
    </div>}
  </section>;
}
