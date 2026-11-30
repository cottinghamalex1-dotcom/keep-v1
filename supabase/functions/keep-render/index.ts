import { createClient } from "npm:@supabase/supabase-js@2";
import { buildShotstackEdit, filmDuration, type ShotstackSources, type RenderProject } from "./shotstack.ts";
import { inspectStill, probeDimensions, type MediaDimensions } from "./media-metadata.ts";
import { renderRevisionHash, LEGACY_RENDER_COMPOSITION_VERSIONS } from "./revision.ts";
import { captionLayout, FILM_HEIGHT } from "./composition.ts";
import { loadVerifiedCaptionFont } from "./caption-font-preflight.ts";
import opentype from "npm:opentype.js@1.3.4";
import {initWasm, Resvg} from "npm:@resvg/resvg-wasm@2.6.2";
import { captionOutline, captionTexts, type CaptionOutlineFont, type CaptionAsset, type CaptionFrame } from "./caption-outlines.ts";
import { soundtrackPath, soundtrackDuration, soundtrackDurationMatches } from "./soundtrack.ts";
import { verifyProject, verifyNarration, verifyVideoSource, verifyComposition, verifyProviderDuration,
  verifyFinishedMedia, assertFilmSize, contentLength, verifyStoredBytes, MAX_MP4_BYTES } from "./quality.ts";

const endpoint = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(endpoint, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};
const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "private, no-store" },
});
const fail = (error: string, status = 400) => reply({ error }, status);
const uuid = (s: unknown): s is string => typeof s === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const t = (v: number) => Math.round(v * 1000) / 1000;
const providerBase = () => "https://api.shotstack.io/edit/" +
  (Deno.env.get("SHOTSTACK_ENV") === "production" ? "v1" : "stage");
const providerCall = async (path: string, init: RequestInit = {}) => {
  const secret = Deno.env.get("SHOTSTACK_API_KEY");
  if (!secret) throw new Error("Shotstack has not been configured in server secrets.");
  const result = await fetch(providerBase() + path, {
    ...init,
    headers: { "x-api-key": secret, "Content-Type": "application/json" },
  });
  if (!result.ok) {
    // Record only the operation, status and known schema-field paths. Never
    // log the response body: a provider error can contain signed source URLs,
    // private captions, the API key, or other personal media metadata.
    const body = await result.text().catch(() => "");
    const paths = [...new Set(body.slice(0, 16000).match(/\b(?:timeline|output)(?:(?:\.(?:tracks|clips|asset|filters|font|style|crop|width|height|scale|offset|opacity|value|exposure|temperature|type|start|length|size|x|y|color|volume|trim|fit|position|quality|fps|format|destinations))|\[\d+\]){1,20}/g) ?? [])].slice(0, 8);
    console.warn("keep-render provider rejection", JSON.stringify({
      operation: path === "/render" ? "submit" : path.startsWith("/probe/") ? "probe" : "status",
      status: result.status, fields: paths,
    }));
    throw new Error("Shotstack could not process this render request (HTTP " + result.status + ").");
  }
  return await result.json();
};
// The exact pinned renderer binary is independently verified before use. Only
// the public package is fetched; the creator's captions remain in this worker.
let rasterizer:Promise<void>|undefined;
function prepareRasterizer() {
  return rasterizer ??= (async()=>{
    const result=await fetch("https://cdn.jsdelivr.net/npm/@resvg/resvg-wasm@2.6.2/index_bg.wasm",{signal:AbortSignal.timeout(10000)});
    if(!result.ok)throw new Error("Caption artwork renderer unavailable.");
    const bytes=await result.arrayBuffer();
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
    if(hash!=="22bf6e9f9a100d972da0411a69c5ba504367fc1fa87b3b64e3f35e53926d2d70")throw new Error("Caption artwork renderer verification failed.");
    await initWasm(bytes);
  })().catch(error=>{rasterizer=undefined;throw error;});
}
const captionPath=(prefix:string,revision:string,index:number)=>prefix+"caption-artwork/"+revision+"/"+index+".png";
const usableFrames=(value:unknown,count:number):value is CaptionFrame[]=>Array.isArray(value)&&value.length===count&&value.every(frame=>
  frame && Number.isInteger(frame.height)&&Number.isInteger(frame.y)&&frame.height>0&&frame.y>=0&&frame.y+frame.height<=FILM_HEIGHT);
type Job = { id: string; status: string; provider_render_id: string | null; revision_hash: string;
  expected_duration_seconds: number; render_path: string | null; error_message: string | null };
const publicStatus = (job: Job) => ({ id: job.id, status: job.status, captionPreparation:true, hasProviderRender: !!job.provider_render_id, error: job.error_message ?? undefined });
/** Only the authenticated creator may receive this short-lived private test URL. */
async function ownerStatus(job: Job, keepId: string, auth: string) {
  if (job.status !== "ready" || !job.render_path) return publicStatus(job);
  const { data, error } = await admin.storage.from("keep-media").createSignedUrl(job.render_path, 1800);
  if (!error && data?.signedUrl) {
    // Dispatch only after the exact finished film is stored and accessible.
    // The separate endpoint checks ownership, current revision and opt-in again.
    // A slow or unavailable mail provider must never delay or fail the render.
    const work = fetch(endpoint + "/functions/v1/keep-gift-events", {
      method: "POST", signal: AbortSignal.timeout(20000),
      headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY")!, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "notify-ready", keepId }),
    }).then(async response => {
      if(!response.ok)console.warn("Keep ready notification unavailable",response.status);
      await response.body?.cancel();
    }).catch(() => console.warn("Keep ready notification unavailable"));
    const runtime=(globalThis as unknown as {EdgeRuntime?:{waitUntil:(p:Promise<void>)=>void}}).EdgeRuntime;
    if(runtime)runtime.waitUntil(work);else await work;
  }
  return { ...publicStatus(job), ...(error || !data?.signedUrl ? {} : { videoUrl: data.signedUrl }) };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  // Read-only sandbox credential check. Does not submit or charge for a render,
  // and never returns the API key or private project information.
  if (req.method === "GET") {
    const key = Deno.env.get("SHOTSTACK_API_KEY");
    if (!key) return reply({ sandbox: "not_configured" }, 503);
    try {
      const probe = await fetch("https://api.shotstack.io/edit/stage/models", {
        headers: { "x-api-key": key, "Accept": "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      return reply({ sandbox: probe.ok ? "authenticated" : "authentication_failed" }, probe.ok ? 200 : 503);
    } catch {
      return reply({ sandbox: "unreachable" }, 503);
    }
  }
  if (req.method !== "POST") return fail("Method not allowed.", 405);
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return fail("Sign in before rendering.", 401);
  const { data: userResult, error: userError } = await admin.auth.getUser(auth.slice(7));
  const owner = userResult?.user?.id;
  if (userError || !owner) return fail("This session has expired.", 401);
  let request: Record<string, unknown>;
  try { request = await req.json(); } catch { return fail("Invalid request."); }
  if (!uuid(request.keepId)) return fail("Invalid Keep ID.");
  const keepId = request.keepId;
  const { data: keep } = await admin.from("keeps").select("id,owner_id,published_project")
    .eq("id", keepId).eq("owner_id", owner).maybeSingle();
  if (!keep?.published_project || Object.keys(keep.published_project).length === 0)
    return fail("Publish the Keep before rendering.", 404);
  const project = keep.published_project as Record<string, unknown>;
  const paths = [...(Array.isArray(project.memories) ? project.memories.map((m: Record<string, unknown>) => String(m.storagePath)) : []), String(project.voicePath ?? ""), ...(project.renderVoicePath ? [String(project.renderVoicePath)] : [])];
  const prefix = owner + "/publications/" + keepId + "/";
  if (paths.length < 2 || paths.some(p => !p.startsWith(prefix) || !/^[-a-zA-Z0-9/]+$/.test(p)))
    return fail("The Keep sources could not be validated.", 403);
  let revision = await renderRevisionHash(project);
  // Each batch is intentionally small: hosted Edge Workers have a bounded CPU
  // budget. Preparing artwork never starts or charges for a video render.
  if(request.action==="prepare-captions") {
    const renderProject=project as unknown as RenderProject;
    try {
      if(request.captionRevision && request.captionRevision!==revision)return fail("Your Keep changed during preparation. Try again.",409);
      if(renderProject.captionStyle==="None")return reply({revision,frames:[],nextCursor:null});
      verifyProject(renderProject);
      const texts=captionTexts(renderProject.captionCues,renderProject.voiceDuration);
      const cursor=Number(request.cursor??0);
      if(!Number.isSafeInteger(cursor)||cursor<0||cursor>=texts.length)return fail("Invalid caption batch.");
      const layout=captionLayout(renderProject.captionStyle,renderProject.captionPosition??"bottom",renderProject.captionLines??2,renderProject.captionSize);
      const bytes=await loadVerifiedCaptionFont(layout.fontFace);
      if(!bytes)return fail("Keep could not verify the selected caption font. Your edits are saved.",503);
      await prepareRasterizer();
      const font=opentype.parse(bytes) as CaptionOutlineFont;
      const frames:CaptionFrame[]=[];
      const batch=texts.slice(cursor,cursor+6);
      for(const [i,text] of batch.entries()){
        const frame=captionOutline(text,layout,font);
        const renderer=new Resvg(frame.svg,{font:{loadSystemFonts:false}});
        const image=renderer.render();
        let png:Uint8Array;
        try {png=image.asPng().slice();} finally {image.free();renderer.free();}
        const {error}=await admin.storage.from("keep-media").upload(captionPath(prefix,revision,cursor+i),png,{contentType:"image/png",upsert:true});
        if(error)throw new Error("Keep could not save the caption artwork. Please try again.");
        frames.push({height:frame.height,y:frame.y});
      }
      return reply({revision,frames,nextCursor:cursor+batch.length<texts.length?cursor+batch.length:null});
    }catch(error){
      return fail(error instanceof Error && error.message.startsWith("The selected caption font")?error.message:
        "Keep could not prepare the caption artwork. Your edits are saved; no video was submitted.",503);
    }
  }
  const findJob = (hash: string) => admin.from("keep_render_jobs").select("*")
    .eq("keep_id", keepId).eq("owner_id", owner).eq("revision_hash", hash).maybeSingle();
  let {data: found} = await findJob(revision);
  // Do not strand a paid render submitted just before a composition engine upgrade.
  // Only the exact same authorized published snapshot may finish an older job.
  // Completed old versions remain available via keep-publish, and a new start
  // after completion uses the current composition revision.
  if (!found && ["status","start","recover"].includes(String(request.action))) {
    for (const version of LEGACY_RENDER_COMPOSITION_VERSIONS) {
      const oldRevision = await renderRevisionHash(project, version);
      const {data: old} = await findJob(oldRevision);
      if (old && (["queued","rendering"].includes(old.status) || (request.action === "recover" && old.status === "failed" && old.provider_render_id))) {
        found = old;
        revision = oldRevision;
        break;
      }
    }
  }
  const job = found as Job | null;
  if (request.action === "status") {
    if (!job) return reply({ status: "not_started", captionPreparation:true });
    if (job.status === "ready" || job.status === "failed" || !job.provider_render_id)
      return reply(await ownerStatus(job, keepId, auth));
    try {
      const result = await providerCall("/render/" + encodeURIComponent(job.provider_render_id));
      const shot = result?.response;
      if (shot?.status === "failed") {
        await admin.from("keep_render_jobs").update({
          status: "failed", error_message: "Shotstack could not complete the film.", updated_at: new Date().toISOString(),
        }).eq("id", job.id).eq("status","rendering").eq("provider_render_id",job.provider_render_id);
        return reply({ id: job.id, status: "failed", hasProviderRender: true, error: "Rendering failed; your existing Keep remains available." });
      }
      if (shot?.status !== "done") return reply({ id: job.id, status: "rendering", providerStatus: String(shot?.status || "queued") });
      if (typeof shot.url !== "string" || !shot.url.startsWith("https://"))
        throw new Error("The finished video was not available.");
      verifyProviderDuration(shot.duration, job.expected_duration_seconds);
      // Validate the complete response, even when the CDN omits Content-Length.
      // Every attempt writes a new immutable path, so a corrupt or partial old
      // upload cannot be mistaken for a successful retry (or overwrite a ready film).
      const head = await fetch(shot.url, { method: "HEAD", signal: AbortSignal.timeout(10000) });
      const declared = head.ok ? contentLength(head.headers) : undefined;
      if (declared !== undefined) assertFilmSize(declared);
      const video = await fetch(shot.url, {signal: AbortSignal.timeout(120000)});
      if (!video.ok || !video.body) throw new Error("The finished video could not be retrieved.");
      const actualLength = contentLength(video.headers);
      if (actualLength !== undefined && (actualLength > MAX_MP4_BYTES || actualLength < 1024)) {
        await video.body.cancel();
        assertFilmSize(actualLength);
      }
      const path = owner + "/publications/" + keepId + "/renders/" + revision + "-" + crypto.randomUUID() + ".mp4";
      let bytes = 0;
      const stream = video.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          bytes += chunk.byteLength;
          if (bytes > MAX_MP4_BYTES) throw new Error("The 1080p MP4 is above the 450 MB storage safety limit.");
          controller.enqueue(chunk);
        },
      }));
      // Stream the full MP4 rather than buffering a 1080p movie in Edge memory.
      const { error } = await admin.storage.from("keep-media").upload(path, stream, {
        upsert: false, contentType: "video/mp4", cacheControl: "3600",
      });
      try {
        if (error) throw new Error("The finished video could not be stored: " + error.message);
        assertFilmSize(bytes);
        if ((declared !== undefined && bytes !== declared) || (actualLength !== undefined && bytes !== actualLength))
          throw new Error("Keep could not verify the complete downloaded MP4.");
        const { data: verified, error: verifyError } = await admin.storage.from("keep-media").createSignedUrl(path, 300);
        if (verifyError || !verified?.signedUrl) throw new Error("The saved video could not be verified.");
        await verifyStoredBytes(verified.signedUrl, bytes);
        // Probe the privately STORED copy (not just the Shotstack source) for
        // its video/audio codecs, portrait resolution and full runtime.
        const mix = project.audioMix as RenderProject["audioMix"];
        const probe = await providerCall("/probe/" + encodeURIComponent(verified.signedUrl), {signal:AbortSignal.timeout(20000)});
        verifyFinishedMedia(probe, job.expected_duration_seconds, !mix?.voiceMuted || !mix?.musicMuted);
        const { data: finalized, error: updateError } = await admin.from("keep_render_jobs").update({
          status: "ready", render_path: path, error_message: null, updated_at: new Date().toISOString(),
        }).eq("id", job.id).eq("status", "rendering").eq("provider_render_id", job.provider_render_id).select("id").maybeSingle();
        if (updateError) throw new Error("The completed film could not be finalized.");
        if (!finalized) {
          // Another poll may have finished (or the user retried) in the meantime.
          await admin.storage.from("keep-media").remove([path]);
          const {data:latest} = await findJob(revision);
          return reply(latest ? await ownerStatus(latest as Job, keepId, auth) : {status:"not_started"});
        }
      } catch (cause) {
        // Only delete this attempt's uncommitted output, never another render.
        // If the database acknowledgement was lost, preserve the referenced file.
        const {data:latest,error:lookupError}=await findJob(revision);
        if (!lookupError && latest?.render_path !== path) await admin.storage.from("keep-media").remove([path]);
        if (latest?.status === "ready") return reply(await ownerStatus(latest as Job, keepId, auth));
        throw cause;
      }
      return reply(await ownerStatus({ ...job, status: "ready", render_path: path }, keepId, auth));
    } catch (cause) {
      // Stop the endless verifying loop. Retain the Shotstack render ID so the
      // existing completed MP4 can be recovered without another paid render.
      const detail = cause instanceof Error ? cause.message : "Unknown storage error";
      const tooLarge = /EntityTooLarge|Payload too large|maximum allowed size|exceeded.*size/i.test(detail);
      const message = detail.includes("above the 450 MB storage safety limit") ? detail
        : tooLarge
        ? "The finished MP4 exceeds the Supabase global upload limit. Raise Storage Settings > Global file size limit, then select Retry saving existing MP4. Shotstack does not need to render it again."
        : (detail.startsWith("Keep could not verify") ? detail : "The finished MP4 could not pass its final quality checks.") +
          " Select Retry saving existing MP4 to check the same render again without submitting a new one.";
      const {data: failed} = await admin.from("keep_render_jobs").update({
        status: "failed", error_message: message, updated_at: new Date().toISOString(),
      }).eq("id", job.id).eq("status","rendering").eq("provider_render_id",job.provider_render_id).select("id").maybeSingle();
      if (!failed) {
        const {data:latest} = await findJob(revision);
        if (latest) return reply(await ownerStatus(latest as Job, keepId, auth));
      }
      return reply({ id: job.id, status: "failed", hasProviderRender: true, error: message });
    }
  }
  if (request.action === "recover") {
    if (!job?.provider_render_id || job.status !== "failed")
      return fail("No failed Shotstack render is available to recover.", 409);
    const { error } = await admin.from("keep_render_jobs").update({
      status: "rendering", error_message: null, updated_at: new Date().toISOString(),
    }).eq("id", job.id).eq("status", "failed");
    if (error) return fail("Could not resume saving the existing MP4.", 503);
    return reply({ id: job.id, status: "rendering", providerStatus: "recovering" });
  }
  if (request.action !== "start" && request.action !== "retry") return fail("Unknown action.", 404);
  if (job && request.action === "start") return reply(await ownerStatus(job, keepId, auth));
  if (request.action === "retry" && (!job || job.status !== "failed"))
    return reply(job ? await ownerStatus(job, keepId, auth) : { status: "not_started" });
  if (!Deno.env.get("SHOTSTACK_API_KEY"))
    return fail("Rendering is not enabled yet. Your existing Keep is still available.", 503);
  // Legacy whole-file caption recovery can space every phrase uniformly.
  // Never spend a render on those visibly unsynchronized captions.
  const cues = Array.isArray(project.captionCues) ? project.captionCues as Array<{start:number;end:number}> : [];
  if (project.captionStyle !== "None" && cues.length > 12) {
    let uniformOverlaps = 0;
    for (let i = 1; i < cues.length; i++) {
      const overlap = Number(cues[i - 1]?.end) - Number(cues[i]?.start);
      if (overlap >= 0.075 && overlap <= 0.135) uniformOverlaps++;
    }
    if (uniformOverlaps >= (cues.length - 1) * 0.85) {
      return fail("These captions were spaced approximately, not aligned to your recorded voice. Reopen the Keep, re-sync Captions, and publish again before rendering. Your Keep is still safe.", 409);
    }
  }
  if (project.audioMix && typeof project.audioMix !== "object")
    return fail("The selected audio settings are invalid.");
  const mood = String(project.musicMood);
  const musicPath = soundtrackPath(mood);
  if (!musicPath && !(project.audioMix as Record<string, unknown> | undefined)?.musicMuted)
    return fail("The selected soundtrack is unavailable.");
  const measuredDuration = Number(request.musicDurationSec);
  if (musicPath && !((project.audioMix as Record<string, unknown> | undefined)?.musicMuted) &&
      !soundtrackDurationMatches(mood, measuredDuration))
    return fail("The original soundtrack could not be verified. Reload and retry before rendering.");
  const musicDurationSec = soundtrackDuration(mood);
  const renderProject=project as unknown as RenderProject;
  try { verifyProject(renderProject); }
  catch (error) { return fail(error instanceof Error ? error.message : "The Keep timeline is incomplete.", 409); }
  // The prepared artwork must belong to this exact published revision.
  // No browser-controlled storage path or remote URL is accepted.
  let captionAssets:Record<string,CaptionAsset>|undefined;
  if(renderProject.captionStyle!=="None"){
    const texts=captionTexts(renderProject.captionCues,renderProject.voiceDuration);
    if(request.captionRevision!==revision || !usableFrames(request.captionFrames,texts.length))
      return fail("Prepare your caption artwork first. Reload this page and try again. No video was submitted.",409);
    const frames=request.captionFrames;
    const paths=texts.map((_,i)=>captionPath(prefix,revision,i));
    const {data,error}=await admin.storage.from("keep-media").createSignedUrls(paths,14400);
    if(error || !data || data.length!==paths.length || data.some(item=>!item.signedUrl))
      return fail("The caption artwork is incomplete. Retry preparing your film. No video was submitted.",409);
    const urls=new Map(data.map(item=>[item.path,item.signedUrl]));
    captionAssets=Object.fromEntries(texts.map((text,i)=>[text,{...frames[i],url:urls.get(paths[i])!}]));
  }
  const expected=filmDuration(renderProject);
  // Only reset a failed job after the nonbillable project validation. The
  // compare-and-set prevents two concurrent retries creating duplicate renders.
  // An explicit user retry can resubmit a failed revision. Never retry a
  // still-active job: that could generate duplicate billable videos.
  if (request.action === "retry" && job) {
    const { data: reset, error: resetError } = await admin.from("keep_render_jobs")
      .update({ status: "queued", provider_render_id: null, error_message: null,
        updated_at: new Date().toISOString() })
      .eq("id", job.id).eq("status", "failed").select("id").maybeSingle();
    if (resetError || !reset) return fail("The saved film couldn't be restarted. Please try again.", 409);
  }
  let insertedId: string;
  if (request.action === "retry" && job) {
    insertedId = job.id;
  } else {
    const { data: inserted, error: insertError } = await admin.from("keep_render_jobs").insert({
      keep_id: keepId, owner_id: owner, revision_hash: revision, expected_duration_seconds: expected,
      status: "queued",
    }).select("id").single();
    if (insertError || !inserted) {
      const { data: existing } = await admin.from("keep_render_jobs").select("*")
        .eq("keep_id", keepId).eq("revision_hash", revision).eq("owner_id", owner).maybeSingle();
      return existing ? reply(publicStatus(existing as Job)) : fail("Unable to queue the film.", 503);
    }
    insertedId = inserted.id;
  }
  try {
    const { data: signed, error: signError } = await admin.storage.from("keep-media")
      .createSignedUrls(paths, 14400);
    if (signError || !signed || signed.some(s => s.error || !s.signedUrl))
      throw new Error("One of the original files could not be read.");
    const map = new Map(signed.map(s => [s.path, s.signedUrl!]));
    const dimensions: Record<string,MediaDimensions>={};
    // Only inspect the already-validated, signed original assets. No uploads,
    // no new provider, and no generated replacement media. Small photo headers
    // are inspected locally; videos/unsupported headers use the existing
    // Shotstack read-only media inspector.
    const unique=[...new Map(renderProject.memories.map(m=>[m.storagePath,m])).values()];
    const pending=unique.slice();
    const inspect=async()=>{
      for(let m=pending.shift();m;m=pending.shift()){
        const uri=map.get(m.storagePath);
        if(!uri)throw new Error("Missing memory source.");
        let info=m.kind==="image"?await inspectStill(uri):undefined;
        // Every source must be readable, including centered photos.
        if(!info){
          try {
            info=probeDimensions(await providerCall("/probe/"+encodeURIComponent(uri),{signal:AbortSignal.timeout(12000)}));
          } catch { /* report a safe preflight failure rather than a bad crop */ }
        }
        if(!info){
          const index=renderProject.memories.findIndex(scene=>scene.storagePath===m.storagePath)+1;
          console.warn("keep-render media preflight failed", JSON.stringify({index,kind:m.kind}));
          throw new Error("Keep could not verify "+m.kind+" "+index+" in your story. Your edits are saved. Try rendering again; if it continues, check that moment in the editor. No video was submitted.");
        }
        dimensions[m.storagePath]=info;
        if (m.kind === "video") {
          for (const [index,scene] of renderProject.memories.entries()) {
            if (scene.storagePath===m.storagePath) verifyVideoSource(info.duration,scene.videoStartSec,index+1,scene.videoEndSec);
          }
        }
      }
    };
    await Promise.all(Array.from({length:Math.min(8,pending.length)},inspect));
    const sources: ShotstackSources = {
      voiceUrl: map.get(String(project.renderVoicePath ?? project.voicePath))!,
      memoryUrls: Object.fromEntries(renderProject.memories.map(m=>[m.storagePath,map.get(m.storagePath)!])),
      mediaDimensions:dimensions,
      ...(musicPath && musicDurationSec ? {musicUrl: "https://keep-v1.vercel.app" + musicPath, musicDurationSec} : {}),
    };
    if (!renderProject.audioMix?.voiceMuted) {
      try {
        verifyNarration(await providerCall("/probe/" + encodeURIComponent(sources.voiceUrl), {signal:AbortSignal.timeout(15000)}), renderProject.voiceDuration);
      } catch (cause) {
        if (cause instanceof Error && cause.message.startsWith("Keep could not verify")) throw cause;
        throw new Error("Keep could not verify the saved voice recording. Please retry; no video was submitted.");
      }
    }
    if(captionAssets) sources.captionAssets=captionAssets;
    const edit = buildShotstackEdit(renderProject, sources);
    verifyComposition(renderProject, sources, edit);
    const body=JSON.stringify(edit);
    if(new TextEncoder().encode(body).byteLength>390*1024)throw new Error("Keep could not verify the film request size. Try shortening the story or removing repeated clips. No render was submitted.");
    const result = await providerCall("/render", { method: "POST", body });
    if (!uuid(result?.response?.id)) throw new Error("The provider did not create a render job.");
    await admin.from("keep_render_jobs").update({
      status: "rendering", provider_render_id: result.response.id, updated_at: new Date().toISOString(),
    }).eq("id", insertedId).eq("status", "queued");
    return reply({ id: insertedId, status: "rendering" }, 202);
  } catch (cause) {
    const detail=cause instanceof Error && cause.message.startsWith("Keep could not verify") ? cause.message : "Could not submit the film. No published Keep was changed.";
    await admin.from("keep_render_jobs").update({
      status: "failed", error_message: detail,
      updated_at: new Date().toISOString(),
    }).eq("id", insertedId);
    // Return the durable failed state, so the creator can immediately retry
    // a rejected submission. Never represent it as a recoverable finished MP4.
    return reply({ id: insertedId, status: "failed", hasProviderRender: false,
      error: detail + " Your existing Keep remains available." });
  }
});
