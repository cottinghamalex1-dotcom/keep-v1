// Legacy quality-preview endpoint delegates to the same canonical access gate.
const endpoint=Deno.env.get("SUPABASE_URL")!;
const key=Deno.env.get("SUPABASE_ANON_KEY")!;
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store"};
const fail=(message:string,status=400)=>new Response(JSON.stringify({error:message}),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response(null,{headers:cors});
  if(req.method!=="POST")return fail("Method not allowed",405);
  try{
    const body=await req.json();
    if(!["resolve","resolve-owner"].includes(body?.action))return fail("Read-only endpoint",404);
    const auth=req.headers.get("Authorization");
    const response=await fetch(endpoint+"/functions/v1/keep-publish",{
      method:"POST",headers:{apikey:key,"Content-Type":"application/json",...(auth?{Authorization:auth}:{})},
      body:JSON.stringify(body),signal:AbortSignal.timeout(15000),
    });
    return new Response(await response.text(),{status:response.status,headers:{...cors,"Content-Type":"application/json"}});
  }catch{return fail("Unable to open this Keep. Try again.",503);}
});
