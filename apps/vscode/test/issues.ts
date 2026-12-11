// The VS Code extension's builtin engine on two reports' folders (PhiTeX
// issues #61 and #62), without VS Code: each folder read as the extension
// reads it at an open (project.ts's readProject, the main file found as
// extension.ts finds it), opened on the core through CoreSession as the
// webview's requests open it, and its pages' text checked.
//
// #61: a workspace with entries that can't be read (links that lead
//   nowhere, to a file and to a folder, a loop, a link to itself, a folder
//   and a file not readable, a FIFO, a socket) previews its valid main.tex,
//   and its \input file reached through a link; what was skipped is named.
// #62: a workspace opened at a common parent: a main file in a folder
//   finds its local inputs as pdflatex run in that folder does (latexmk -cd,
//   `phitex watch DIR/main.tex`): a .cls, .sty, .clo, .cfg, .def, .bst and
//   .bib beside it, a local package over TeX Live's of its name (xspace),
//   `../shared/` files and packages, \input with and without .tex, a quoted
//   name with a space, \include from a folder beside it (its .aux), graphics
//   with and without an extension and through \graphicspath, \import,
//   the .aux/.toc/.bbl read back; the root's file of a name not seen from
//   the folder. Two documents with files of the same name, switched on one
//   core and back: each its own. A main at the root, one three folders
//   deep. And the main file a sub-file's `% !TEX root` names.
//
//   tools/build/build-vscode.sh && tools/sandbox --net node build/vscode/dist/issues.mjs [61|62]
//   node build/vscode/dist/issues.mjs --lay DIR   # #62's folder in DIR, for pdflatex to build (latexmk -cd)

import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { deflateSync } from "node:zlib";
import { setPlatform } from "../../../common/src/platform.ts";
import { startCore, prefetch } from "../src/core.ts";
import { nodePlatform } from "../src/platform.ts";
import { Binaries, CoreFiles, jobPdf, readProject } from "../src/project.ts";
import { findMain } from "../src/changes.ts";
import { skippedLine } from "../../../common/src/entries.ts";
import { workersGone, liveWorkers } from "../src/thread.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
setPlatform(nodePlatform(root, mkdtempSync(join(tmpdir(), "phitex-store-"))));
const only = process.argv[2];

/** A `w`×`h` PNG of one grey. */
function png(w: number, h: number, v: number): Uint8Array {
  const crcT = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Uint8Array) => {
    let c = 0xffffffff;
    for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    Buffer.from(data).copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 0, 0, 0, 0], 8);
  const rows = Buffer.alloc(h * (1 + w), v);
  for (let y = 0; y < h; y++) rows[y * (1 + w)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(rows)), chunk("IEND", new Uint8Array())]);
}

const t0 = performance.now();
const ms = () => Math.round(performance.now() - t0);
const fails: string[] = [];
const check = (what: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || !detail ? "" : `\n     ${detail}`}`);
  if (!ok) fails.push(what);
};

/** A core, its builds counted as they settle. */
async function attach(key: string) {
  const c = await startCore(root, () => key, (s) => process.stderr.write(s.endsWith("\n") ? s : s + "\n"));
  const d = { ...c, settled: 0, wake: () => {}, given: new CoreFiles(c.core) };
  c.session.onEvent((e: any) => e.event === "settled" && (d.settled++, d.wake()));
  return d;
}
type Doc = Awaited<ReturnType<typeof attach>>;
const settle = (d: Doc, n: number, limit = 180_000) =>
  new Promise<boolean>((ok) => {
    if (d.settled > n) return ok(true);
    const timer = setTimeout(() => ok(false), limit);
    d.wake = () => d.settled > n && (clearTimeout(timer), ok(true));
  });

/** The text drawn on `d`'s pages, a line each. */
async function text(d: Doc): Promise<string[]> {
  const n = ((await d.session.request({ op: "pages" } as never)) as any).json?.pages?.length ?? 0;
  const out: string[] = [];
  for (let k = 0; k < n; k++) {
    const r = (await d.session.request({ op: "frame_with", page: k, scale: 1, have: [] } as never)) as { ok: boolean; bytes?: Uint8Array };
    if (!r.ok || !r.bytes) throw new Error(`page ${k}: no frame`);
    const len = new DataView(r.bytes.buffer, r.bytes.byteOffset).getUint32(0, true);
    const json = JSON.parse(new TextDecoder().decode(r.bytes.subarray(4, 4 + len)));
    out.push(...(json.text as { text: string }[]).map((l) => l.text));
  }
  return out;
}

/**
 * `folder` opened on `d` as the extension opens it (readProject, the main
 * the editor's file `active` leads to, as findMain finds it), its first
 * build settled: its pages' text, and what was skipped.
 */
async function open(d: Doc, folder: string, active: string, o: { rootOutDir?: boolean; pdf?: string } = {}) {
  const p = await readProject(folder);
  const main = findMain(p.files, active);
  if (!main) throw new Error(`no main file for ${active}`);
  const b = new Binaries(folder, p.binaries.filter((n) => n !== jobPdf(main)));
  d.given.open(Object.keys(p.files), b.names, b.serve);
  prefetch(d.core, d.index, p.files, "pdflatex");
  const n = d.settled;
  const r = await d.session.request({ op: "open", main, files: p.files, engine: "pdflatex", rootOutDir: o.rootOutDir } as never);
  if (!r.ok) throw new Error(`open: ${r.error}`);
  if (!(await settle(d, n))) throw new Error("the open did not settle");
  // (PHITEX_ISSUES_PDF=DIR: each PDF kept there, for a comparison with pdflatex's)
  const keep = process.env.PHITEX_ISSUES_PDF;
  if (keep && o.pdf) (mkdirSync(keep, { recursive: true }), writeFileSync(join(keep, `${o.pdf}.pdf`), d.core.pdf() ?? new Uint8Array()));
  return { main, lines: await text(d), skipped: p.skipped };
}

/** Whether `lines` hold each of `want`, in that order (the missing ones said). */
function holds(what: string, lines: string[], want: string[]) {
  const all = lines.join("\n").replace(/-\n/g, "-");
  let at = 0;
  const missing: string[] = [];
  for (const w of want) {
    const k = all.indexOf(w, at);
    if (k < 0) missing.push(w);
    else at = k + w.length;
  }
  check(what, !missing.length, `missing (in order): ${missing.join(", ")}; the pages: ${all.replace(/\n/g, " | ").slice(0, 1500)}`);
}

const write = (folder: string, p: string, b: string | Uint8Array) => (mkdirSync(join(folder, p, ".."), { recursive: true }), writeFileSync(join(folder, p), b));

// ---- #61: entries that can't be read ----
async function issue61(d: Doc) {
  const f = mkdtempSync(join(tmpdir(), "phitex-61-"));
  write(f, "main.tex", "\\documentclass{article}\n\\begin{document}\nMain text ISSUE61-OK.\n\\input{linked}\n\\input{sub/chapter}\n\\end{document}\n");
  write(f, "real.tex", "Linked file LINK-OK.\n");
  write(f, "sub/chapter.tex", "Chapter CHAPTER-OK.\n");
  symlinkSync("real.tex", join(f, "linked.tex"));
  write(f, "archive/keep.tex", "x");
  symlinkSync("missing.tex", join(f, "archive/stale.tex"));
  symlinkSync("no-such-folder", join(f, "gone"));
  symlinkSync("loop-b.tex", join(f, "loop-a.tex"));
  symlinkSync("loop-a.tex", join(f, "loop-b.tex"));
  symlinkSync("self.tex", join(f, "self.tex"));
  symlinkSync("..", join(f, "sub/up"));
  execFileSync("mkfifo", [join(f, "pipe.tex")]);
  const sock = createServer();
  await new Promise<void>((ok) => sock.listen(join(f, "sock.tex"), ok));
  write(f, "locked/inner.tex", "x");
  write(f, "locked.tex", "x");
  chmodSync(join(f, "locked"), 0);
  chmodSync(join(f, "locked.tex"), 0);
  try {
    const r = await open(d, f, "main.tex");
    holds("#61: the valid main.tex previews past every entry that can't be read", r.lines, ["ISSUE61-OK", "LINK-OK", "CHAPTER-OK"]);
    const named = new Set(r.skipped.map((s) => s.path));
    const want = ["archive/stale.tex", "gone", "loop-a.tex", "loop-b.tex", "self.tex", "pipe.tex", "sock.tex", ...(process.getuid?.() === 0 ? [] : ["locked", "locked.tex"])];
    check("#61: each named once in one line", want.every((w) => named.has(w)) && r.skipped.length === want.length, `${skippedLine(r.skipped)}`);
    console.log(`     ${skippedLine(r.skipped)}`);
  } finally {
    sock.close();
    chmodSync(join(f, "locked"), 0o755);
    chmodSync(join(f, "locked.tex"), 0o644);
    rmSync(f, { recursive: true, force: true });
  }
}

// ---- #62: a main file's local inputs, from its folder ----
const marker = (name: string, m: string) => `\\ProvidesFile{${name}}\\AtBeginDocument{}\\def\\Mark${m.replace(/[^A-Za-z]/g, "")}{${m}}\n`;

function lay62(f: string) {
  const a = "notes/paper-a";
  write(f, `${a}/main.tex`, [
    "\\documentclass{myclass}",
    "\\usepackage{format}",
    "\\usepackage{xspace}",
    "\\usepackage{../shared/mysty}",
    "\\usepackage{graphicx}",
    "\\usepackage{import}",
    "\\usepackage{subfiles}",
    "\\graphicspath{{figs/}}",
    "\\input{mydefs.def}",
    "\\input{my.cfg}",
    "\\begin{document}",
    "\\tableofcontents",
    "\\section{Alpha}",
    "\\MarkFMTA{} \\LocalXspace{} \\MarkMYSTY{} \\MarkCLOA{} \\MarkDEFA{} \\MarkCFGA{}",
    "\\input{../shared/x}",
    "\\input{sec}",
    "\\input{sec2.tex}",
    "\\input{\"my file\"}",
    "\\import{../shared/}{imp}",
    "\\subfile{chapters/ch2}",
    "\\IfFileExists{rootonly.sty}{ROOT-SEEN}{ROOT-UNSEEN}",
    "\\includegraphics[width=1cm]{plot}",
    "\\includegraphics[width=1cm]{img/pic.png}",
    "\\includegraphics[width=1cm]{../shared/fig}",
    "\\include{chapters/ch1}",
    "See \\cite{knuthA}.",
    "\\bibliographystyle{mybst}",
    "\\bibliography{refs}",
    "\\end{document}",
    "",
  ].join("\n"));
  write(f, `${a}/myclass.cls`, "\\NeedsTeXFormat{LaTeX2e}\\ProvidesClass{myclass}\\LoadClass{article}\\input{myclass10.clo}\n");
  write(f, `${a}/myclass10.clo`, marker("myclass10.clo", "CLO-A"));
  write(f, `${a}/format.sty`, "\\ProvidesPackage{format}\\def\\MarkFMTA{FMT-A}\n");
  write(f, `${a}/xspace.sty`, "\\ProvidesPackage{xspace}\\def\\LocalXspace{LOCAL-XSPACE}\n");
  write(f, `${a}/mydefs.def`, marker("mydefs.def", "DEF-A"));
  write(f, `${a}/my.cfg`, marker("my.cfg", "CFG-A"));
  write(f, `${a}/sec.tex`, "SEC-NOEXT\n");
  write(f, `${a}/sec2.tex`, "SEC-EXT\n");
  write(f, `${a}/my file.tex`, "QUOTED-SPACE\n");
  write(f, `${a}/figs/plot.png`, png(4, 4, 90));
  write(f, `${a}/img/pic.png`, png(4, 4, 160));
  write(f, `${a}/refs.bib`, "@book{knuthA, author={Donald Knuth}, title={BIB-A Book}, year={1984}, publisher={P}}\n");
  write(f, `${a}/mybst.bst`, "ENTRY { title } {} { label }\nFUNCTION {book} { \"\\bibitem{\" cite$ * \"} BST-A \" * title * write$ newline$ }\nREAD\nFUNCTION {begin.bib} { \"\\begin{thebibliography}{1}\" write$ newline$ }\nEXECUTE {begin.bib}\nITERATE {call.type$}\nFUNCTION {end.bib} { newline$ \"\\end{thebibliography}\" write$ newline$ }\nEXECUTE {end.bib}\n");
  write(f, "notes/shared/mysty.sty", "\\ProvidesPackage{mysty}\\def\\MarkMYSTY{MYSTY-SHARED}\n");
  write(f, "notes/shared/x.tex", "SHARED-X\n");
  write(f, "notes/shared/imp.tex", "IMPORTED \\input{impsub}\n");
  write(f, "notes/shared/impsub.tex", "IMPORT-SUB\n");
  write(f, "notes/shared/fig.png", png(4, 4, 30));
  write(f, `${a}/chapters/ch1.tex`, "\\section{Beta}CH1-INCLUDED\n");
  // (a subfile: built in its main file's run, and as a main file of its own, from its folder)
  write(f, `${a}/chapters/ch2.tex`, "\\documentclass[../main.tex]{subfiles}\n\\begin{document}\nSUB-CH2 \\input{ch2part} \\includegraphics[width=1cm]{ch2fig} \\MarkFMTA{}\n\\end{document}\n");
  write(f, `${a}/chapters/ch2part.tex`, "CH2-PART\n");
  write(f, `${a}/chapters/ch2fig.png`, png(4, 4, 200));
  // (the root's: not seen from notes/paper-a, as pdflatex run there does not see it)
  write(f, "rootonly.sty", "\\ProvidesPackage{rootonly}\n");
  write(f, "format.sty", "\\ProvidesPackage{format}\\def\\MarkFMTA{FMT-ROOT-WRONG}\\def\\MarkFMT{FMT-ROOT}\n");
  // (another document, files of the same names)
  write(f, "notes/paper-b/main.tex", "\\documentclass{article}\n\\usepackage{format}\n\\begin{document}\n\\MarkFMTB{} \\input{sec}\n\\end{document}\n");
  write(f, "notes/paper-b/format.sty", "\\ProvidesPackage{format}\\def\\MarkFMTB{FMT-B}\n");
  write(f, "notes/paper-b/sec.tex", "SEC-B\n");
  write(f, "notes/paper-a/chapters/intro.tex", "% !TEX root = ../main.tex\nintro\n");
  // (a main at the root, and one three folders deep)
  write(f, "main.tex", "\\documentclass{article}\n\\usepackage{format}\n\\begin{document}\n\\MarkFMT{} \\input{notes/shared/x}\n\\end{document}\n");
  write(f, "deep/a/b/main.tex", "\\documentclass{article}\n\\usepackage{format}\n\\begin{document}\n\\MarkFMTD{} \\input{../../../notes/shared/x} \\input{../../top}\n\\end{document}\n");
  write(f, "deep/a/b/format.sty", "\\ProvidesPackage{format}\\def\\MarkFMTD{FMT-DEEP}\n");
  write(f, "deep/top.tex", "TOP-DEEP\n");
}

async function issue62(d: Doc) {
  const f = mkdtempSync(join(tmpdir(), "phitex-62-"));
  lay62(f);
  try {
    const a = await open(d, f, "notes/paper-a/chapters/intro.tex", { pdf: "paper-a" });
    check("#62: % !TEX root in a sub-file names notes/paper-a/main.tex", a.main === "notes/paper-a/main.tex", a.main);
    holds("#62: notes/paper-a/main.tex finds its local inputs as pdflatex in its folder does", a.lines, [
      "Contents", "Alpha", "Beta",
      "FMT-A", "LOCAL-XSPACE", "MYSTY-SHARED", "CLO-A", "DEF-A", "CFG-A",
      "SHARED-X", "SEC-NOEXT", "SEC-EXT", "QUOTED-SPACE", "IMPORTED", "IMPORT-SUB", "SUB-CH2", "CH2-PART", "FMT-A", "ROOT-UNSEEN",
      "CH1-INCLUDED", "BST-A", "BIB-A",
    ]);
    check("#62: the root's format.sty not taken", !a.lines.join(" ").includes("FMT-ROOT"));
    // (the subfile opened as the main file: its folder's names, its main file's preamble through subfiles)
    const sub = await open(d, f, "notes/paper-a/chapters/ch2.tex", { pdf: "subfile" });
    check("#62: the subfile is the main file", sub.main === "notes/paper-a/chapters/ch2.tex", sub.main);
    holds("#62: a subfile built alone finds its own files and its main file's preamble", sub.lines, ["SUB-CH2", "CH2-PART", "FMT-A"]);
    const b = await open(d, f, "notes/paper-b/main.tex", { pdf: "paper-b" });
    holds("#62: switched to notes/paper-b/main.tex on the same core: its own format.sty and sec.tex", b.lines, ["FMT-B", "SEC-B"]);
    check("#62: nothing of paper-a's", !/FMT-A|SEC-NOEXT/.test(b.lines.join(" ")));
    const a2 = await open(d, f, "notes/paper-a/main.tex");
    holds("#62: back to paper-a: its own again", a2.lines, ["FMT-A", "SEC-NOEXT", "CH1-INCLUDED", "BIB-A"]);
    check("#62: nothing of paper-b's", !/FMT-B|SEC-B/.test(a2.lines.join(" ")));
    const top = await open(d, f, "main.tex", { pdf: "root" });
    holds("#62: a main at the root: the root's files", top.lines, ["FMT-ROOT", "SHARED-X"]);
    const deep = await open(d, f, "deep/a/b/main.tex", { pdf: "deep" });
    holds("#62: a main three folders deep", deep.lines, ["FMT-DEEP", "SHARED-X", "TOP-DEEP"]);
    // (Overleaf's: latexmk -cd -outdir=ROOT, TeX Live looks in the root first, then the folder;
    // pdflatex run so takes the root's format.sty and sees rootonly.sty)
    const ol = await open(d, f, "notes/paper-a/main.tex", { rootOutDir: true, pdf: "overleaf-a" });
    holds("#62: Overleaf's order (rootOutDir): the root's files first, then the main file's folder", ol.lines, [
      "Contents", "Alpha", "Beta", "FMT-ROOT-WRONG", "LOCAL-XSPACE", "MYSTY-SHARED", "CLO-A", "DEF-A", "CFG-A",
      "SHARED-X", "SEC-NOEXT", "SEC-EXT", "QUOTED-SPACE", "IMPORTED", "IMPORT-SUB", "ROOT-SEEN", "CH1-INCLUDED", "BST-A", "BIB-A",
    ]);
  } finally {
    rmSync(f, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--lay") {
  mkdirSync(process.argv[3], { recursive: true });
  lay62(process.argv[3]);
  process.exit(0);
}

const d = await attach("issues");
try {
  if (!only || only === "61") await issue61(d);
  if (!only || only === "62") await issue62(d);
} catch (e) {
  check("ran to its end", false, String((e as Error)?.stack ?? e));
}
await d.core.end();
await workersGone();
console.log(fails.length ? `${fails.length} FAILED: ${fails.join("; ")}` : `all passed (${ms()} ms)`);
process.exitCode = fails.length ? 1 : 0;
setTimeout(() => {
  console.log(`FAIL the process did not exit by itself within 30 s; still active: ${process.getActiveResourcesInfo().join(", ")}; workers: ${liveWorkers()}`);
  process.exit(1);
}, 30_000).unref();
