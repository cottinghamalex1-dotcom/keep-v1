// Stage as a dedicated QA Edge Function only after end-to-end activation approval.
const sandboxUrl = "https://fypbcagmxsxghsuurpeg.supabase.co";
const qaOrigin = "https://keep-v1-git-keep-expert-review-sandbox-keep23.vercel.app";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const baseHeaders = { "Cache-Control": "private, no-store", "Content-Type": "application/json", "Vary": "Origin" };

Deno.serve(async (req: Request) => {
  const matches = req.headers.get("origin") === qaOrigin;
  const headers = matches ? { ...baseHeaders,
    "Access-Control-Allow-Origin": qaOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, apikey, Content-Type",
  } : baseHeaders;
  const send = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
  if (!matches || Deno.env.get("SUPABASE_URL") !== sandboxUrl ||
      Deno.env.get("KEEP_QA_EXPERT_REVIEW_STAFF_ENABLED") !== "true") return send(404,{error:"Queue unavailable."});
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
  if (req.method !== "POST") return send(405,{error:"Method unavailable."});
  const token = req.headers.get("authorization") ?? "";
  if (!/^Bearer [\w.\-]+$/.test(token) || token.length>4096) return send(401,{error:"Please sign in again."});
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!serviceKey || !anonKey) return send(503,{error:"Queue unavailable."});
  try {
    const identity = await fetch(sandboxUrl+"/auth/v1/user",{ headers:{ apikey:anonKey,Authorization:token }, redirect:"error", cache:"no-store" });
    if (!identity.ok) return send(401,{error:"Please sign in again."});
    const user = await identity.json();
    if (!uuid.test(user?.id ?? "") || user.is_anonymous === true) return send(401,{error:"Please sign in again."});
    const bytes = await req.text();
    if (bytes.length>512) return send(400,{error:"Unknown queue action."});
    let input;
    try { input = JSON.parse(bytes); } catch { return send(400,{error:"Unknown queue action."}); }
    const completionArmed=Deno.env.get("KEEP_QA_EXPERT_REVIEW_COMPLETION_ENABLED")==="true";
    if (input===null || typeof input!=="object" || Array.isArray(input) ||
        Object.keys(input).some(key=>!["action","reviewId","marker","attest"].includes(key)) ||
        !((input.action==="list" && input.reviewId===undefined && Object.keys(input).length===1) ||
        (input.action==="claim" && typeof input.reviewId==="string" && uuid.test(input.reviewId) && Object.keys(input).length===2) ||
        (input.action==="finish" && completionArmed && typeof input.reviewId==="string" && uuid.test(input.reviewId) &&
         typeof input.marker==="string" && /^[a-f0-9]{64}$/.test(input.marker) && input.attest===true && Object.keys(input).length===4))) {
      return send(400,{error:"Unknown queue action."});
    }
    if(input.action==="finish"){
      const done=await fetch(sandboxUrl+"/rest/v1/rpc/keep_sandbox_finish_review",{
        method:"POST",redirect:"error",cache:"no-store",headers:{apikey:serviceKey,Authorization:"Bearer "+serviceKey,"Content-Type":"application/json"},
        body:JSON.stringify({p_reviewer:user.id,p_review:input.reviewId,p_marker:input.marker,p_attest:true}),
      });
      if(!done.ok) return send(503,{error:"Could not complete the review."});
      return await done.json()===true ? send(200,{completed:true}) : send(409,{error:"This exact review is no longer eligible."});
    }
    const result = await fetch(sandboxUrl+"/rest/v1/rpc/keep_sandbox_review_staff_queue",{
      method:"POST", redirect:"error", cache:"no-store", headers:{apikey:serviceKey,Authorization:"Bearer "+serviceKey,"Content-Type":"application/json"},
      body:JSON.stringify({p_reviewer:user.id,p_action:input.action,p_review:input.reviewId ?? null}),
    });
    if (!result.ok) return send(503,{error:"Queue unavailable."});
    const data = await result.json();
    if (data?.allowed !== true) return send(403,{error:"This account does not have expert-review access."});
    if (data.conflict) return send(409,{error:"This review is no longer available. Refresh the queue."});
    if (!Array.isArray(data.items)) return send(503,{error:"Queue unavailable."});
    return send(200,{items:data.items.map(({reviewId,revision,assignment}:Record<string,string>)=>({reviewId,revision,assignment}))});
  } catch { return send(503,{error:"Queue unavailable."}); }
});
