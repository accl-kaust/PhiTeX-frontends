// The web demo on two reports' projects (PhiTeX issues #61 and #62), in
// headless Chromium as a visitor: a project ZIP uploaded whose documents
// are in folders (notes/paper-a/main.tex and notes/paper-b/main.tex, each
// with its own format.sty, sharing notes/shared/), with entries that can't
// be read (a link to nowhere, a FIFO, a damaged entry). Each document,
// picked as the main file (★), finds its own files from its folder, as
// pdflatex run there does; switched to the other and back, each its own;
// what was skipped is named when the ZIP is read, the rest read.
//   node apps/web/test/issues.mjs   (build/web built: tools/build/build-web.sh; network for Shelf;
//   playwright-core resolvable here). PHITEX_CHROME: the browser (default /usr/bin/chromium). Exits 1 on a failure.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { deflateRawSync } from "node:zlib";
import fs from "node:fs";

/** A ZIP of `entries`, each [name, text or bytes, Unix mode (0: DOS), damaged?]. */
function zip(entries) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let at = 0;
  for (const [name, content, mode, damaged] of entries) {
    const data = typeof content === "string" ? enc.encode(content) : content;
    const body = damaged ? Buffer.from([0xff, 0xff, 0xff, 0xff]) : deflateRawSync(data);
    const n = enc.encode(name);
    const local = Buffer.alloc(30 + n.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(n.length, 26);
    local.set(n, 30);
    const c = Buffer.alloc(46 + n.length);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt8(mode ? 3 : 0, 5);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(body.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE((mode << 16) >>> 0, 38);
    c.writeUInt32LE(at, 42);
    c.set(n, 46);
    parts.push(local, body);
    central.push(c);
    at += local.length + body.length;
  }
  const size = central.reduce((a, c) => a + c.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...central, end]);
}

const F = 0o100644;
const project = zip([
  ["notes/paper-a/main.tex", "\\documentclass{article}\n\\usepackage{format}\n\\usepackage{../shared/mysty}\n\\begin{document}\n\\section{Alpha}\n\\MarkA{} \\MarkShared{} \\input{sec} \\input{../shared/x}\n\\IfFileExists{rootonly.sty}{ROOTSEEN}{ROOTUNSEEN}\n\\end{document}\n", F],
  ["notes/paper-a/format.sty", "\\ProvidesPackage{format}\\def\\MarkA{FMTA}\n", F],
  ["notes/paper-a/sec.tex", "SECA\n", F],
  ["notes/paper-b/main.tex", "\\documentclass{article}\n\\usepackage{format}\n\\begin{document}\n\\MarkB{} \\input{sec}\n\\end{document}\n", F],
  ["notes/paper-b/format.sty", "\\ProvidesPackage{format}\\def\\MarkB{FMTB}\n", F],
  ["notes/paper-b/sec.tex", "SECB\n", F],
  ["notes/shared/mysty.sty", "\\ProvidesPackage{mysty}\\def\\MarkShared{MYSTYSHARED}\n", F],
  ["notes/shared/x.tex", "SHAREDX\n", F],
  ["rootonly.sty", "\\ProvidesPackage{rootonly}\n", F],
  ["format.sty", "\\ProvidesPackage{format}\\def\\MarkA{ROOTWRONG}\\def\\MarkB{ROOTWRONG}\n", F],
  ["archive/stale.tex", "../missing.tex", 0o120777],
  ["pipe.tex", "", 0o010644],
  ["broken.tex", "x", F, true],
]);
const dir = fs.mkdtempSync("/tmp/phitex-web-issues-");
fs.writeFileSync(`${dir}/workspace.zip`, project);

const port = 18000 + Math.floor(Math.random() * 1000);
const server = spawn(process.execPath, ["apps/web/test/serve.mjs", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
const home = fs.mkdtempSync("/tmp/phitex-web-home-");
const b = await chromium.launch({ executablePath: process.env.PHITEX_CHROME ?? "/usr/bin/chromium", args: ["--no-sandbox", "--disable-crashpad", "--disable-crash-reporter"], env: { ...process.env, HOME: home, XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home } });
const p = await b.newPage({ viewport: { width: 1360, height: 820 } });
const said = [];
p.on("console", (m) => said.push(`[${m.type()}] ${m.text().slice(0, 300)}`));
p.on("pageerror", (e) => said.push(`[pageerror] ${e}`));
const shadow = (js) => `(() => { const r = document.querySelector("phitex-preview")?.shadowRoot; if (!r) return false; ${js} })()`;
const pageText = () => p.evaluate(shadow(`return [...r.querySelectorAll(".slot text")].map((t) => t.textContent).join(" ")`));
/** `path` made the main file (★; already it: nothing to do). */
const pick = async (path) => {
  const star = p.locator(`.phx-tree-list li[data-path="${path}"] [data-act=main]`);
  if (await star.count()) await star.dispatchEvent("click");
};
const fails = [];
const check = (what, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !detail ? "" : `\n     ${detail}`}`);
  if (!ok) fails.push(what);
};
/** Waits until the pages' text has every word of `want` and none of `not` (false: not within the time). */
const until = (want, not = []) =>
  p
    .waitForFunction(shadow(`const t = [...r.querySelectorAll(".slot text")].map((x) => x.textContent).join(" "); return ${JSON.stringify(want)}.every((w) => t.includes(w)) && !${JSON.stringify(not)}.some((w) => t.includes(w));`), null, { timeout: 180000 })
    .then(() => true, () => false);

try {
  await p.goto(`http://127.0.0.1:${port}/`);
  await p.waitForFunction(shadow(`return r.querySelectorAll(".slot canvas").length > 0`), null, { timeout: 180000 });
  await p.click("[data-menu=new]");
  await p.setInputFiles("[data-pop=new] input[type=file]", `${dir}/workspace.zip`);
  await p.waitForFunction(() => document.querySelector('.phx-tree-list li[data-path="notes/paper-a/main.tex"]'), null, { timeout: 60000 });
  const files = await p.locator(".phx-tree-list li").evaluateAll((ls) => ls.map((l) => l.dataset.path));
  check("#61: the ZIP's readable files read, its link, FIFO and damaged entry not", files.includes("notes/shared/x.tex") && !files.some((f) => /stale|pipe|broken/.test(f)), files.join(" "));
  const msg = await p.evaluate(() => document.body.innerText + " " + (document.querySelector("phitex-preview")?.shadowRoot?.textContent ?? ""));
  check("#61: what was skipped named", /skipped, can't be read: archive\/stale\.tex \(a link\)/.test(msg), msg.slice(0, 400));
  await pick("notes/paper-a/main.tex");
  check("#62: notes/paper-a/main.tex finds its own format.sty, sec.tex and ../shared/ (the root's not)", await until(["FMTA", "MYSTYSHARED", "SECA", "SHAREDX", "ROOTUNSEEN"], ["ROOTWRONG"]), await pageText());
  await pick("notes/paper-b/main.tex");
  check("#62: switched to notes/paper-b/main.tex: its own", await until(["FMTB", "SECB"], ["FMTA", "SECA", "ROOTWRONG"]), await pageText());
  await pick("notes/paper-a/main.tex");
  check("#62: back to paper-a: its own again", await until(["FMTA", "SECA", "SHAREDX"], ["FMTB", "SECB"]), await pageText());
  const errs = said.filter((l) => /^\[(error|pageerror)\]/.test(l) && !/Failed to load resource/.test(l));
  check("no error on the page or in its workers", !errs.length, errs.slice(0, 5).join("\n     "));
} catch (e) {
  check("ran to its end", false, String(e?.stack ?? e));
} finally {
  await b.close();
  server.kill();
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(fails.length ? `${fails.length} FAILED: ${fails.join("; ")}` : "all passed");
process.exit(fails.length ? 1 : 0);
