import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import os from "node:os";
import { spawn, execFileSync } from "node:child_process";
import ts from "typescript";
// Node 22+; actual production transport in Chrome's OfflineAudioContext.
// No personal Keep data or external network request.
const repo = process.cwd();
const paths = [
  "src/lib/keep-soundtrack-transport.ts",
  "src/lib/keep-audio-rate.ts",
  "supabase/functions/keep-render/soundtrack.ts",
];
const modules = new Map(
  paths.map((p) => [
    "/" + p.replace(/\.ts$/, ".js"),
    ts
      .transpileModule(fs.readFileSync(p, "utf8"), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
      })
      .outputText.replace(/from "(\.[^"]+)"/g, 'from "$1.js"'),
  ]),
);
const html = `<html><body><script type="module">
import {createSoundtrackTransport} from '/src/lib/keep-soundtrack-transport.js';
import {MUSIC_FILES,soundtrackIntegrity,soundtrackDurationMatches} from '/supabase/functions/keep-render/soundtrack.js';
const results=[];
async function verify(mood,rate) {
 const length=rate*2,ctx=new OfflineAudioContext(2,length,rate);
 const path=MUSIC_FILES[mood];
 const original=await ctx.decodeAudioData(await (await fetch(path,{integrity:soundtrackIntegrity(mood)})).arrayBuffer());
 if(!soundtrackDurationMatches(mood, original.duration)||original.sampleRate!==rate||original.numberOfChannels!==2) throw Error('source metadata invalid '+mood);
 const transport=createSoundtrackTransport(ctx,ctx.destination,mood,160);
 const offset=rate===44100?37:103;
 transport.seek(offset);
 await transport.play();
 for(let i=0;i<80;i++)transport.setTotal(160+i*.001);
 const rendered=await ctx.startRendering();
 let error=0,signal=0,peak=0;
 for(let c=0;c<2;c++){
   const actual=rendered.getChannelData(c),expected=original.getChannelData(c);
   for(let i=Math.round(rate*.05);i<length;i++){
     const baseline=expected[offset*rate+i], d=actual[i]-baseline;
     error+=d*d; signal+=baseline*baseline; peak=Math.max(peak,Math.abs(d));
   }
 }
 const normalizedError=Math.sqrt(error/Math.max(signal,1e-20));
 transport.stop();
 if(normalizedError>0.0001||signal===0) throw Error('waveform mismatch '+mood+' '+rate+' '+normalizedError);
 return {mood,rate,normalizedError,peak};
}
async function verifyPauseResume() {
 const rate=48000,length=rate*2,ctx=new OfflineAudioContext(2,length,rate);
 const mood='Piano', original=await ctx.decodeAudioData(await (await fetch(MUSIC_FILES[mood],{integrity:soundtrackIntegrity(mood)})).arrayBuffer());
 const transport=createSoundtrackTransport(ctx,ctx.destination,mood,120);
 transport.seek(37);
 await transport.play();
 let pausedAt=0;
 const interrupted=ctx.suspend(.4).then(async()=>{
   pausedAt=ctx.currentTime;
   // Repeated stall and playing signals in the same audio quantum must
  // produce only one clean fade-out and one clean fade-in, not two sources.
   transport.pause();transport.pause();
   await Promise.all([transport.play(),transport.play()]);
   await ctx.resume();
 });
 const rendered=await ctx.startRendering();
 await interrupted;
 const at=Math.round(pausedAt*rate), fade=Math.round(.025*rate), offset=37*rate;
 let signal=0,error=0;
 for(let c=0;c<2;c++) {
   const actual=rendered.getChannelData(c),expected=original.getChannelData(c);
   for(let i=at;i<length;i++) {
     const gain=i<at+fade?Math.max(0,1-(i-at)/fade):Math.min(1,(i-at-fade)/fade);
     const sample=expected[offset+i-(i>=at+fade?fade:0)]*gain;
     const d=actual[i]-sample;error+=d*d;signal+=sample*sample;
   }
 }
 transport.stop();
 const normalizedError=Math.sqrt(error/Math.max(signal,1e-20));
 if(normalizedError>.0001||signal===0)throw Error('pause/resume waveform mismatch '+normalizedError);
 return {normalizedError,pausedAt};
}
try {
 for(const rate of [44100,48000]) for(const mood of Object.keys(MUSIC_FILES)){results.push(await verify(mood,rate));window.progress=results.length;}
 let invalidRejected=false;try{await fetch(MUSIC_FILES.Piano,{integrity:soundtrackIntegrity('Romantic')});}catch{invalidRejected=true;}
 if(!invalidRejected)throw Error('bad-file integrity mismatch not rejected');
 window.done={results,invalidRejected,pauseResume:await verifyPauseResume()};
}catch(e){window.done={error:String(e),results};}
</script></body></html>`;
const server = http.createServer((req, res) => {
  const url = req.url;
  if (url === "/") {
    res.setHeader("content-type", "text/html");
    res.end(html);
    return;
  }
  if (modules.has(url)) {
    res.setHeader("content-type", "text/javascript");
    res.end(modules.get(url));
    return;
  }
  if (url.startsWith("/audio/")) {
    const f = path.join(repo, "public", url);
    if (fs.existsSync(f)) {
      res.setHeader("content-type", "audio/mpeg");
      res.setHeader("content-length", fs.statSync(f).size);
      fs.createReadStream(f).pipe(res);
      return;
    }
  }
  res.statusCode = 404;
  res.end();
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const chrome =
  process.env.CHROME_BIN ||
  ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].find((name) => {
    try {
      execFileSync(name, ["--version"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  });
if (!chrome) {
  server.close();
  throw Error("Install Chromium or Chrome, or set CHROME_BIN to verify audio in a real browser.");
}
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "keep-browser-audio-qa-"));
const browser = spawn(
  chrome,
  [
    "--headless=new",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--remote-debugging-port=0",
    "--user-data-dir=" + profile,
    "http://127.0.0.1:" + port,
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
try {
  const endpoint = await new Promise((r, j) => {
    let output = "";
    browser.stderr.on("data", (d) => {
      output += d.toString();
      const m = output.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
      if (m) r(m[1]);
    });
    browser.on("exit", (c) => j(Error("Chrome exit " + c + " " + output.slice(-1500))));
    setTimeout(() => j(Error("No DevTools")), 10000).unref();
  });
  let page;
  for (let i = 0; i < 20 && !page; i++) {
    const tabs = await (await fetch("http://127.0.0.1:" + endpoint + "/json")).json();
    page = tabs.find((x) => x.type === "page");
    if (!page) await new Promise((r) => setTimeout(r, 250));
  }
  if (!page) throw Error("No Chrome test page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const evaluate = (expression) =>
    new Promise((r, j) => {
      const n = ++id;
      const cb = (e) => {
        const data = JSON.parse(e.data);
        if (data.id === n) {
          ws.removeEventListener("message", cb);
          if (data.error) j(data.error);
          else r(data.result.result.value);
        }
      };
      ws.addEventListener("message", cb);
      ws.send(
        JSON.stringify({
          id: n,
          method: "Runtime.evaluate",
          params: { expression, returnByValue: true },
        }),
      );
    });
  let last = -1;
  for (let i = 0; i < 150; i++) {
    const done = await evaluate("window.done");
    if (done) {
      console.log(JSON.stringify(done, null, 2));
      if (done.error) process.exitCode = 1;
      break;
    }
    const p = await evaluate("window.progress || 0");
    if (p !== last) {
      console.log("Verified " + p + " / 20 decoded tracks");
      last = p;
    }
    await new Promise((r) => setTimeout(r, 1000));
    if (i === 149) throw Error("timeout");
  }
  ws.close();
} finally {
  browser.kill();
  server.close();
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    /* Chrome may still be shutting down */
  }
}
