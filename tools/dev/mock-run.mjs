// Dev harness: a scenario on the mock Overleaf, traced. Starts the mock with a
// project (folder or Overleaf source ZIP) and Chromium with the extension
// (:9223, .chrome-profile-3), waits for the first page, plays the steps the
// way Overleaf's editor delivers them, and writes what happened:
//   target/mock-run/<name>/trace.txt   every core request and reply, package
//                                      fetches, layouts, console errors, by ms
//   target/mock-run/<name>/<shot>.png  screenshots the steps ask for
//   target/mock-run/<name>/worker-console.txt  the workers' console (a core panic's message)
//   target/mock-run/<name>/core-log.txt  the core's build log (with rebuild traces: a "trace" step)
// and prints the timeline and a summary (builds, worst build, final status).
//
//   node tools/dev/mock-run.mjs SCENARIO.json [--fresh] [--keep]
//
// SCENARIO.json:
//   { "project": "path/to/dir-or.zip", "name": "circuitikz",
//     "steps": [
//       { "type": "circuitikz", "after": "\\usepackage{", "last": true, "keys": 150 },  // key by key, 150 ms apart, after the last match
//       { "type": "\\usepackage{}\n", "before": "\\begin{document}" },      // one edit (a paste)
//       { "replace": "Intro", "with": "Introduction" },
//       { "idle": 1500 },            // until nothing happens for 1.5 s (and no package in flight)
//       { "cpu": 3000 },             // the main thread over 3 s: busy, long tasks, hottest functions (on a "type" step: from its first key)
//       { "wait": 2000 },
//       { "shot": "after-package" },
//       { "clean": true },           // ⟳ Clean recompile
//       { "scroll": 5 },             // the ⚡ view scrolled to page 6
//       { "recompile": true },       // Overleaf's Recompile (the local pdflatex)
//       { "dblpage": [0, 0.3, 0.4] }, // double-click page 0 at 30% across, 40% down: the editor's selection after
//       { "cursor": "Every writer" },  // the cursor put in that text: the word's highlight boxes 150 ms after
//       { "select": "Every writer", "lines": 3 }, // that text selected in the editor: the page's marks 1.5 s after,
//                                    // one a line on 3 lines and no cursor's word marked, else the run fails
//       { "dbltext": "Every writer" }, // double-click the editor at that text: the page's highlight boxes after
//       { "dbloutline": "Section 3" }, // double-click that heading in the file outline
//       { "replacefile": "fig.png", "b64": "…", "ms": 60000 }, // the binary file replaced as Overleaf says it is; until the session's PDF changes, else the run fails
//       { "addfile": "img/fig.png", "b64": "…", "ms": 60000 }, // a file new to the project (its folder too) uploaded as Overleaf says it is; until the session's PDF changes, else the run fails
//       { "compare": 1, "has": ["regex"], "ms": 60000 }, // Changes' Diff from version 1, as clicked; until its footer counts changes and diff.tex has each regex, else the run fails
//       { "onpage": "Typed words", "ms": 60000 }, // until that text is on a page, else the run fails
//       { "reload": 3, "ms": 120000 }, // the tab reloaded 3 times, each until its first page, else the run fails
//       { "secondtab": true, "ms": 120000 }, // the project in a second tab: its first page, or its panel saying why it has none; else (neither in time) the run fails
//       { "secondtab": "page", "ms": 120000 }, // the same, its first page required
//       { "sweep": 2000, "frame": 34 }, // the mouse swept over the pages 2 s: no long task, frames' p95 within 34 ms
//       { "viewport": 1000 },        // the window 1000 px wide (the PDF pane narrower); 0: as it was
//       { "histfail": 2 },           // the mock's next 2 history reads fail (503): Changes' error and Try again
//       { "rootdoc": "main.tex" },   // Overleaf's main document changed (its Menu), as its socket tells the editor
//       { "graph": "saved", "ms": 60000 }, // until the build's persisted graph is saved and kept (IndexedDB), else the run fails
//       { "graph": "loaded", "ran": 0 }, // the load's first build took the graph kept and ran 0 nodes (">0": some), else the run fails
//       { "graph": "none" },         // the load's first build loaded no graph, else the run fails
//       { "files": "clear" },        // no project file kept in this browser (filestore.ts): the next open fetches every one
//       { "graph": "clear" },        // no graph kept (graphs off, a reload, dropped and on, a reload): the next open is a first
//       { "serveredit": "main.tex", "from": "a", "to": "b" } // the document changed on the server, the tab not told
//     ] }
//   "strict": true // (top level) the run fails on any exception or console error in the
//                  // tab or the extension (the release gate's: test/scenarios/ci.json)
//   "storage": { "toured": false } // (top level) over the onboarded settings (tools/dev/onboarded.mjs)
//   "browserLang": "ar-SA"         // (top level) the browser's language (Chrome's --lang; en-US by default):
//                                  // ⚡ Instant's Automatic language follows it when Overleaf's is English
//   "nofirst": true              // (top level) the steps begin without waiting for the first tab's first page
//   "budget": { "ms": 30000, "packs": 12, "nopack": "^hyphen-" } // (top level) the first page within 30 s of
//                  // the tab's navigation, at most 12 packages fetched for it, none matching ^hyphen-; else
//                  // the run fails (the release gate's time check: a stale format rebuilt in the tab
//                  // fetches every language's patterns). On a "reload" step: each reload's.
//   "mockEnv": { "MOCK_BULK": "3000:4:20" } // (top level) the mock server's environment besides (tools/mock/server.mjs)
//   steps also: { "start": { "failure": "worker-fetch", "zip": "hang" }, "until": "expr", "ms": 30000 } // the tab's start
//                  // again, failing so (content-main.ts testFailure; the mock's zipmode), until `expr` (content script) holds;
//                  // "pane": "late": Overleaf's PDF pane laid out only when the page calls mockShowPane()
//   { "moving": "#opening .sheet", "is": true, "gap": 600 } // that element of the panel on screen and its pixels
//                  // changing (an animation playing) is `is`, else the run fails
//   { "zipmode": "ok", "until": "expr", "ms": 60000 } // the mock's downloads answer so from here (a held one sent
//                  // whole), the tab not reloaded; until `expr` (content script) holds, else the run fails
//   { "ua": { "userAgent": "…", "metadata": { "platform": "macOS", "platformVersion": "27.2.1", … } } } // the tab's
//                  // user agent and client hints as another machine's (Emulation.setUserAgentOverride)
//                { "debuginfo": "status" | "logs" | "problems", "has": ["regex", …], "hasnt": […], "badge": true } // Copy debug info reached from that
//                  // toolbar button and copied; the clipboard's text has each, and none of hasnt; "badge": its problems line
//                  // (errors + warnings) the diagnostics button's badge
//   "root": "report.tex"         // (top level) Overleaf's main document for the project (the mock's MOCK_ROOT; unset, none)
//   "history": "test/scenarios/changes.history.json" // (top level) the project's history (the mock's MOCK_HISTORY:
//                  // a generated one, change by change, tools/mock/history-gen.mjs; or a sketch of its sessions,
//                  // test/scenarios/fx-history.json), for Changes' Diff and Blame;
//                  // its steps also: { "click": "css selector" } (the page's, else the panel's, else Changes') and
//                  // { "check": "expr", "is": value, "what": "…", "ms": 5000 } (the content script's world; "page": true,
//                  // the page's; "ms": polled until it is, that long) and { "pointer": "css selector", "nth": 3, "dx": 60,
//                  // "press": true, "shift": true, "double": true } (the mouse there, clicked) and
//                  // { "dragfrom": "css selector", "to": "css selector", "midshot": "name" } (a drag) and { "key": "]" }
//   "dashboard": "test/scenarios/dashboard/projects.json" // (top level) the project dashboard
//                  // (/project, tools/mock/dashboard.html) with those projects and folders,
//                  // after the onboarding, in place of the editor; its steps:
//     { "shot": "light" }, { "wait": 500 }, { "eval": "expr" },  // as above (eval: the page's world; "cs": true, the content script's)
//     { "theme": "dark" },          // Overleaf's dark theme ("light": its light one)
//     { "settings": { "statusColumn": true } }, // the extension's settings changed, as by its popup
//     { "account": "test/scenarios/dashboard/few.json" }, // another account's projects and folders, the page loaded again
//     { "width": 420 },             // the page that wide (a phone); 0: as the window
//     { "search": "grail" },        // typed into the folders' search box ("": cleared)
//     { "click": "css selector" },  // the first element matching it clicked
//     { "drag": "css selector", "to": "css selector" }, // dragged and dropped there, as the mouse does
//     { "check": "expr", "is": value, "what": "…" } // the expression (page world) is `value` (deep;
//                  // unset: true), else the run fails
// --fresh: the package cache (IndexedDB) emptied first, as a new install.
// --keep: Chromium and the mock left running after.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { onboardScript } from "./onboarded.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const args = process.argv.slice(2);
const sc = JSON.parse(fs.readFileSync(args.find((a) => !a.startsWith("--")), "utf8"));
const fresh = args.includes("--fresh"), keep = args.includes("--keep");
// (its own mock port, apart from a mock the user has open on 8123)
// (PHITEX_RUN=n: a second run beside the first, on its own ports and profile)
const RUN = +(process.env.PHITEX_RUN ?? 0);
const PORT = 9223 + 10 * RUN, PROFILE = `.chrome-profile-${3 + RUN}`, MOCK = 8133 + RUN;
const out = path.join(root, "target/mock-run", sc.name ?? "run");
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** (in an evaluated expression, `q` a selector: `all`, the elements matching it in the page, the panel's shadow root and Changes' own, #chg's) */
const ALL = `const P = document.querySelector("phitex-preview")?.shadowRoot, C = P?.querySelector("#chg")?.shadowRoot; const all = [...document.querySelectorAll(q), ...(P?.querySelectorAll(q) ?? []), ...(C?.querySelectorAll(q) ?? [])];`;

// the mock, on the scenario's project
try { execFileSync("pkill", ["-f", `^node tools/mock/server.mjs ${MOCK}`]); } catch {}
await sleep(500);
const mock = spawn("node", ["tools/mock/server.mjs", String(MOCK)], { cwd: root, env: { ...process.env, MOCK_PROJECT: path.resolve(sc.project ?? "tools/mock/project"), ...(sc.root ? { MOCK_ROOT: sc.root } : {}), ...(sc.dashboard ? { MOCK_DASHBOARD: path.resolve(sc.dashboard) } : {}), ...(sc.history ? { MOCK_HISTORY: path.resolve(sc.history) } : {}), ...(sc.mockEnv ?? {}) }, stdio: ["ignore", "pipe", "inherit"], detached: true });
await new Promise((r) => mock.stdout.once("data", r));
// Chromium with the extension
if (fresh) fs.rmSync(path.join(root, PROFILE, "Default/IndexedDB"), { recursive: true, force: true });
// ("pid": the project at an Overleaf-shaped id (tools/mock/server.mjs's PID), so its "Open PDF in separate tab" view,
// …/detached, is the same project's: the "tab" step opens it)
const PROJ = sc.pid ? `project/${sc.pid}` : "project/mock";
execFileSync("bash", ["tools/dev/chrome.sh", `http://localhost:${MOCK}/${PROJ}`], { cwd: root, env: { PHITEX_CHROME_LANG: sc.browserLang ?? "en-US", ...process.env, PHITEX_CDP_PORT: String(PORT), PHITEX_PROFILE: PROFILE, PHITEX_HEADLESS: "1" } });

// the tab, over the DevTools protocol: page world (the editor) and the content script's
let tab;
for (let i = 0; i < 60 && !tab; i++) {
  await sleep(250);
  try { tab = (await (await fetch(`http://localhost:${PORT}/json`)).json()).find((t) => t.type === "page" && t.url.includes(PROJ)); } catch {}
}
let id = 0;
const pending = new Map(), contexts = [], events = [];
const T0 = Date.now();
let ws;
/** The steps' tab from now on (`t` a DevTools target): its page world and content script's, its errors heard. */
async function attach(t) {
  tab = t;
  contexts.length = 0;
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", heard);
  await call("Runtime.enable");
}
function heard(m) {
  const d = JSON.parse(m.data);
  if (d.method === "Runtime.executionContextCreated") contexts.push(d.params.context);
  if (d.method === "Runtime.executionContextsCleared") contexts.length = 0;
  // (a context gone without a clearing: the tab's first, about:blank, when
  // this attaches before the project's page commits. Kept, it was found
  // first, and every eval in the page answered nothing: the onboarding's
  // reload skipped, a type step typed nowhere, the arm64 dry run's ci red)
  if (d.method === "Runtime.executionContextDestroyed") {
    const i = contexts.findIndex((c) => c.id === d.params.executionContextId);
    if (i >= 0) contexts.splice(i, 1);
  }
  // (where it was thrown, when the script is known: a module's or a page's)
  if (d.method === "Runtime.exceptionThrown") events.push({ t: Date.now() - T0, k: "EXCEPTION", d: `${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}${d.params.exceptionDetails.url ? ` (${d.params.exceptionDetails.url}:${d.params.exceptionDetails.lineNumber + 1})` : ""}` });
  if (d.method === "Runtime.consoleAPICalled" && /error|warn/.test(d.params.type)) events.push({ t: Date.now() - T0, k: `console.${d.params.type}`, d: d.params.args.map((a) => a.value ?? a.description).join(" ") });
  pending.get(d.id)?.(d);
}
const call = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await attach(tab);
/** The tabs the "tab" step switches between: the editor's, and the detached PDF's once opened. */
const tabs = { main: tab };
const evalIn = async (expr, cs = false) => {
  // (the tab's own frame (its id is the target's), not an iframe's (the
  // engine's, Overleaf's PDF); the newest, a reload's)
  const find = () => contexts.findLast((c) => c.auxData?.frameId === tab.id && (cs ? c.auxData?.type === "isolated" && c.origin.startsWith("chrome-extension://") : c.auxData?.isDefault));
  // (a context not there yet, or between a navigation's clearing and the new
  // page's: waited for, up to 5 s. Not waited for, a step's eval answered
  // undefined, and a type step typed nowhere: the release dry run's ci red,
  // its "Typedwords" never typed)
  let ctx = find();
  for (let i = 0; !ctx && i < 50; i++) (await sleep(100), (ctx = find()));
  if (!ctx) return undefined;
  const r = await call("Runtime.evaluate", { expression: expr, contextId: ctx.id, awaitPromise: true, returnByValue: true });
  // (the context gone under us: said, not an answer of nothing)
  if (r.error) console.log(`eval: ${r.error.message} (${cs ? "content script" : "page"})`);
  return r.result?.result?.value;
};
// (a remote session building: its watch's build under way; its pkg.building is not cleared there)
const state = () => evalIn(`(() => { const s = globalThis.__phitexSession; if (!s) return null; return { n: s.trace.length, last: s.trace.at(-1)?.t ?? 0, now: Math.round(performance.now()), loading: s.pkg.loading.length, building: s.o?.remote ? s.watchBuilding : s.pkg.building, inflight: s.inflight, pages: s.pages, done: s.pkg.done ?? [], remote: !!s.o?.remote, built: !!s.trace.findLast((e) => e.k === "← status")?.d?.history } })()`, true);
/** A budget (the scenario's "budget"): `st`, the state at a first page, against it; over it, the run fails. */
function budget(b, st, what) {
  if (!b || !st?.pages) return;
  const done = st.done, odd = b.nopack ? done.filter((p) => new RegExp(b.nopack).test(p)) : [];
  const over = [
    b.ms !== undefined && st.now > b.ms && `its first page ${st.now} ms after the navigation, over ${b.ms}`,
    b.packs !== undefined && done.length > b.packs && `${done.length} packages fetched, over ${b.packs}: ${done.join(" ")}`,
    odd.length && `${odd.length} packages matching ${b.nopack}: ${odd.slice(0, 8).join(" ")}${odd.length > 8 ? " …" : ""}`,
  ].filter(Boolean);
  console.log(`budget, ${what}: ${st.now} ms, ${done.length} packages${over.length ? "" : " (within it)"}`);
  for (const m of over) console.log(`FAIL ${what}: ${m}`);
  if (over.length) process.exitCode = 1;
}
/** Until nothing new for `quiet` ms and no package in flight (or `max`). */
async function idle(quiet = 1500, max = 900_000) {
  const t = Date.now();
  let n = -1, since = Date.now();
  while (Date.now() - t < max) {
    const s = await state();
    if (s && s.n !== n) (n = s.n, since = Date.now());
    if (s && Date.now() - since >= quiet && !s.loading && !s.building && !s.inflight) return true;
    await sleep(200);
  }
  return false;
}
const shot = async (name) => {
  const r = await call("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(r.result.data, "base64"));
};
/**
 * `{"parity": pct}`: each page as the vector view draws it against poppler
 * (pdftoppm) on the same PDF (the session's), screenshot strip by strip (the
 * stage's height), compared in 4×4 blocks of grey. "missing": blocks the
 * reference inks that the vector view leaves blank (a figure dropped);
 * "diff": any block that differs. A page fails over `pct` % missing; diff
 * images (red: missing, blue/orange: other) land beside the shots as
 * parity-<page>-<strip>.png.
 */
async function parity(s) {
  const P = `const r = document.querySelector("phitex-preview").shadowRoot, st = r.getElementById("stage")`;
  // (a frame: a background tab paints, and its observers run, only when one is asked for)
  const frame = () => call("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 1, height: 1, scale: 1 } });
  // (a wide window: the page at fit width big enough to compare)
  await call("Emulation.setDeviceMetricsOverride", { width: 2400, height: 1400, deviceScaleFactor: 1, mobile: false });
  await sleep(1000);
  await idle(1000, 60_000);
  const n = await evalIn(`(() => { ${P}; return r.querySelectorAll(".slot").length; })()`, true);
  const strips = [];
  for (let k = 0; k < n; k++) {
    for (let off = 0, i = 0; ; i++) {
      const box = await evalIn(`(() => { ${P}; const el = r.querySelector('.slot[data-k="${k}"]'); st.scrollTop = el.offsetTop + ${off}; const a = el.getBoundingClientRect(), b = st.getBoundingClientRect(); const y = Math.max(a.top, b.top); return { x: a.left, y, top: y - a.top, w: a.width, h: Math.min(a.bottom, b.bottom) - y, H: a.height, step: b.height }; })()`, true);
      let drawn = false;
      for (let t = 0; t < 100 && !drawn; t++) {
        await frame();
        drawn = await evalIn(`(() => { ${P}; return !!r.querySelector('.slot[data-k="${k}"] svg.page'); })()`, true);
        if (!drawn) await sleep(100);
      }
      if (!drawn) console.log(`parity: page ${k} not drawn`);
      // (and its picture, the one scrolling shows: page2.ts raster; a page of only text has none)
      for (let t = 0; t < 30; t++) {
        await frame();
        if (await evalIn(`(() => { ${P}; const s = r.querySelector('.slot[data-k="${k}"]'); return !!s?.querySelector("img.ras") || !s?.querySelector("svg.page g.c > :not(text)"); })()`, true)) break;
        await sleep(100);
      }
      await sleep(300);
      // (whatever lies over the page (a dialog, the chip, a badge) hidden for the shot: the topmost element at points across it, if not the page's own)
      await evalIn(`(() => { ${P}; const el = r.querySelector('.slot[data-k="${k}"]'); const a = el.getBoundingClientRect(); for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const x = a.left + a.width * i / 12, y = ${box.y} + ${box.h} * j / 12; for (let t = 0; t < 8; t++) { const top = (r.elementFromPoint?.(x, y) ?? document.elementFromPoint(x, y)); if (!top || el.contains(top) || top === st || top.closest?.("#stage") === st && !top.closest(".slot")) break; const o = top.closest?.("dialog, [role=dialog]") ?? top; if (o.dataset) o.dataset.parityHidden = o.style.visibility || "-"; o.style.visibility = "hidden"; } } })()`, true);
      await frame();
      const shotR = await call("Page.captureScreenshot", { format: "png", clip: { x: box.x, y: box.y, width: box.w, height: Math.max(1, box.h), scale: 1 } });
      strips.push({ k, i, box, vector: shotR.result.data });
      await evalIn(`(() => { const r = document.querySelector("phitex-preview").shadowRoot; for (const o of [...r.querySelectorAll("[data-parity-hidden]"), ...document.querySelectorAll("[data-parity-hidden]")]) { o.style.visibility = o.dataset.parityHidden === "-" ? "" : o.dataset.parityHidden; delete o.dataset.parityHidden; } })()`, true);
      off += box.step;
      if (off >= box.H || box.h <= 0) break;
    }
  }
  await call("Emulation.clearDeviceMetricsOverride");
  // (the reference: the session's PDF, by poppler, at the page's width on screen)
  const b64 = await evalIn(`(async () => { const b = await globalThis.__phitexSession.pdf(); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); })()`, true);
  const pdf = path.join(out, "parity.pdf");
  fs.writeFileSync(pdf, Buffer.from(b64 ?? "", "base64"));
  const refs = {};
  for (let k = 0; k < n; k++) {
    const w = Math.round(strips.find((x) => x.k === k)?.box.w ?? 800);
    const base = path.join(out, `parity-ref-${k}`);
    execFileSync("pdftoppm", ["-png", "-singlefile", "-f", String(k + 1), "-l", String(k + 1), "-scale-to-x", String(w), "-scale-to-y", "-1", pdf, base]);
    refs[k] = fs.readFileSync(`${base}.png`).toString("base64");
  }
  const results = [];
  let worst = 0;
  for (const { k, i, box, vector } of strips) {
    const r = await evalIn(`(async () => {
      const load = async (b) => createImageBitmap(await (await fetch("data:image/png;base64," + b)).blob());
      const [a, b] = await Promise.all([load(${JSON.stringify(vector)}), load(${JSON.stringify(refs[k])})]);
      const w = a.width, h = a.height;
      const grey = (im, dy) => { const c = new OffscreenCanvas(w, h), x = c.getContext("2d"); x.fillStyle = "white"; x.fillRect(0, 0, w, h); x.drawImage(im, 0, -dy, w, im.height * w / im.width); const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h); for (let i = 0; i < w * h; i++) g[i] = d[4 * i] * 0.3 + d[4 * i + 1] * 0.59 + d[4 * i + 2] * 0.11; return [g, c]; };
      const [ga] = grey(a, 0), [gb, cb] = grey(b, ${box.top} * b.width / w);
      const B = 4, bw = Math.floor(w / B), bh = Math.floor(h / B);
      const out = new OffscreenCanvas(w, h), ox = out.getContext("2d"); ox.drawImage(cb, 0, 0); ox.fillStyle = "rgba(255,255,255,0.7)"; ox.fillRect(0, 0, w, h);
      let miss = 0, diff = 0;
      for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
        let sa = 0, sb = 0;
        for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) { const i = (by * B + y) * w + bx * B + x; sa += ga[i]; sb += gb[i]; }
        sa /= B * B; sb /= B * B;
        if (Math.abs(sa - sb) > 48) { diff++; if (sa > 235 && sb < 200) { miss++; ox.fillStyle = "red"; } else ox.fillStyle = sa < sb ? "blue" : "orange"; ox.fillRect(bx * B, by * B, B, B); }
      }
      const png = await out.convertToBlob({ type: "image/png" });
      const u8 = new Uint8Array(await png.arrayBuffer()); let s = ""; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768));
      return { missing: 100 * miss / (bw * bh || 1), diff: 100 * diff / (bw * bh || 1), png: btoa(s) };
    })()`);
    if (!r) continue;
    fs.writeFileSync(path.join(out, `parity-${k}-${i}.png`), Buffer.from(r.png, "base64"));
    fs.writeFileSync(path.join(out, `parity-${k}-${i}-vector.png`), Buffer.from(vector, "base64"));
    results.push(`${k}-${i}: missing ${r.missing.toFixed(2)}%, diff ${r.diff.toFixed(2)}%`);
    worst = Math.max(worst, r.missing);
  }
  s.result = { pass: worst <= s.parity, worst: +worst.toFixed(2), strips: results };
  console.log("parity:", JSON.stringify(s.result, null, 1));
  if (worst > s.parity) process.exitCode = 1;
}
const pos = (s) => `(() => { const t = mockEditor.text(); ${s.after !== undefined ? `const i = t.${s.last ? "lastIndexOf" : "indexOf"}(${JSON.stringify(s.after)}); return i < 0 ? -1 : i + ${JSON.stringify(s.after)}.length;` : s.before !== undefined ? `return t.indexOf(${JSON.stringify(s.before)});` : "return t.length;"} })()`;

// the tab's engine iframe (engine.html: the extension's origin, the core's worker), as a DevTools target
async function engineTarget(tries = 1) {
  for (let i = 0; i < tries; i++) {
    const t = (await (await fetch(`http://localhost:${PORT}/json`)).json()).find((x) => x.url.endsWith("/engine.html"));
    if (t) return t;
    await sleep(250);
  }
}
// the workers' console (the core's stderr: a panic's message, before its trap),
// through the engine iframe's target and the workers attached to it
const workerLog = [];
try {
  const off = await engineTarget(40);
  if (off) {
    const ow = new WebSocket(off.webSocketDebuggerUrl);
    await new Promise((r) => ow.addEventListener("open", r));
    let oid = 0;
    const osend = (method, params = {}, sessionId) => ow.send(JSON.stringify({ id: ++oid, method, params, ...(sessionId ? { sessionId } : {}) }));
    ow.addEventListener("message", (m) => {
      const d = JSON.parse(m.data);
      if (d.method === "Target.attachedToTarget") {
        osend("Runtime.enable", {}, d.params.sessionId);
        osend("Runtime.runIfWaitingForDebugger", {}, d.params.sessionId);
      }
      if (d.method === "Runtime.consoleAPICalled") {
        const text = d.params.args.map((a) => a.value ?? a.description).join(" ");
        workerLog.push(`${Date.now() - T0} ms ${d.params.type}: ${text}`);
      }
    });
    osend("Runtime.enable");
    osend("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  }
} catch (e) {
  console.log("worker console: not attached:", String(e));
}

// the onboarded state (tools/dev/onboarded.mjs: no welcome tip, terms or
// tour over the page in a fresh profile), then the project again
{
  const version = JSON.parse(fs.readFileSync(path.join(root, "build/overleaf/manifest.json"), "utf8")).version;
  for (let i = 0; i < 40 && !contexts.some((c) => c.auxData?.frameId === tab.id && c.auxData?.isDefault); i++) await sleep(250);
  await sleep(1000);
  // (PHITEX_WORKERS=1: the one-worker start, to compare; else the two-worker start where it applies)
  // (each run from the same settings: the highlight and the page format as a
  // new user has them, then the scenario's own `storage` over the onboarded state)
  for (let i = 0; i < 20 && !contexts.some((c) => c.auxData?.frameId === tab.id && c.auxData?.type === "isolated"); i++) await sleep(250);
  // (the engine too: a scenario that sets it (plain-xetex's XeLaTeX) left every later run on it; and the
  // main file picked: main-ask.json's kept main.tex for the mock project, and ci-rootdoc.json after it built
  // that instead of Overleaf's main document)
  // (and the interface's language: a scenario that set one (`storage`'s lang) left every later run in it)
  await evalIn(`chrome.storage.local.remove(["follow", "panel", "engine", "engines", "mains", "lang", "olLang"])`, true);
  // (and no start failure a run before asked for (startup-errors.json), the mock's downloads as they are)
  await evalIn(`localStorage.removeItem("phitex:test-failure"); localStorage.removeItem("mock:latepane")`);
  await fetch(`http://localhost:${MOCK}/project/mock/zipmode?mode=ok`, { method: "POST" }).catch(() => undefined);
  const onboard = await evalIn(onboardScript(version, { workers: process.env.PHITEX_WORKERS === "1" ? 1 : 2, ...(sc.storage ?? {}) }));
  // (not onboarded, the run tests the welcome tip, not ⚡ Instant: a failure, said first)
  if (onboard !== "onboarded") {
    console.log(`onboarding: ${onboard ?? "the page did not answer"}`);
    process.exitCode = 1;
  }
  if (onboard === "onboarded") {
    // (PHITEX_SLOWZIP=kbit/s: the mock sends the project's ZIP that slowly;
    // a screenshot every 300 ms until the first page, load-<ms>.png: the
    // loading card as a slow connection shows it)
    const slow = +(process.env.PHITEX_SLOWZIP ?? 0);
    // (a dashboard scenario: the dashboard, onboarded, in place of the project; as
    // a first visit, no folders kept in the page's storage by a run before)
    if (sc.dashboard) {
      await evalIn(`Object.keys(localStorage).filter((k) => /^phitex:(folders|storage)/.test(k)).forEach((k) => localStorage.removeItem(k))`);
      await call("Page.navigate", { url: `http://localhost:${MOCK}/project` });
    }
    else await call("Page.reload");
    if (slow) {
      const t0 = Date.now();
      for (let i = 0; i < 200; i++) {
        await sleep(300);
        const r = await call("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(path.join(out, `load-${String(Date.now() - t0).padStart(6, "0")}.png`), Buffer.from(r.result.data, "base64"));
        if (process.env.PHITEX_LOADDEBUG) console.log("load:", await evalIn(`(() => { const r = document.querySelector("phitex-preview")?.shadowRoot; const b = r?.querySelector(".load .bar"), i = b?.querySelector("i"); if (!i) return null; const cb = getComputedStyle(b), ci = getComputedStyle(i); return JSON.stringify({ html: b.outerHTML, bar: [cb.display, cb.height, cb.padding, cb.width], i: [ci.display, ci.width, ci.height, ci.backgroundColor, ci.transform, ci.opacity] }); })()`, true));
        const shown = await evalIn(`(() => { const r = document.querySelector("phitex-preview")?.shadowRoot; return !!r?.querySelector(".slot svg.page, .slot canvas"); })()`, true);
        if (shown) break;
      }
    }
    await sleep(1500);
  }
}

async function inEngine(expr) {
  const off = await engineTarget();
  if (!off) return undefined;
  const ow = new WebSocket(off.webSocketDebuggerUrl);
  await new Promise((r) => ow.addEventListener("open", r));
  const v = await new Promise((r) => {
    ow.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result?.result?.value ?? d.result?.exceptionDetails?.exception?.description); });
    ow.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: expr, awaitPromise: true, returnByValue: true } }));
  });
  ow.close();
  return v;
}

// a dashboard scenario: its steps on the dashboard, then the run ends (no project, no core)
if (sc.dashboard) {
  // (the folders drawn: their rows in the table, within 20 s)
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) (await sleep(250), (ready = await evalIn(`!!document.querySelector(".olf-rows tr.olf-folder-row")`)));
  if (!ready) (console.log("FAIL the dashboard: no folder rows in 20 s"), (process.exitCode = 1));
  const steps = [];
  for (const s of sc.steps ?? []) {
    const t = Date.now() - T0;
    if (s.shot) await shot(s.shot);
    else if (s.wait !== undefined) await sleep(s.wait);
    else if (s.theme) await evalIn(`document.documentElement.dataset.theme = ${JSON.stringify(s.theme === "dark" ? "default" : "light")}`);
    else if (s.account) {
      // (another account: the mock's dashboard on that file's projects and folders, the page loaded
      // again as a first visit, until its rows are drawn)
      await fetch(`http://localhost:${MOCK}/project/mock/dashboard?path=${encodeURIComponent(path.resolve(s.account))}`, { method: "POST" });
      await evalIn(`Object.keys(localStorage).filter((k) => /^phitex:(folders|storage)/.test(k)).forEach((k) => localStorage.removeItem(k))`);
      await call("Page.reload");
      let drawn = false;
      for (let i = 0; i < 80 && !drawn; i++) (await sleep(250), (drawn = await evalIn(`!!document.querySelector(".olf-rows tr.olf-folder-row")`)));
      if (!drawn) (console.log(`FAIL the dashboard of ${s.account}: no folder rows in 20 s`), (process.exitCode = 1));
    } else if (s.settings) {
      // (the extension's settings changed, as the popup changes them, the dashboard open)
      await evalIn(`chrome.storage.local.set(${JSON.stringify(s.settings)})`, true);
      await sleep(800);
    }
    else if (s.width !== undefined) {
      if (s.width) await call("Emulation.setDeviceMetricsOverride", { width: s.width, height: s.height ?? 900, deviceScaleFactor: 1, mobile: false });
      else await call("Emulation.clearDeviceMetricsOverride");
      await sleep(300);
    } else if (s.search !== undefined) {
      await evalIn(`(() => { const i = [...document.querySelectorAll(".olf-search-input")].find((i) => i.offsetParent); i.focus(); i.value = ${JSON.stringify(s.search)}; i.dispatchEvent(new Event("input", { bubbles: true })); i.blur(); })()`);
      await sleep(600);
    } else if (s.click !== undefined) {
      await evalIn(`document.querySelector(${JSON.stringify(s.click)}).click()`);
      await sleep(600);
    } else if (s.drag !== undefined) {
      // (the events a mouse drag fires, one DataTransfer through them)
      await evalIn(`(() => { const a = document.querySelector(${JSON.stringify(s.drag)}), b = document.querySelector(${JSON.stringify(s.to)}); const dt = new DataTransfer(); const ev = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt })); ev(a, "dragstart"); ev(b, "dragenter"); ev(b, "dragover"); ev(b, "drop"); ev(a, "dragend"); })()`);
      await sleep(1500);
    } else if (s.check !== undefined) {
      s.result = await evalIn(s.check);
      const ok = JSON.stringify(s.result) === JSON.stringify(s.is ?? true);
      console.log(`${ok ? "ok  " : "FAIL"} ${s.what ?? s.check}${ok ? "" : `: ${JSON.stringify(s.result)}, not ${JSON.stringify(s.is ?? true)}`}`);
      if (!ok) process.exitCode = 1;
    } else if (s.eval !== undefined) {
      s.result = await evalIn(s.eval, !!s.cs);
      console.log("eval →", JSON.stringify(s.result));
    }
    steps.push({ t, k: "STEP", d: s });
  }
  await shot("final");
  const lines = [...steps, ...events].sort((a, b) => a.t - b.t).map((e) => `${String(e.t).padStart(7)} ms  ${e.k.padEnd(18)} ${JSON.stringify(e.d)}`);
  fs.writeFileSync(path.join(out, "trace.txt"), lines.join("\n") + "\n");
  console.log(`trace and screenshots: ${out}`);
  if (sc.strict) {
    const bad = events.filter((e) => e.k === "EXCEPTION" || e.k === "console.error").map((e) => `${e.k}: ${e.d}`);
    for (const b of bad) console.log(`FAIL ${String(b).slice(0, 400)}`);
    if (bad.length) process.exitCode = 1;
    console.log(`strict: ${bad.length} errors`);
  }
  ws.close();
  if (!keep) {
    try { execFileSync("pkill", ["-f", "--", `--user-data-dir=${path.join(root, PROFILE)}( |$)`]); } catch {}
    process.kill(-mock.pid);
  }
  process.exit(process.exitCode ?? 0);
}

// the first page
// (a long project's first build may take a minute or more: waited for
// while the session is building, up to 10 minutes; given up after 30 s
// only when it builds nothing; a remote session's cold build shows in none
// of those flags while it fetches: it is waited for until a build is in)
// ("nofirst": not waited for: the steps begin while it builds)
let first;
for (let i = 0; i < (sc.nofirst ? 0 : 2000); i++) {
  const st = (first = await state());
  if (st?.pages || st?.built || (i >= 100 && !st?.remote && !st?.building && !st?.inflight && !st?.loading)) break;
  await sleep(300);
}
// (none: why, from the page, not after the idle's 15 minutes)
if (!sc.nofirst && !(await state())?.pages) {
  console.log("no first page; the session:", JSON.stringify(await state()));
  console.log("editor:", await evalIn(`(() => { const c = document.querySelector(".cm-editor .cm-content"); return c ? "cm-content" + (c.cmView || c.cmTile ? ", with its view" : ", no view") : typeof mockEditor; })()`));
  for (const e of events) console.log(`  ${e.t} ms  ${e.k}  ${String(e.d).slice(0, 400)}`);
  for (const l of workerLog.slice(-20)) console.log("  worker:", l.slice(0, 400));
  // (the session's own last events: what it opened, what the core said)
  const trace = await evalIn(`JSON.stringify((globalThis.__phitexSession?.trace ?? []).slice(-25))`, true).catch(() => "[]");
  for (const t of JSON.parse(trace ?? "[]")) console.log("  session:", JSON.stringify(t).slice(0, 400));
  try { process.kill(-mock.pid); } catch {}
  process.exit(1);
}
budget(sc.budget, first, "the first page");
// ("noidle": the steps start at the first page, while the core readies its rebuilds)
/**
 * The tab's main thread over `wall` ms: CPU time by kind (Performance
 * metrics), its long tasks (over 50 ms: start and length, ms from the
 * measure's start) and the hottest functions (a sampled CPU profile), page
 * and content script alike.
 */
async function cpu(wall) {
  const metrics = async () => Object.fromEntries((await call("Performance.getMetrics")).result.metrics.map((m) => [m.name, m.value]));
  await call("Performance.enable");
  await call("Profiler.enable");
  await call("Profiler.setSamplingInterval", { interval: 1000 });
  await evalIn(`(() => { globalThis.__phxLong = []; const t0 = performance.now(); new PerformanceObserver((l) => { for (const e of l.getEntries()) __phxLong.push([Math.round(e.startTime - t0), Math.round(e.duration)]); }).observe({ type: "longtask" }); })()`);
  const m0 = await metrics();
  await call("Profiler.start");
  await sleep(wall);
  const prof = (await call("Profiler.stop")).result.profile;
  const m1 = await metrics();
  const d = (k) => ((m1[k] ?? 0) - (m0[k] ?? 0)) * 1000;
  const r = { busy: `${((d("TaskDuration") / wall) * 100).toFixed(1)}% of ${wall} ms`, script: Math.round(d("ScriptDuration")), layout: Math.round(d("LayoutDuration")), style: Math.round(d("RecalcStyleDuration")), layouts: (m1.LayoutCount ?? 0) - (m0.LayoutCount ?? 0), styles: (m1.RecalcStyleCount ?? 0) - (m0.RecalcStyleCount ?? 0), long: await evalIn("globalThis.__phxLong") };
  const per = (prof.endTime - prof.startTime) / 1000 / Math.max(1, prof.samples.length);
  const self = new Map(), parent = new Map();
  for (const n of prof.nodes) for (const c of n.children ?? []) parent.set(c, n);
  const name = (f) => `${f.functionName || "(anon)"} ${f.url.replace(/^.*\//, "")}:${f.lineNumber + 1}`;
  for (const n of prof.nodes) {
    const f = n.callFrame;
    if (!n.hitCount || f.functionName === "(idle)" || f.functionName === "(program)") continue;
    // (a native's time by its caller: which script forced a layout)
    const up = !f.url && parent.get(n.id)?.callFrame;
    const k = name(f) + (up?.url ? ` ← ${name(up)}` : "");
    self.set(k, (self.get(k) ?? 0) + n.hitCount * per);
  }
  r.top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${Math.round(v)} ms ${k}`);
  return r;
}

if (!sc.noidle) await idle();
const steps = [];
/** The tab reloaded, until its first page or `ms`: its pages (0: none in time), its state, how long. */
async function reloaded(ms = 120_000) {
  await call("Page.reload");
  const t1 = Date.now();
  let pages = 0, st;
  while (!pages && Date.now() - t1 < ms) (await sleep(300), (pages = (st = await state())?.pages ?? 0));
  return { pages, st, ms: Date.now() - t1 };
}
// (PHITEX_PARITY=pct: every scenario checked against poppler at its end)
if (process.env.PHITEX_PARITY && !(sc.steps ?? []).some((s) => s.parity !== undefined)) (sc.steps ??= []).push({ idle: 1500 }, { parity: +process.env.PHITEX_PARITY });
for (const s of sc.steps ?? []) {
  const t = Date.now() - T0;
  if (s.type !== undefined) {
    const at = await evalIn(pos(s));
    // (no answer at all, the page's context gone, is a failure too: typed nowhere before)
    if (typeof at !== "number" || at < 0) {
      // (the run goes on, so the trace is still written)
      console.log(`step: ${at === undefined ? "the editor did not answer" : "anchor not found"}: ${JSON.stringify(s)}`);
      steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s });
      continue;
    }
    // (with `"cpu": ms`: the main thread measured from the first key over ms, as the cpu step)
    const measuring = s.cpu !== undefined && cpu(s.cpu);
    if (s.keys) {
      // (key by key, as typing: each its own transaction)
      await evalIn(`(async () => { let at = ${at}; for (const c of ${JSON.stringify(s.type)}) { mockEditor.type(at, c); at += c.length; await new Promise((r) => setTimeout(r, ${s.keys})); } })()`);
    } else await evalIn(`mockEditor.type(${at}, ${JSON.stringify(s.type)})`);
    if (measuring) console.log("cpu while typing:", JSON.stringify((s.result = await measuring), null, 1));
  } else if (s.replace !== undefined) {
    await evalIn(`(() => { const t = mockEditor.text(), i = t.indexOf(${JSON.stringify(s.replace)}); if (i >= 0) mockEditor.replace(i, i + ${JSON.stringify(s.replace)}.length, ${JSON.stringify(s.with ?? "")}); })()`);
  } else if (s.replacefile !== undefined || s.addfile !== undefined) {
    const digest = `(async () => { const b = await globalThis.__phitexSession.pdf(); return b ? [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].join() : ""; })()`;
    const was = await evalIn(digest, true);
    const [what, file] = s.addfile !== undefined ? ["add", s.addfile] : ["replace", s.replacefile];
    await fetch(`http://localhost:${MOCK}/project/mock/${what}?path=${encodeURIComponent(file)}`, { method: "POST", body: Buffer.from(s.b64, "base64") });
    let now = was;
    for (const t0 = Date.now(); now === was && Date.now() - t0 < (s.ms ?? 60000); ) (now = await evalIn(digest, true)) === was && (await sleep(200));
    console.log(`${what}file ${file}: the PDF ${now === was ? "UNCHANGED" : "changed"}`);
    if (now === was) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
  } else if (s.compare !== undefined) {
    // (`{"compare": 1, "has": ["regex"]}`: Changes' Diff from version 1 to the editor's text, as
    // clicked: ± Changes kept on, From, the version's row, then the top row (the editor's text);
    // until the footer counts its changes; diff.tex (the content script's dev "state") has each
    // regex; tools/dev/fx-run.mjs the same in Firefox)
    const C = `document.querySelector('phitex-preview')?.shadowRoot?.querySelector('#chg')?.shadowRoot`;
    const t0 = Date.now(), row = `.phx-commits .row[data-id="v${s.compare}"]`;
    if (!(await evalIn(`!!${C}?.querySelector('.chg-pop:not([hidden])')`))) await evalIn(`document.getElementById('phitex-changes').click()`);
    await evalIn(`(() => { const b = ${C}?.querySelector('[data-m=diff]'); if (b?.getAttribute('aria-pressed') !== 'true') b?.click(); return 1; })()`);
    await sleep(300);
    await evalIn(`${C}?.querySelector('#chg-from')?.click()`);
    while (!(await evalIn(`!!${C}?.querySelector('${row}')`)) && Date.now() - t0 < 30000) {
      await evalIn(`${C}?.querySelector('.phx-commits .more')?.click()`);
      await sleep(300);
    }
    await evalIn(`${C}?.querySelector('${row}')?.click()`);
    await sleep(200);
    await evalIn(`${C}?.querySelector('.phx-commits .row:not([data-i]):not(.skel)')?.click()`);
    let bar = "";
    for (; Date.now() - t0 < (s.ms ?? 60000); await sleep(300)) {
      bar = (await evalIn(`(() => { const R = ${C}; const p = R?.querySelector('.prog'); const f = R?.querySelector('.foot [aria-live]'); return p && !p.hidden ? 'busy: ' + p.innerText : f ? f.textContent : ''; })()`)) ?? "";
      if (/^busy: Couldn't/.test(bar) || (bar && !bar.startsWith("busy") && bar !== "…")) break;
    }
    const st = JSON.parse((await evalIn(`new Promise((ok) => { const on = (e) => { if (e.data?.src === "phitex-dev" && e.data.type === "stated") (removeEventListener("message", on), ok(e.data.state)); }; addEventListener("message", on); postMessage({ src: "phitex-dev", type: "state" }, location.origin); setTimeout(() => ok("null"), 5000); })`)) ?? "null");
    const tex = st?.diffTex ?? "";
    const missing = (s.has ?? []).filter((r) => !new RegExp(r).test(tex));
    const ok = bar && !bar.startsWith("busy") && !/^0 changes/.test(bar) && !missing.length;
    console.log(`compare ${s.compare}: ${bar || "no count"}; diff.tex ${tex.length} chars${missing.length ? `, lacks ${JSON.stringify(missing)}` : ""}`);
    if (!ok) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
    await evalIn(`${C}?.querySelector('#chg-x')?.click()`);
  } else if (s.viewport !== undefined) {
    // (`{"viewport": 1000}`: the window that wide (Overleaf's PDF pane narrows with it); 0: as it was)
    if (s.viewport) await call("Emulation.setDeviceMetricsOverride", { width: s.viewport, height: s.height ?? 1000, deviceScaleFactor: 1, mobile: false });
    else await call("Emulation.clearDeviceMetricsOverride");
    await sleep(800);
    console.log(`viewport ${s.viewport || "as the window"}`);
  } else if (s.sweep !== undefined) {
    // (`{"sweep": 2000}`: the mouse swept across the pages for that long, as a person moves it (a move every
    // 16 ms, zig-zag over the pages' box, the wheel scrolling them down), the main thread watched: no long task
    // (over 50 ms), frames on time (their 95th percentile within "frame", 34 ms unset); else the run fails)
    const box = await evalIn(`(() => { const st = document.querySelector("phitex-preview")?.shadowRoot?.querySelector("#stage"); const r = st?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height] : null; })()`, true);
    if (!box) (console.log("FAIL sweep: no pages"), steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
    else {
      await evalIn(`(() => { const w = (globalThis.__sweep = { long: [], frames: [] }); try { new PerformanceObserver((l) => l.getEntries().forEach((e) => w.long.push(Math.round(e.duration)))).observe({ type: "longtask" }); } catch {} let last = performance.now(); const f = (t) => { w.frames.push(t - last); last = t; if (!w.stop) requestAnimationFrame(f); }; requestAnimationFrame(f); return 1; })()`, false);
      const [x0, y0, w, h] = box;
      const t1 = Date.now();
      let i = 0;
      while (Date.now() - t1 < s.sweep) {
        const fx = (i % 60) / 60, row = Math.floor(i / 60);
        const x = x0 + w * (0.2 + 0.6 * (row % 2 ? 1 - fx : fx)), y = y0 + h * (0.15 + 0.7 * ((i % 37) / 37));
        await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
        if (i % 20 === 19) await call("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: 260 });
        i++;
        await sleep(16);
      }
      const r = await evalIn(`(() => { const w = globalThis.__sweep; w.stop = true; const fr = w.frames.slice(1).sort((a, b) => a - b); return { long: w.long, p95: Math.round(fr[Math.floor(fr.length * 0.95)] ?? 0), worst: Math.round(fr.at(-1) ?? 0), frames: fr.length }; })()`, false);
      const ok = r && !r.long.length && r.p95 <= (s.frame ?? 34);
      console.log(`${ok ? "ok  " : "FAIL"} ${s.what ?? "sweep"}: ${i} moves, ${r?.frames} frames, p95 ${r?.p95} ms, worst ${r?.worst} ms, long tasks ${JSON.stringify(r?.long)}`);
      if (!ok) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
    }
  } else if (s.histfail !== undefined) {
    // (`{"histfail": 2}`: the mock's next 2 reads of the history (/changes, /updates) fail, 503)
    await fetch(`http://localhost:${MOCK}/project/mock/history-fail?n=${s.histfail}`, { method: "POST" });
    console.log(`histfail ${s.histfail}: set`);
  } else if (s.rootdoc !== undefined) {
    // (`{"rootdoc": "main.tex"}`: the project's main document changed in Overleaf's Menu, its socket telling the editor)
    await fetch(`http://localhost:${MOCK}/project/mock/root-doc?path=${encodeURIComponent(s.rootdoc)}`, { method: "POST" });
    console.log(`rootdoc ${s.rootdoc}: told`);
  } else if (s.files === "clear") {
    // (`{"files": "clear"}`: no project file kept in this browser (apps/overleaf/src/filestore.ts: DATABASES' `files`,
    // format 1), as a new install's; the next open fetches every one)
    const r = await inEngine(`new Promise((ok) => { const o = indexedDB.open("phitex-files", 1); o.onupgradeneeded = () => { for (const n of ["blobs", "meta"]) o.result.createObjectStore(n); }; o.onsuccess = () => { const db = o.result; const t = db.transaction(["blobs", "meta"], "readwrite"); t.objectStore("blobs").clear(); t.objectStore("meta").clear(); t.oncomplete = () => (db.close(), ok("ok")); t.onerror = t.onabort = () => (db.close(), ok(String(t.error))); }; o.onerror = () => ok(String(o.error)); })`);
    console.log(`${r === "ok" ? "ok  " : "FAIL"} files clear${r === "ok" ? "" : `: ${r ?? "the engine did not answer"}`}`);
    if (r !== "ok") (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
  } else if (s.graph === "clear") {
    // (`{"graph": "clear"}`: no graph kept for the tab's next open, whatever earlier runs on this profile
    // kept (the CI's scenarios before, on the same mock project, kept theirs; their graph loaded, unchanged,
    // is never saved again). As the popup's switch (graphs.ts setGraphsOn): graphs turned off, which drops
    // them, and the tab reloaded: its core opens with none and keeps none, and the tab before, whose save
    // may have been under way, is gone (IndexedDB runs writes to a store in the order they began). Then
    // dropped again and turned on there, and the tab reloaded: its open is the first with none kept.)
    // (the extension's database as platform.ts opens it: DATABASES' `graph`, format 1)
    const graphStore = (on) => inEngine(`new Promise((ok) => { const o = indexedDB.open("phitex-graph", 1); o.onupgradeneeded = () => { for (const n of ["files", "meta", "kv"]) o.result.createObjectStore(n); }; o.onsuccess = () => { const db = o.result; const t = db.transaction(["files", "meta", "kv"], "readwrite"); t.objectStore("files").clear(); t.objectStore("meta").clear(); ${on ? `t.objectStore("kv").delete("off")` : `t.objectStore("kv").put(true, "off")`}; t.oncomplete = () => (db.close(), ok("ok")); t.onerror = t.onabort = () => (db.close(), ok(String(t.error))); }; o.onerror = () => ok(String(o.error)); })`);
    let why = "";
    for (const on of [false, true]) {
      const r = await graphStore(on);
      if (r !== "ok") { why = `graphs ${on ? "on" : "off"}: ${r ?? "the engine did not answer"}`; break; }
      const { pages, ms } = await reloaded(s.ms);
      if (!pages) { why = `the reload with graphs ${on ? "on" : "off"}: no first page in ${ms} ms`; break; }
    }
    console.log(`graph clear: ${why || "none kept, the tab reloaded"}`);
    if (why) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
  } else if (s.graph !== undefined) {
    // (the persisted graph, from the session's trace since the tab's last load (common/src/viewer/session.ts's
    // "core: graph", "core: build"): `{"graph": "saved"}` until a graph is saved and kept in the extension's
    // IndexedDB; `{"graph": "loaded", "ran": 0}` the first build loaded the graph kept and ran that many
    // nodes (`"ran": ">0"`: some); `{"graph": "none"}` none loaded. Else the run fails, and says every
    // graph and build event the tab's core told, and how many graphs are kept)
    const trace = () => evalIn(`(() => { const s = globalThis.__phitexSession; return s ? s.trace.filter((e) => e.k === "core: graph" || e.k === "core: build").map((e) => ({ k: e.k, d: e.d })) : null; })()`, true);
    const kept = () => inEngine(`new Promise((ok) => { const o = indexedDB.open("phitex-graph"); o.onsuccess = () => { const db = o.result; if (!db.objectStoreNames.contains("meta")) return ok(0); const r = db.transaction("meta").objectStore("meta").getAll(); r.onsuccess = () => ok(r.result.length); r.onerror = () => ok(-1); }; o.onerror = () => ok(-1); })`);
    let ok = false, why = "";
    for (const t0 = Date.now(); !ok && Date.now() - t0 < (s.ms ?? 60000); ) {
      const tr = (await trace()) ?? [];
      const graphs = tr.filter((e) => e.k === "core: graph").map((e) => e.d);
      const build = tr.find((e) => e.k === "core: build")?.d;
      const notes = graphs.flatMap((g) => g.notes ?? []);
      if (s.graph === "saved") ok = graphs.some((g) => g.saved > 0) && (await kept()) > 0;
      else if (s.graph === "loaded") ok = !!build && graphs.some((g) => g.loaded) && (s.ran === undefined || (s.ran === ">0" ? build.ran > 0 : build.ran === s.ran));
      else if (s.graph === "none") ok = !!build && !graphs.some((g) => g.loaded);
      why = `${notes.join(" | ") || "no graph notes"}; first build: ${build ? `${build.why}, ${build.ran} nodes run` : "none yet"}`;
      if (!ok) await sleep(300);
    }
    console.log(`graph ${s.graph}${s.ran !== undefined ? ` (ran ${s.ran})` : ""}: ${ok ? "yes" : `NO after ${Date.now() - T0 - t} ms`}: ${why}`);
    if (!ok) {
      const tr = (await trace()) ?? [];
      console.log(`  the core's graph and build events since the tab's load (${tr.length}), and ${await kept()} graphs kept:`);
      for (const e of tr) console.log(`    ${e.k}: ${JSON.stringify(e.d)}`);
      steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s });
      process.exitCode = 1;
    }
  } else if (s.serveredit !== undefined) {
    // (`{"serveredit": "main.tex", "from": "a", "to": "b"}`: the document changed on the server, the tab
    // not told (a collaborator's edit while this tab was closed): its next load reads it)
    const docs = await (await fetch(`http://localhost:${MOCK}/project/mock/docs`)).json();
    const d = docs.find((x) => x.path === s.serveredit);
    const text = d?.text?.replace(s.from, s.to);
    if (!d || text === d.text) (console.log(`serveredit ${s.serveredit}: NOT FOUND`), steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
    else await fetch(`http://localhost:${MOCK}/project/mock/doc/${d.id}`, { method: "POST", body: text });
    console.log(`serveredit ${s.serveredit}: ${JSON.stringify(s.from)} → ${JSON.stringify(s.to)}`);
  } else if (s.onpage !== undefined) {
    const has = `(() => { const r = document.querySelector("phitex-preview")?.shadowRoot; return !!r && [...r.querySelectorAll(".slot text")].some((t) => t.textContent.includes(${JSON.stringify(s.onpage)})); })()`;
    let seen = false;
    for (const t0 = Date.now(); !seen && Date.now() - t0 < (s.ms ?? 60000); ) (seen = !!(await evalIn(has, true))) || (await sleep(200));
    console.log(`onpage ${JSON.stringify(s.onpage)}: ${seen ? "on the page" : "NOT on the page"}`);
    if (!seen) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
  } else if (s.idle !== undefined) await idle(s.idle);
  // ({"cpu": ms}: the tab's main thread over ms with nothing typed: CPU
  // time by kind (Performance metrics) and the hottest functions (a
  // sampled CPU profile), page and content script alike)
  else if (s.cpu !== undefined) console.log("cpu:", JSON.stringify((s.result = await cpu(s.cpu)), null, 1));
  else if (s.scrollbench !== undefined) {
    // (`{"scrollbench": ms, "px": n}`: the ⚡ view scrolled n px a frame, down then back up, for ms;
    // the frames' times as the page saw them, and where the main thread went)
    await call("Page.bringToFront");
    await call("Emulation.setFocusEmulationEnabled", { enabled: true });
    // (`"css"`: a style added to the view's shadow root first, to try a change)
    if (s.css !== undefined) await evalIn(`(() => { const r = document.querySelector("phitex-preview").shadowRoot; let st = r.getElementById("phx-bench"); if (!st) { st = document.createElement("style"); st.id = "phx-bench"; r.append(st); } st.textContent = ${JSON.stringify(s.css)}; })()`, true);
    const metrics = async () => Object.fromEntries((await call("Performance.getMetrics")).result.metrics.map((m) => [m.name, m.value]));
    await call("Performance.enable");
    await call("Profiler.enable");
    await call("Profiler.setSamplingInterval", { interval: 200 });
    const m0 = await metrics();
    await call("Profiler.start");
    const frames = await evalIn(`new Promise((done) => { const st = document.querySelector("phitex-preview").shadowRoot.getElementById("stage"); st.scrollTop = 0; const t0 = performance.now(), ts = []; let dir = 1; const f = (t) => { ts.push(t); st.scrollTop += dir * ${s.px ?? 60}; if (st.scrollTop + st.clientHeight >= st.scrollHeight - 1) dir = -1; if (st.scrollTop <= 0) dir = 1; if (t - t0 < ${s.scrollbench}) requestAnimationFrame(f); else done(ts); }; requestAnimationFrame(f); })`, true);
    const prof = (await call("Profiler.stop")).result.profile;
    const m1 = await metrics();
    const d = (k) => ((m1[k] ?? 0) - (m0[k] ?? 0)) * 1000;
    const dt = (frames ?? []).slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b);
    const q = (p) => dt[Math.min(dt.length - 1, Math.floor(p * dt.length))]?.toFixed(1);
    s.result = { frames: dt.length, fps: +((1000 * dt.length) / s.scrollbench).toFixed(1), median: q(0.5), p95: q(0.95), max: dt.at(-1)?.toFixed(1), over33: dt.filter((x) => x > 33.4).length, busy: `${((d("TaskDuration") / s.scrollbench) * 100).toFixed(1)}%`, script: Math.round(d("ScriptDuration")), layout: Math.round(d("LayoutDuration")), style: Math.round(d("RecalcStyleDuration")), layouts: (m1.LayoutCount ?? 0) - (m0.LayoutCount ?? 0), styles: (m1.RecalcStyleCount ?? 0) - (m0.RecalcStyleCount ?? 0) };
    const per = (prof.endTime - prof.startTime) / 1000 / Math.max(1, prof.samples.length);
    const self = new Map();
    for (const n of prof.nodes) {
      const f = n.callFrame;
      if (!n.hitCount || f.functionName === "(idle)") continue;
      const k = `${f.functionName || "(anon)"} ${f.url.replace(/^.*\//, "")}:${f.lineNumber + 1}`;
      self.set(k, (self.get(k) ?? 0) + n.hitCount * per);
    }
    s.result.top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${Math.round(v)} ms ${k}`);
    console.log("scrollbench:", JSON.stringify(s.result, null, 1));
  }
  else if (s.dumpview !== undefined) {
    // (`{"dumpview": "name"}`: the ⚡ view as a standalone page, <out>/<name>.html (its styles,
    // the glyph and image store, the stage with every page drawn), to time its scrolling apart)
    const html = await evalIn(`(() => { const r = document.querySelector("phitex-preview").shadowRoot; const css = [...r.querySelectorAll("style")].map((s) => s.textContent).join("\\n") + [...(r.adoptedStyleSheets ?? [])].map((sh) => [...sh.cssRules].map((c) => c.cssText).join("\\n")).join("\\n"); const store = r.getElementById("phx-glyphs")?.closest("svg")?.outerHTML ?? ""; const st = r.getElementById("stage"); return "<!doctype html><meta charset=utf-8><style>html,body{margin:0;height:100%} " + css + " #stage{height:100vh;overflow:auto}</style>" + store + st.outerHTML; })()`, true);
    fs.writeFileSync(path.join(out, `${s.dumpview}.html`), html ?? "");
    console.log(`dumpview → ${path.join(out, s.dumpview + ".html")}: ${(html ?? "").length} chars`);
  }
  else if (s.wait !== undefined) await sleep(s.wait);
  else if (s.reload !== undefined) {
    for (let k = 0; k < s.reload; k++) {
      // (`"settle": ms`: a moment with the page before each reload, as a person reloads. The
      // extension keeps a pack the build fetched without waiting for the write (the core's
      // fetch is synchronous): one fetched just before the first page, the tab reloaded at
      // once, is lost and fetched again. Known, for 1.0.1: kept from a context that outlives the tab)
      if (s.settle) await sleep(s.settle);
      const { pages, st, ms } = await reloaded(s.ms);
      console.log(`reload ${k + 1}: ${pages ? `a first page in ${ms} ms` : "NO first page"}`);
      if (!pages) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: { ...s, at: k + 1 } }), (process.exitCode = 1));
      if (pages) budget(s.budget, st, `reload ${k + 1}`);
    }
  } else if (s.ua !== undefined) {
    // (`{"ua": {"userAgent": "…", "metadata": {platform, platformVersion, architecture, bitness, model, mobile,
    // brands, fullVersionList}}}`: the tab's browser as another machine's (Emulation.setUserAgentOverride: its
    // frozen string and its client hints), for this tab until the steps leave it)
    await call("Emulation.setUserAgentOverride", { userAgent: s.ua.userAgent, userAgentMetadata: s.ua.metadata });
    console.log(`ua → ${s.ua.metadata?.platform ?? "?"} ${s.ua.metadata?.platformVersion ?? ""} ${s.ua.metadata?.architecture ?? ""}`);
  } else if (s.throttle !== undefined) {
    // (the tab's CPU slowed `throttle` times (1: as it is), as a loaded runner's: builds over a second)
    await call("Emulation.setCPUThrottlingRate", { rate: s.throttle });
    console.log(`throttle → ${s.throttle}×`);
  } else if (s.tab !== undefined) {
    // ("detached": Overleaf's "Open PDF in separate tab" view of the project ("pid"), opened once and brought to the
    // front; "main": the editor's tab again. The steps after it run in that tab)
    if (s.tab === "detached" && !tabs.detached) {
      tabs.detached = await (await fetch(`http://localhost:${PORT}/json/new?${encodeURIComponent(`http://localhost:${MOCK}/${PROJ}/detached`)}`, { method: "PUT" })).json();
    }
    const to = tabs[s.tab];
    ws.removeEventListener("message", heard);
    ws.close();
    await fetch(`http://localhost:${PORT}/json/activate/${to.id}`).catch(() => undefined);
    await attach(to);
    console.log(`tab → ${s.tab}`);
  } else if (s.secondtab) {
    // (a second tab on the project: its own core, beside the first one's)
    const tw = await (await fetch(`http://localhost:${PORT}/json/new?${encodeURIComponent(`http://localhost:${MOCK}/project/mock`)}`, { method: "PUT" })).json();
    const w2 = new WebSocket(tw.webSocketDebuggerUrl);
    await new Promise((r) => w2.addEventListener("open", r));
    const ctx2 = [], wait2 = new Map();
    let id2 = 0;
    w2.addEventListener("message", (m) => {
      const d = JSON.parse(m.data);
      if (d.method === "Runtime.executionContextCreated") ctx2.push(d.params.context);
      wait2.get(d.id)?.(d);
    });
    const call2 = (method, params = {}) => new Promise((r) => { const i = ++id2; wait2.set(i, r); w2.send(JSON.stringify({ id: i, method, params })); });
    await call2("Runtime.enable");
    const t1 = Date.now();
    let seen = null;
    while (!seen && Date.now() - t1 < (s.ms ?? 120_000)) {
      await sleep(500);
      // (a background tab paints only when a frame is asked for)
      await call2("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 1, height: 1, scale: 1 } });
      const c = ctx2.find((x) => x.auxData?.type === "isolated" && x.origin.startsWith("chrome-extension://"));
      if (!c) continue;
      const r = await call2("Runtime.evaluate", { contextId: c.id, returnByValue: true, expression: `(() => { const s = globalThis.__phitexSession; if (s?.pages) return "a first page"; const r = document.querySelector("phitex-preview")?.shadowRoot; const h = [...(r?.querySelectorAll("h3") ?? [])].find((e) => /Couldn't open/.test(e.textContent)); return h ? "says: " + h.textContent + ": " + (h.parentElement.querySelector(".count")?.textContent ?? "") : null; })()` });
      seen = r.result?.result?.value ?? null;
    }
    console.log(`second tab: ${seen ?? "neither a page nor a reason"} (${Date.now() - t1} ms)`);
    if (!seen || (s.secondtab === "page" && seen !== "a first page")) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
    s.result = seen;
    w2.close();
  }
  else if (s.parity !== undefined) await parity(s);
  else if (s.shot) await shot(s.shot);
  else if (s.clean) await evalIn(`(() => { document.getElementById("phitex-more")?.click(); document.querySelector("#phitex-more-menu [data-act=clean]")?.click(); })()`);
  else if (s.scroll !== undefined) {
    // (the ⚡ view scrolled to page `scroll`, as a reader would)
    await evalIn(`(() => { const r = document.querySelector("phitex-preview").shadowRoot; const el = r.querySelector('.slot[data-k="${s.scroll}"]'); if (el) r.getElementById("stage").scrollTop = el.offsetTop - 12; })()`, true);
    await call("Page.captureScreenshot", { format: "png" }); // (a frame: the observer sees the scroll)
  } else if (s.recompile) await evalIn(`document.getElementById("recompile").click()`);
  else if (s.start !== undefined) {
    // (the tab's start again, as a failure asks: the engine's (the page's
    // phitex:test-failure, content-main.ts testFailure) or the project
    // download's (the mock's zip mode); reloaded, not waited for a page,
    // then until `until` (the content script's world) is true, else the run fails)
    await evalIn(`${s.start.failure ? `localStorage.setItem("phitex:test-failure", ${JSON.stringify(s.start.failure)})` : `localStorage.removeItem("phitex:test-failure")`}`, false);
    // (pane "late": Overleaf's PDF pane laid out only when a step calls mockShowPane(), tools/mock/overleaf.html)
    await evalIn(`${s.start.pane === "late" ? `localStorage.setItem("mock:latepane", "1")` : `localStorage.removeItem("mock:latepane")`}`, false);
    await fetch(`http://localhost:${MOCK}/project/mock/zipmode?mode=${s.start.zip ?? "ok"}`, { method: "POST" });
    await call("Page.reload");
    let ok = false;
    for (const t0 = Date.now(); !ok && Date.now() - t0 < (s.ms ?? 30000); ) (await sleep(250), (ok = !!(await evalIn(s.until ?? "true", true))));
    console.log(`${ok ? "ok  " : "FAIL"} start ${JSON.stringify(s.start)}${ok ? "" : `: not ${s.until} within ${s.ms ?? 30000} ms`}`);
    if (!ok) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
  } else if (s.settings) {
    // (the extension's settings changed, as its popup or Settings changes them: a "start" after reads them all)
    await evalIn(`chrome.storage.local.set(${JSON.stringify(s.settings)})`, true);
  } else if (s.moving !== undefined) {
    // (the element `moving` (the panel's shadow root's) drawn twice, `gap` ms apart (600 unset), as the
    // screen shows it: its pixels changed, an animation playing, is `is` (unset: true), else the run
    // fails. Waited for up to `ms` (5000 unset) to be on screen; not on screen then, it is not moving)
    const rect = `(() => { const el = document.querySelector("phitex-preview")?.shadowRoot?.querySelector(${JSON.stringify(s.moving)}); if (!el?.checkVisibility()) return null; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 ? { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 } : null; })()`;
    let clip = null;
    for (const t0 = Date.now(); !(clip = await evalIn(rect, true)) && Date.now() - t0 < (s.ms ?? 5000); ) await sleep(100);
    const grab = async () => (await call("Page.captureScreenshot", { format: "png", clip })).result.data;
    let moving = false;
    if (clip) {
      const a = await grab();
      await sleep(s.gap ?? 600);
      moving = a !== (await grab());
    }
    const ok = moving === (s.is ?? true);
    console.log(`${ok ? "ok  " : "FAIL"} ${s.what ?? `${s.moving} moving`}${ok ? "" : `: ${clip ? (moving ? "moving" : "still") : "not on screen"}`}`);
    if (!ok) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
  } else if (s.zipmode !== undefined) {
    // (how the mock's project downloads answer from here, the tab not reloaded: "ok" sends a held one whole)
    await fetch(`http://localhost:${MOCK}/project/mock/zipmode?mode=${s.zipmode}`, { method: "POST" });
    let ok = true;
    for (const t0 = Date.now(); s.until && !(ok = !!(await evalIn(s.until, true))) && Date.now() - t0 < (s.ms ?? 30000); ) await sleep(250);
    console.log(`${ok ? "ok  " : "FAIL"} zipmode ${s.zipmode}${ok ? "" : `: not ${s.until} within ${s.ms ?? 30000} ms`}`);
    if (!ok) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
  } else if (s.debuginfo !== undefined) {
    // (Copy debug info as a user reaches it: the toolbar's status text or diagnostics button
    // clicked, the popover's Copy debug info clicked, the clipboard read; each of `has` (regular
    // expressions) found in it, and none of `hasnt`, else the run fails)
    await call("Browser.grantPermissions", { origin: `http://localhost:${MOCK}`, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    await call("Emulation.setFocusEmulationEnabled", { enabled: true });
    await evalIn(`navigator.clipboard.writeText("")`);
    // ("problems": the diagnostics button opens the problems' list (a status naming errors opens it too),
    // its "Build timings…" the popover with Copy debug info, as there with ⋯ hidden)
    const opener = s.debuginfo === "status" ? "phitex-status" : "phitex-logs";
    // (the problems' list open already, as a build with errors may leave it: not clicked shut)
    const listOpen = s.debuginfo === "problems" && (await evalIn(`!document.querySelector("phitex-preview").shadowRoot.querySelector("#logs").hidden`, true));
    if (!listOpen) await evalIn(`document.getElementById(${JSON.stringify(opener)}).click()`);
    await sleep(400);
    let said = "";
    if (s.debuginfo === "problems") {
      said = await evalIn(`(() => { const P = document.querySelector("phitex-preview").shadowRoot; const t = P.querySelector("#logs:not([hidden]) .timingsln"); if (!t) return "no problems' list with Build timings (list " + (P.querySelector("#logs").hidden ? "hidden" : "shown") + ", Build timings " + P.querySelectorAll(".timingsln").length + ")"; t.click(); return ""; })()`, true);
      await sleep(400);
    }
    said ||= await evalIn(`(() => { const b = document.querySelector("phitex-preview").shadowRoot.querySelector("#m-time:not([hidden]) .copydbg"); if (!b) return "no Copy debug info"; b.click(); return "clicked"; })()`, true);
    await sleep(800);
    const text = (await evalIn(`navigator.clipboard.readText()`)) ?? "";
    if (s.debuginfo === "problems") await evalIn(`(() => { const P = document.querySelector("phitex-preview").shadowRoot; if (!P.querySelector("#m-time").hidden) globalThis.__phitexPanel?.menu(null); })()`, true);
    else await evalIn(`document.getElementById(${JSON.stringify(opener)}).click()`);
    const miss = [...(s.has ?? []).filter((r) => !new RegExp(r, "m").test(text)), ...(s.hasnt ?? []).filter((r) => new RegExp(r, "m").test(text)).map((r) => `not ${r}`)];
    // ("badge": true: its problems line counts what the diagnostics button's badge does, errors and warnings)
    if (s.badge) {
      const badge = Number((await evalIn(`document.getElementById("phitex-badge")?.textContent ?? ""`)) || 0);
      const m = /^problems: (\d+) errors?, (\d+) warnings?/m.exec(text);
      if (!m || +m[1] + +m[2] !== badge) miss.push(`the problems line ${m ? `${m[1]} + ${m[2]}` : "missing"} = the badge's ${badge}`);
    }
    const ok = said === "clicked" && !miss.length;
    console.log(`${ok ? "ok  " : "FAIL"} ${s.what ?? "Copy debug info"}${ok ? "" : `: ${said}; ${miss.join(" | ")} in:\n${text}`}`);
    if (!ok) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
  } else if (s.check !== undefined) {
    // (an expression in the content script's world (the page's with "page": true) is `is` (deep; unset: true), else the run fails)
    // ("ms": until it is, polled, within that long)
    let ok = false;
    for (const t0 = Date.now(); ; await sleep(100)) {
      s.result = await evalIn(s.check, !s.page);
      ok = JSON.stringify(s.result) === JSON.stringify(s.is ?? true);
      if (ok || !s.ms || Date.now() - t0 > s.ms) break;
    }
    console.log(`${ok ? "ok  " : "FAIL"} ${s.what ?? s.check}${ok ? "" : `: ${JSON.stringify(s.result)}, not ${JSON.stringify(s.is ?? true)}`}`);
    if (!ok) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
  } else if (s.pointer !== undefined) {
    // (the mouse moved, as a person moves it, to the `nth` element matching the selector (the panel's
    // shadow root's, else the page's), `dx` points right of its middle; "press": true, then clicked there)
    // ("at": an expression (the content script's) giving the point itself, [x, y]; "right": true, the press a right-click: the context menu)
    const at = s.at ? await evalIn(s.at, true) : await evalIn(`(() => { const q = ${JSON.stringify(s.pointer)}; ${ALL} const el = all[${s.nth ?? 0}]; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return [r.left + r.width / 2 + ${s.dx ?? 0}, r.top + r.height / 2 + ${s.dy ?? 0}]; })()`, true);
    if (!at) console.log(`step: no ${s.pointer} to point at`), steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1);
    else {
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1], modifiers: s.shift ? 8 : 0 });
      if (s.press) for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: s.right ? "right" : "left", clickCount: 1, modifiers: s.shift ? 8 : 0 });
      // ("double": a double-click there, as the mouse makes one: two presses, the second's count 2)
      if (s.double) for (const n of [1, 2]) for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", clickCount: n });
    }
    await sleep(s.ms ?? 600);
  } else if (s.dragfrom !== undefined) {
    // (a drag, as the mouse makes one: pressed on the `dragfrom` element, moved in steps over the rows, let go on `to`;
    // "midshot": a screenshot before it is let go)
    // (the drag's start scrolled into view first, as a person scrolls to it)
    const pt = (q, show) => evalIn(`(() => { const q = ${JSON.stringify(q)}; ${ALL} const el = all[0]; if (!el) return null; ${show ? `el.scrollIntoView({ block: "nearest" });` : ""} const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`, true);
    await pt(s.dragfrom, true);
    const a = await pt(s.dragfrom), b = await pt(s.to);
    if (!a || !b) console.log(`step: no ${a ? s.to : s.dragfrom} to drag`), steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1);
    else {
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: a[0], y: a[1] });
      await call("Input.dispatchMouseEvent", { type: "mousePressed", x: a[0], y: a[1], button: "left", clickCount: 1 });
      for (let i = 1; i <= 12; i++) (await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: a[0] + ((b[0] - a[0]) * i) / 12, y: a[1] + ((b[1] - a[1]) * i) / 12, button: "left", buttons: 1 })), await sleep(16);
      if (s.midshot) await shot(s.midshot);
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: b[0], y: b[1], button: "left", clickCount: 1 });
    }
    await sleep(s.ms ?? 600);
  } else if (s.key !== undefined) {
    // (a key, as typed: on the page, wherever the focus is)
    const base = { key: s.key, code: s.code ?? s.key, windowsVirtualKeyCode: s.vk ?? 0 };
    await call("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(s.key.length === 1 ? { text: s.key } : {}) });
    await call("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    await sleep(s.ms ?? 400);
  } else if (s.click !== undefined) {
    // (the first element matching the selector clicked: the page's, the panel's shadow root's, Changes' own (#chg's))
    const found = await evalIn(`(() => { const q = ${JSON.stringify(s.click)}; ${ALL} const el = all[${s.nth ?? 0}]; el?.click(); return !!el; })()`, true);
    if (!found) console.log(`step: no ${s.click} to click`), steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1);
    await sleep(s.ms ?? 600);
  } else if (s.eval !== undefined) {
    // (an expression in the content script's world, for debugging)
    s.result = await evalIn(s.eval, !s.page);
    console.log("eval →", JSON.stringify(s.result));
  } else if (s.engine !== undefined) {
    // (an expression in the engine iframe: the extension's origin, its IndexedDB)
    s.result = await inEngine(s.engine);
    console.log("engine →", JSON.stringify(s.result));
  } else if (s.extpage !== undefined) {
    // (an extension page, popup.html, opened in a tab of its own: its text after a moment, and a screenshot)
    const url = (await engineTarget(40)).url.replace(/engine\.html$/, s.extpage);
    const t = await (await fetch(`http://localhost:${PORT}/json/new?${encodeURIComponent(url)}`, { method: "PUT" })).json();
    const pw = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((r) => pw.addEventListener("open", r));
    let pid = 0;
    const pcall = (method, params = {}) => new Promise((r) => { const i = ++pid; const f = (m) => { const d = JSON.parse(m.data); if (d.id === i) { pw.removeEventListener("message", f); r(d.result); } }; pw.addEventListener("message", f); pw.send(JSON.stringify({ id: i, method, params })); });
    await sleep(2500);
    s.result = (await pcall("Runtime.evaluate", { expression: "document.body.innerText", returnByValue: true }))?.result?.value;
    const shot = await pcall("Page.captureScreenshot", { format: "png" });
    if (shot?.data) fs.writeFileSync(path.join(out, `${s.extpage.replace(/\W/g, "-")}.png`), Buffer.from(shot.data, "base64"));
    pw.close();
    console.log("extpage →", JSON.stringify(s.result));
  } else if (s.dblpage) {
    const [k, fx, fy] = s.dblpage;
    await evalIn(`(() => { const root = document.querySelector('phitex-preview')?.shadowRoot ?? document, all = root.querySelectorAll('.slot'); const el = ${k} < 0 ? all[all.length + ${k}] : root.querySelector('.slot[data-k="${k}"]'); if (!el) return; el.scrollIntoView(); const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, composed: true, clientX: r.left + r.width * ${fx}, clientY: r.top + r.height * ${fy} })); })()`, true);
    await sleep(800);
    s.result = await evalIn(`(() => { const v = mockEditor.view, m = v.state.selection?.main; return m && { file: document.querySelector('[aria-selected="true"]')?.getAttribute("aria-label"), text: mockEditor.text().slice(Math.min(m.anchor, m.head), Math.max(m.anchor, m.head)), around: mockEditor.text().slice(Math.max(0, m.anchor - 30), m.anchor + 30) }; })()`);
    console.log("dblpage →", JSON.stringify(s.result));
  } else if (s.pagesel !== undefined) {
    // (text selected on page k: its nth text run, as a mouse drag would; the editor's selection after)
    const [k, n] = s.pagesel;
    await evalIn(`(() => { const r = document.querySelector("phitex-preview").shadowRoot; const t = r.querySelectorAll('.slot[data-k="${k}"] text')[${n}]; if (!t) return; const g = document.createRange(); g.selectNodeContents(t); const sel = document.getSelection(); sel.removeAllRanges(); sel.addRange(g); r.getElementById("viewer").dispatchEvent(new PointerEvent("pointerup", { bubbles: true, composed: true })); })()`, true);
    await sleep(1500);
    s.result = await evalIn(`(() => { const m = mockEditor.view.state.selection?.main; const t = mockEditor.text(); return m && t.slice(Math.min(m.anchor, m.head), Math.max(m.anchor, m.head)); })()`);
    const shown = await evalIn(`(() => { const r = document.querySelector("phitex-preview").shadowRoot; return r.querySelectorAll('.slot[data-k="${k}"] text')[${n}]?.textContent; })()`, true);
    console.log("pagesel →", JSON.stringify({ selectedOnPage: shown?.slice(0, 80), editorSelection: s.result?.slice(0, 120) }));
  } else if (s.select !== undefined) {
    // (the editor's selection over that text: the page's highlight boxes after)
    await evalIn(`(() => { const t = mockEditor.text(), i = t.indexOf(${JSON.stringify(s.select)}); mockEditor.view.dispatch({ selection: { anchor: i, head: i + ${JSON.stringify(s.select)}.length } }); })()`);
    await sleep(1500);
    s.result = await evalIn(`[...document.querySelector("phitex-preview").shadowRoot.querySelectorAll(".mark.sel")].map((m) => m.parentElement.dataset.k + "@" + m.style.top)`, true);
    console.log("select →", JSON.stringify(s.result));
    // (`"lines": n`: the selection marked on n lines of the pages, a mark each, and no cursor's word
    // marked beside it (the word its end stands before); else the run fails)
    if (s.lines !== undefined) {
      const cursor = await evalIn(`document.querySelector("phitex-preview").shadowRoot.querySelectorAll(".mark:not(.sel):not(.fnd):not(.seltext):not(.fade)").length`, true);
      const lines = new Set(s.result ?? []).size;
      console.log(`select: ${lines} lines marked (want ${s.lines}), ${cursor} cursor marks (want 0)`);
      if (lines !== s.lines || lines !== (s.result ?? []).length || cursor !== 0) (steps.push({ t: Date.now() - T0, k: "STEP FAILED", d: s }), (process.exitCode = 1));
    }
  } else if (s.auxdump !== undefined) {
    // (the auxiliary files carried in, held and written: into DIR/<name>/{carried,files,written}/)
    const j = await evalIn(`(async () => (await globalThis.__phitexSession.core.request({ op: "auxdump" })).json)()`, true);
    const base = path.resolve(s.auxdump.dir ?? out, s.auxdump.name ?? "dump");
    for (const part of ["carried", "files", "written"]) for (const [n, t] of Object.entries(j?.[part] ?? {})) {
      const f = path.join(base, part, n);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, t);
    }
    console.log(`auxdump → ${base}: carried ${Object.keys(j?.carried ?? {}).length}, files ${Object.keys(j?.files ?? {}).length}, written ${Object.keys(j?.written ?? {}).length}`);
  } else if (s.pdfsave !== undefined) {
    // (the ⚡ PDF as it is now, saved: a fresh build's compared with it)
    // (none while the document has an error the core made no PDF for: said, the run going on)
    const b64 = await evalIn(`(async () => { const b = await globalThis.__phitexSession.pdf(); if (!b) return null; let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); })()`, true);
    const f = path.join(out, `${s.pdfsave}.pdf`);
    if (typeof b64 !== "string") console.log(`pdfsave ${s.pdfsave}: no PDF (${JSON.stringify(b64)})`);
    else {
      fs.writeFileSync(f, Buffer.from(b64, "base64"));
      console.log(`pdfsave → ${f}: ${fs.statSync(f).size} bytes`);
    }
  } else if (s.report) {
    // (the debug report, as the user opens it: ⓘ, then "Report a problem…")
    await evalIn(`(() => { const r = document.querySelector("phitex-preview").shadowRoot; r.getElementById("sum").click(); r.querySelector(".reportbtn")?.click(); })()`, true);
    await sleep(500);
    const text = await evalIn(`document.querySelector("phitex-preview").shadowRoot.getElementById("reporttext").value`, true);
    fs.writeFileSync(path.join(out, "report.txt"), text ?? "");
    console.log(`report → ${text?.length ?? 0} chars, ${path.join(out, "report.txt")}`);
  } else if (s.noorigins) {
    // (no glyph-origin requests after layouts: isolates their effect on rebuilds)
    await evalIn(`globalThis.__phitexSession.noOriginsPrefetch = true`, true);
  } else if (s.trace !== undefined) {
    // (the core's rebuilds traced into its log: core-log.txt)
    await evalIn(`globalThis.__phitexSession.core.request({ op: "trace", on: ${!!s.trace} })`, true);
  } else if (s.open !== undefined) {
    await evalIn(`mockEditor.open(${JSON.stringify(s.open)})`);
    await sleep(500);
  } else if (s.dbloutline !== undefined) {
    // (as a user: two clicks, then the double-click)
    await evalIn(`(() => { const b = [...document.querySelectorAll(".outline-item-link")].find((b) => b.textContent === ${JSON.stringify(s.dbloutline)}); b.click(); b.click(); b.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); })()`);
    await sleep(900);
    s.result = await evalIn(`(() => [...document.querySelector("phitex-preview").shadowRoot.querySelectorAll(".mark")].map((m) => [m.parentElement.dataset.k, m.style.top]))()`, true);
    console.log("dbloutline →", JSON.stringify(s.result));
  } else if (s.cursor !== undefined) {
    // (the cursor put inside that text, as a click: the page follows it, no double-click)
    await evalIn(`(() => { const t = mockEditor.text(), i = t.indexOf(${JSON.stringify(s.cursor)}) + 2; mockEditor.select(i); document.querySelector(".cm-content").dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); })()`);
    await sleep(150);
    s.result = await evalIn(`(() => { const ms = [...(document.querySelector('phitex-preview')?.shadowRoot ?? document).querySelectorAll(".mark:not(.sel)")]; return ms.map((m) => [m.parentElement.dataset.k, m.style.left, m.style.top, m.style.width]); })()`, true);
    console.log("cursor →", JSON.stringify(s.result));
  } else if (s.dbltext !== undefined) {
    await evalIn(`(() => { const t = mockEditor.text(), i = t.indexOf(${JSON.stringify(s.dbltext)}); mockEditor.select(i, i + 3); document.querySelector(".cm-content").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); })()`);
    await sleep(700);
    s.result = await evalIn(`(() => { const ms = [...(document.querySelector('phitex-preview')?.shadowRoot ?? document).querySelectorAll(".mark")]; return ms.map((m) => [m.parentElement.dataset.k, m.style.left, m.style.top, m.style.width]); })()`, true);
    console.log("dbltext →", JSON.stringify(s.result));
  }
  steps.push({ t, k: "STEP", d: s });
}
await idle();
await shot("final");

// the trace: the session's, the steps, and the page's errors, by time
const sess = await evalIn(`(async () => { const s = globalThis.__phitexSession; const st = (await s.core.request({ op: "status" })).json; return { trace: s.trace, t0: Math.round(performance.timeOrigin), status: { pages: st.pages, history: st.history, error: st.error?.message, missing: st.missing }, pkg: s.pkg } })()`, true);
const fmt = (d) => (d === undefined ? "" : typeof d === "string" ? d : JSON.stringify(d));
// (the session's times count from its first event; the steps' from this script's start: both shown, apart)
const lines = [
  ...sess.trace.map((e) => `${String(e.t).padStart(7)} ms  ${e.k.padEnd(18)} ${fmt(e.d)}`),
  "",
  "steps and page errors (ms since this script started):",
  ...[...steps, ...events].sort((a, b) => a.t - b.t).map((e) => `${String(e.t).padStart(7)} ms  ${e.k.padEnd(18)} ${fmt(e.d)}`),
];
fs.writeFileSync(path.join(out, "trace.txt"), lines.join("\n") + "\n");
// (the core's own account: each build's how, then the terminal and the job's log)
const log = await evalIn(`(async () => (await globalThis.__phitexSession.core.request({ op: "log" })).json?.log ?? "")()`, true);
fs.writeFileSync(path.join(out, "core-log.txt"), log ?? "");
fs.writeFileSync(path.join(out, "worker-console.txt"), workerLog.join("\n") + "\n");
fs.writeFileSync(path.join(out, "trace.json"), JSON.stringify({ steps, events, ...sess }, null, 1));
const builds = sess.trace.filter((e) => e.k.startsWith("←") && e.d?.build_ms !== undefined);
const worst = builds.reduce((a, b) => (b.d.build_ms > (a?.d.build_ms ?? -1) ? b : a), undefined);
console.log(lines.slice(0, 400).join("\n"));
console.log(`\n${sc.name ?? "run"}: ${builds.length} builds, worst ${worst?.d.build_ms ?? 0} ms (${worst?.k ?? "-"} at ${worst?.t ?? 0} ms); final: ${fmt(sess.status)}; packages: ${sess.pkg.done?.length ?? 0} fetched, ${sess.pkg.failed?.length ?? 0} failed`);
console.log(`trace and screenshots: ${out}`);
// (strict: an exception or console error anywhere, the tab's or the workers', fails the run)
if (sc.strict) {
  const bad = [...events.filter((e) => e.k === "EXCEPTION" || e.k === "console.error").map((e) => `${e.k}: ${e.d}`), ...workerLog.filter((l) => / error: /.test(l))];
  for (const b of bad) console.log(`FAIL ${String(b).slice(0, 400)}`);
  if (bad.length) process.exitCode = 1;
  console.log(`strict: ${bad.length} errors`);
}
ws.close();
if (!keep) {
  try { execFileSync("pkill", ["-f", "--", `--user-data-dir=${path.join(root, PROFILE)}( |$)`]); } catch {}
  process.kill(-mock.pid);
}
process.exit(process.exitCode ?? 0);
