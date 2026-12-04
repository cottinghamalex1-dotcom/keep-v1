import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

// Real browser layout regression: use the compiled production stylesheet and
// the creator's shell/studio structure, with synthetic, non-personal content.
const assets = ".output/public/assets";
const cssPath =
  process.env.KEEP_STUDIO_CSS ||
  path.join(
    assets,
    fs.readdirSync(assets).find((name) => /^styles-.*\.css$/.test(name)) ?? "styles.css",
  );
const css = fs.readFileSync(cssPath, "utf8");
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>${css}</style></head><body>
<main class="app-shell keep-creator-app keep-creator-app--editor">
  <div id="tier" class="border-b border-border/40 px-4 py-2 text-center text-[11px] text-muted-foreground">Signature · 3:00 finished film · 2 contributors</div>
  <div id="save" role="status" class="flex min-h-8 items-center justify-center gap-1.5 border-b border-border/40 bg-background px-4 py-1.5 text-center text-[10px] leading-4 text-muted-foreground">Saving to your account…</div>
  <div id="warning" role="alert" class="mx-4 mt-3 rounded-xl border border-[#AD8F66] bg-[#FFF9F1] px-4 py-3 text-xs leading-5 text-[#594C40]" hidden>Account backup is paused. Your latest changes are protected on this device. <button>Retry</button></div>
  <div class="page-enter keep-screen keep-screen--editor">
    <div class="keep-studio keep-studio--expanded" style="--keep-studio-stage-size:46%">
      <div class="keep-studio-header flex items-center justify-between px-5 pt-[max(14px,env(safe-area-inset-top))]"><div class="flex gap-1"><button class="h-10">Back</button><button>Help</button></div><div class="flex gap-1"><button>Undo</button><button>Redo</button><button>Preview</button><button>Final touches</button></div></div>
      <audio></audio>
      <div class="keep-studio-stage"><div class="keep-studio-canvas-wrap"><div class="keep-studio-canvas relative aspect-[9/16] overflow-hidden rounded-2xl bg-card shadow-lg"></div></div></div>
      <section class="keep-studio-preview-controls" hidden><button>Play preview</button></section>
      <div class="keep-studio-splitter"><span class="keep-studio-splitter__grip"></span></div>
      <div class="keep-studio-workspace"><section class="keep-studio-compact p-3.5"><h2>Photos</h2>${Array.from({ length: 30 }, (_, i) => `<p class="py-4">Photo tool ${i + 1}</p>`).join("")}</section></div>
      <nav class="keep-studio-tools keep-studio-tools--full" aria-label="Editing tools">${["Photos", "Captions", "Music", "Voice", "Style"].map((label) => `<button type="button"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg><span>${label}</span></button>`).join("")}</nav>
    </div>
  </div>
</main></body></html>`;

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
if (!chrome) throw Error("Install Chrome/Chromium or set CHROME_BIN.");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "keep-studio-layout-"));
const server = http.createServer((req, res) => {
  if (req.url !== "/") {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader("content-type", "text/html");
  res.end(html);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = spawn(
  chrome,
  [
    "--headless=new",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--remote-debugging-port=0",
    "--user-data-dir=" + profile,
    url,
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
let ws;
try {
  const port = await new Promise((resolve, reject) => {
    let output = "";
    browser.stderr.on("data", (data) => {
      output += data.toString();
      const match = output.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
      if (match) resolve(match[1]);
    });
    browser.on("exit", (code) => reject(Error("Chrome exited: " + code)));
    setTimeout(() => reject(Error("No DevTools endpoint")), 10000).unref();
  });
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  ws = new WebSocket(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));
  let id = 0;
  const command = (method, params) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      const receive = (event) => {
        const response = JSON.parse(event.data);
        if (response.id !== n) return;
        ws.removeEventListener("message", receive);
        if (response.error) reject(response.error);
        else resolve(response.result);
      };
      ws.addEventListener("message", receive);
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const evaluate = async (expression) => {
    const response = await command("Runtime.evaluate", { expression, returnByValue: true });
    if (response.exceptionDetails) throw Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  for (
    let i = 0;
    i < 50 && (await evaluate("!!document.querySelector('.keep-studio')")) !== true;
    i++
  )
    await new Promise((resolve) => setTimeout(resolve, 100));
  const cases = [
    { width: 440, height: 764, size: 26, banner: true },
    { width: 390, height: 650, size: 67, banner: true },
    { width: 320, height: 568, size: 67, banner: true, warning: true },
    { width: 430, height: 900, size: 46, banner: false },
    { width: 667, height: 375, size: 67, banner: true },
    { width: 1280, height: 720, size: 46, banner: true },
  ];
  for (const c of cases) {
    await command("Emulation.setDeviceMetricsOverride", {
      width: c.width,
      height: c.height,
      deviceScaleFactor: 1,
      mobile: c.width < 768,
    });
    const result = await evaluate(`(() => {
      const c = ${JSON.stringify(c)}, studio = document.querySelector('.keep-studio'), dock = document.querySelector('.keep-studio-tools'), workspace = document.querySelector('.keep-studio-workspace');
      document.querySelector('.keep-screen').style.animation = 'none';
      document.querySelector('#tier').hidden = !c.banner;
      document.querySelector('#save').hidden = !c.banner;
      document.querySelector('#warning').hidden = !c.warning;
      studio.style.setProperty('--keep-studio-stage-size', c.size + '%');
      workspace.scrollTop = 0;
      const before = dock.getBoundingClientRect();
      const buttons = [...dock.querySelectorAll('button')].map(button => {
        const r = button.getBoundingClientRect(), target = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
        return { label: button.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, clickable: !!target && button.contains(target) };
      });
      const panel = workspace.getBoundingClientRect(), canvas = document.querySelector('.keep-studio-canvas').getBoundingClientRect();
      workspace.scrollTop = workspace.scrollHeight;
      return { viewport: window.innerHeight, viewportWidth: window.innerWidth, dockBottom: before.bottom, scrolledDockBottom: dock.getBoundingClientRect().bottom, scrollTop: workspace.scrollTop, panelHeight: panel.height, canvasHeight: canvas.height, bodyHeight: document.documentElement.scrollHeight, buttons };
    })()`);
    assert.ok(result.dockBottom <= result.viewport + 1, JSON.stringify({ c, result }));
    assert.ok(
      result.buttons.length === 5 &&
        result.buttons.every(
          (b) =>
            b.clickable &&
            b.top >= 0 &&
            b.bottom <= result.viewport + 1 &&
            b.left >= 0 &&
            b.right <= result.viewportWidth + 1,
        ),
      JSON.stringify({ c, result }),
    );
    assert.ok(
      result.panelHeight > 24 && result.canvasHeight > 0 && result.scrollTop > 0,
      JSON.stringify({ c, result }),
    );
    assert.ok(
      Math.abs(result.scrolledDockBottom - result.dockBottom) < 1 &&
        result.bodyHeight <= result.viewport + 1,
      JSON.stringify({ c, result }),
    );
    console.log(
      `Verified five reachable tabs at ${c.width}×${c.height}, ${c.size}% preview, banners ${c.banner ? "on" : "off"}${c.warning ? " + warning" : ""}.`,
    );
  }
} finally {
  ws?.close();
  browser.kill();
  server.close();
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    /* Chrome is shutting down. */
  }
}
