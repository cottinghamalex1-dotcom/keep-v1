import { KeepExactArtifactPreview } from "@/components/keep-exact-artifact-preview";
import { exactFilmRange } from "@/lib/keep-exact-artifact-qa";
import { useEffect, useState } from "react";

export type ReviewItem = { reviewId: string; revision: string; assignment: "available" | "mine" };
type Action = { action: "list" } | { action: "claim"; reviewId: string };
type Props = {
  enabled: boolean;
  request: (action: Action) => Promise<{ items: ReviewItem[] }>;
};

// Only mount in the isolated QA admin UI behind an explicit capability check.
// This surface owns no media, completion, refunds, or production transitions.
export function KeepExpertReviewQueue({ enabled, request }: Props) {
  if (!enabled) return null;
  return <Queue request={request}/>;
}

function Queue({ request }: Omit<Props,"enabled">) {
  const [items,setItems] = useState<ReviewItem[]>([]);
  const [status,setStatus] = useState<"loading"|"ready"|"error">("loading");
  const [selected,setSelected] = useState("");
  const [playing,setPlaying] = useState("");
  const [generation,setGeneration] = useState(0);
  useEffect(() => {
    let active = true;
    const next: Action = selected ? {action:"claim",reviewId:selected} : {action:"list"};
    void request(next).then(result=>{
      if(active){setItems(result.items);setStatus("ready");}
    }).catch(()=>{
      if(active){setItems([]);setStatus("error");}
    });
    return ()=>{active=false;};
  },[request,selected,generation]);

  const update = (reviewId: string) => {
    setStatus("loading");setItems([]);setPlaying("");setSelected(reviewId);setGeneration(current=>current+1);
  };
  return <section aria-labelledby="expert-review-queue">
    <h2 id="expert-review-queue">Optional expert reviews</h2>
    <p>Paid requests for creator-approved Keeps. This is separate from the standard production checks every Keep receives.</p>
    <p>Open a privately approved film only after it is assigned to you. Review completion is not enabled.</p>
    <button type="button" disabled={status==="loading"} onClick={()=>update("")}>Refresh queue</button>
    {status==="loading" && <p role="status">Checking eligible reviews…</p>}
    {status==="error" && <p role="alert">Could not load or claim this review. Refresh to check what is available.</p>}
    {status==="ready" && (items.length ? <ul>
      {items.map(item=><li key={item.reviewId}>
        <strong>Review {item.reviewId}</strong>
        <p>Approved revision: <time dateTime={item.revision}>{item.revision}</time></p>
        {item.assignment==="mine"?<><span>Assigned to you</span>{" "}<button type="button" onClick={()=>setPlaying(playing===item.reviewId?"":item.reviewId)}>{playing===item.reviewId?"Close film":"Open approved film"}</button>{playing===item.reviewId&&<KeepExactArtifactPreview enabled role="reviewer" id={item.reviewId} request={exactFilmRange}/>}</>:<button type="button" onClick={()=>update(item.reviewId)}>Assign to me</button>}
      </li>)}
    </ul> : <p role="status">No eligible expert reviews.</p>)}
  </section>;
}
