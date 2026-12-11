// A folder with a few hundred MB of PDFs the document never uses, beside the
// figures it does (a PNG and a PDF): opened on the builtin engine as the
// extension opens it (project.ts's readProject, Binaries, CoreFiles: the
// texts given, the binaries declared, each read from disk when a build
// asks for it), and on a second core as Compare's is (compare.ts: the same
// names declared, read by `read`). Each must build with the figures drawn,
// the unused PDFs never read by either (Binaries' reads counted), the
// core's heap far below their size (a core built with `--features
// memstats`: its peak; PhiTeX's crates/wasm/live/src/mem.rs); and a figure
// saved over on disk (DiskSync) must build again with its new image.
// Before, the extension read every one and gave it to the core before the
// first build: the heap held them all.
//
//   tools/build/build-vscode.sh && tools/sandbox --net node build/vscode/dist/lazy.mjs [MB]
//
// MB: the unused PDFs' size in all (default 600), in 50 MB files. With
// memstats the heap's peak must stay below MB: a small document's is about
// 290 MiB (a core's format and Shelf's files), the PDFs given up front
// added all of theirs (400 MB: 689 MiB).

import { mkdirSync, mkdtempSync, openSync, closeSync, rmSync, watch, writeFileSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { deflateSync } from "node:zlib";
import { setPlatform } from "../../../common/src/platform.ts";
import { startCore, prefetch } from "../src/core.ts";
import { nodePlatform } from "../src/platform.ts";
import { Binaries, CoreFiles, DiskSync, jobPdf, readProject } from "../src/project.ts";
import { workersGone } from "../src/thread.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
setPlatform(nodePlatform(root, mkdtempSync(join(tmpdir(), "phitex-store-"))));
const MB = +(process.argv[2] ?? 600);

/** A `w`×`h` PNG of one colour. */
function png(w: number, h: number, [r, g, b]: number[]): Uint8Array {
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
  ihdr.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(h * (1 + 3 * w));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows.set([r, g, b], y * (1 + 3 * w) + 1 + 3 * x);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(rows)), chunk("IEND", new Uint8Array())]);
}

/** A one-page PDF, 20 pt square, filled with one colour (its xref's offsets exact: pdfTeX reads it). */
function pdf([r, g, b]: number[]): Uint8Array {
  const draw = `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} rg 0 0 20 20 re f`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 20 20] /Contents 4 0 R /Resources << >> >>",
    `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const at: number[] = [];
  objs.forEach((o, i) => {
    at.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

const RED = [220, 30, 30], BLUE = [30, 30, 220], GREEN = [30, 200, 30];
const folder = mkdtempSync(join(tmpdir(), "phitex-lazy-"));
const main = "paper/main.tex";
const write = (p: string, b: string | Uint8Array) => (mkdirSync(dirname(join(folder, p)), { recursive: true }), writeFileSync(join(folder, p), b));
write(main, [
  "\\documentclass{article}",
  "\\usepackage{graphicx}",
  "\\begin{document}",
  "Figures used: one PNG, one PDF.",
  "",
  "\\includegraphics[width=2cm]{figs/fig.png}",
  "\\includegraphics[width=2cm]{../shared/plot.pdf}",
  "\\end{document}",
  "",
].join("\n"));
write("paper/figs/fig.png", png(16, 16, RED));
write("shared/plot.pdf", pdf(GREEN));
// (the unused PDFs, 50 MB each: at the root, in a folder, and beside the main file)
const unused: string[] = [];
const block = Buffer.alloc(1 << 20, 0x25);
for (let k = 0; k * 50 < MB; k++) {
  const name = [`scans/scan-${k}.pdf`, `paper/old-${k}.pdf`, `archive-${k}.pdf`][k % 3];
  mkdirSync(dirname(join(folder, name)), { recursive: true });
  const fd = openSync(join(folder, name), "w");
  writeSync(fd, "%PDF-1.4\n");
  for (let m = 0; m < 50; m++) writeSync(fd, block);
  closeSync(fd);
  unused.push(name);
}
console.log(`folder: ${unused.length} unused PDFs, ${unused.length * 50} MB, and 2 figures`);

const t0 = performance.now();
const ms = () => Math.round(performance.now() - t0);
const fails: string[] = [];
const say = (ok: boolean, what: string, how: string) => (console.log(`${ok ? "ok  " : "FAIL"} ${what}: ${how}`), ok || fails.push(what));

/** A core with the folder opened on it as the extension opens it, its builds counted; `read`: which of Binaries' reads answers it. */
async function opened(key: string, read: "serve" | "read") {
  const c = await startCore(root, () => key, (s) => process.stderr.write(s.endsWith("\n") ? s : s + "\n"));
  const p = await readProject(folder);
  const binaries = new Binaries(folder, p.binaries.filter((b) => b !== jobPdf(main)));
  const given = new CoreFiles(c.core);
  given.open(Object.keys(p.files), binaries.names, binaries[read]);
  prefetch(c.core, c.index, p.files, "pdflatex");
  const d = { ...c, p, binaries, given, settled: 0, wake: () => {} };
  c.session.onEvent((e: any) => e.event === "settled" && (d.settled++, d.wake()));
  const r = await c.session.request({ op: "open", main, files: p.files, engine: "pdflatex" } as never);
  if (!r.ok) throw new Error(`open: ${r.error}`);
  if (!(await settle(d, 0, 180_000))) throw new Error("the open did not settle");
  return d;
}
type Doc = Awaited<ReturnType<typeof opened>>;
/** `d`'s next build settled after its `n`th (false: none within `limit` ms). */
const settle = (d: { settled: number; wake: () => void }, n: number, limit = 60_000) =>
  new Promise<boolean>((ok) => {
    if (d.settled > n) return ok(true);
    const timer = setTimeout(() => ok(false), limit);
    d.wake = () => d.settled > n && (clearTimeout(timer), ok(true));
  });

/** The colours drawn on `d`'s pages (each page's frame at 1 px/pt, its strips' pixels). */
async function colours(d: Doc): Promise<string> {
  const n = ((await d.session.request({ op: "pages" } as never)) as any).json?.pages?.length ?? 0;
  const parts: Buffer[] = [];
  for (let k = 0; k < n; k++) {
    const r = (await d.session.request({ op: "frame_with", page: k, scale: 1, have: [] } as never)) as { ok: boolean; bytes?: Uint8Array };
    if (!r.ok || !r.bytes) throw new Error(`page ${k}: no frame`);
    const len = new DataView(r.bytes.buffer, r.bytes.byteOffset).getUint32(0, true);
    parts.push(Buffer.from(r.bytes.subarray(4 + len)));
  }
  const b = Buffer.concat(parts);
  return [["red", RED], ["blue", BLUE], ["green", GREEN]].filter(([, c]) => b.includes(Buffer.from([...(c as number[]), 255]))).map(([n]) => n).join(" ") || "none";
}

/** `d`'s heap (a memstats core's ph_mem: bytes live, their peak), in MiB; none without it. */
function heap(d: Doc): { live: number; peak: number } | undefined {
  const at = (d.core as unknown as { x: { ph_mem?: () => number } }).x.ph_mem?.();
  if (at === undefined) return undefined;
  const w = new Uint32Array((d.core as unknown as { memory: WebAssembly.Memory }).memory.buffer, at >>> 0, 4);
  return { live: Atomics.load(w, 0) / 2 ** 20, peak: Atomics.load(w, 1) / 2 ** 20 };
}
const mib = (h: ReturnType<typeof heap>) => (h ? `heap ${h.live.toFixed(0)} MiB live, peak ${h.peak.toFixed(0)} MiB` : "heap not counted (a core without memstats)");
const unread = (b: Binaries) => unused.filter((n) => b.reads.has(n));

// (the editor's core)
const live = await opened(folder, "serve");
const first = await colours(live);
const h1 = heap(live);
say(live.core.pdf()!.length > 0 && first === "red green", "opened: the figures drawn", `${ms()} ms, the page's colours ${first}`);
say(unread(live.binaries).length === 0, "the unused PDFs never read", `${unread(live.binaries).length} of ${unused.length} read; the figures read ${live.binaries.reads.get("paper/figs/fig.png") ?? 0} and ${live.binaries.reads.get("shared/plot.pdf") ?? 0} times`);
say(!h1 || h1.peak < MB, "the heap", `${mib(h1)}, against ${unused.length * 50} MB of unused PDFs`);

// (a figure saved over on disk: DiskSync gives its new bytes, a build follows with the new image)
const sync = new DiskSync({
  folder,
  main,
  given: live.p.files,
  binaries: live.binaries,
  held: () => undefined,
  sink: {
    give: (rel, bytes) => live.given.give(rel, bytes),
    declare: (rel) => live.given.declare(rel),
    setMain: () => {},
    changed: (files) => void live.session.request({ op: "changed", files } as never),
  },
  log: (s) => console.log(`  ${s}`),
});
const watcher = watch(folder, { recursive: true }, (_e, name) => name && sync.touched(join(folder, String(name))));
{
  const n = live.settled;
  write("paper/figs/fig.png", png(16, 16, BLUE));
  const built = await settle(live, n);
  const now = await colours(live);
  say(built && now === "blue green", "a figure saved over on disk", `${built ? "built" : "NO BUILD"}, the page's colours ${now}`);
}
{
  // (an unused PDF saved over: never read, no build)
  const n = live.settled;
  write(unused[0], "%PDF-1.4 rewritten\n");
  const built = await settle(live, n, 3000);
  say(!built && unread(live.binaries).length === 0, "an unused PDF saved over", `${built ? "BUILT" : "no build"}, ${unread(live.binaries).length} unused read`);
}
watcher.close();
sync.dispose();

// (Compare's core: the same names declared, read from disk as it asks)
const second = await opened(`${folder}~diff`, "read");
const two = await colours(second);
const h2 = heap(second);
say(two === "blue green" && unread(second.binaries).length === 0, "Compare's core", `the page's colours ${two}, ${unread(second.binaries).length} unused read, ${mib(h2)}`);

await Promise.all([live.core.end(), second.core.end()]);
await workersGone();
rmSync(folder, { recursive: true });
console.log(fails.length ? `${fails.length} FAILED: ${fails.join("; ")}` : `all passed (${ms()} ms)`);
process.exitCode = fails.length ? 1 : 0;
setTimeout(() => (console.log("FAIL the process did not exit by itself within 30 s"), process.exit(1)), 30_000).unref();
