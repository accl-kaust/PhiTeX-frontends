// A project's entries that can't be read (PhiTeX issue #61): skipped and
// named, the rest read, in every layer that reads a project: the VS Code
// extension's walk and reads (apps/vscode/src/project.ts: walkProject,
// readWalked), its disk sync (DiskSync), the ZIP reader the web demo and
// the Overleaf extension share (common/src/zip.ts), and the rule's words
// (common/src/entries.ts). And the main file a sub-file names (`% !TEX
// root`), and paths as VS Code gives them on Windows and WSL.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Binaries, caseInsensitive, DiskSync, readProject, readWalked, walkProject } from "../../apps/vscode/src/project.ts";
import { findMain, mainChoice, relPath, texRoot, watchRoot } from "../../apps/vscode/src/changes.ts";
import { skippedFor, skippedLine } from "../../common/src/entries.ts";
import { readZip } from "../../common/src/zip.ts";

const posix = process.platform !== "win32";
/** Whether permissions bind here (not root, who reads a file of mode 000 anyway). */
const permsBind = posix && process.getuid?.() !== 0;

function project(): string {
  const f = mkdtempSync(join(tmpdir(), "phitex-entries-"));
  const w = (p: string, b: string) => (mkdirSync(join(f, p, ".."), { recursive: true }), writeFileSync(join(f, p), b));
  w("main.tex", "\\documentclass{article}\\begin{document}\\input{part}\\end{document}");
  w("part.tex", "part");
  w("fig.png", "png");
  w("chap/one.tex", "one");
  return f;
}

/** The folder made readable again and removed. */
function done(f: string): void {
  for (const p of ["locked", "locked.tex"]) {
    try {
      chmodSync(join(f, p), 0o755);
    } catch {
      // (not made in this test)
    }
  }
  rmSync(f, { recursive: true, force: true });
}

test("the walk skips what can't be read and names it, and reads the rest: links to nowhere, loops, a link to itself, FIFOs, sockets, files and folders not readable", { skip: !posix }, async () => {
  const f = project();
  mkdirSync(join(f, "archive"));
  symlinkSync("missing.tex", join(f, "archive/stale.tex"));
  symlinkSync("no-such-folder", join(f, "gone"));
  symlinkSync("loop-b.tex", join(f, "loop-a.tex"));
  symlinkSync("loop-a.tex", join(f, "loop-b.tex"));
  symlinkSync("self", join(f, "self"));
  execFileSync("mkfifo", [join(f, "pipe.tex")]);
  const sock = createServer();
  await new Promise<void>((ok) => sock.listen(join(f, "sock.tex"), ok));
  mkdirSync(join(f, "locked/in"), { recursive: true });
  writeFileSync(join(f, "locked/in/a.tex"), "a");
  writeFileSync(join(f, "locked.tex"), "secret");
  chmodSync(join(f, "locked.tex"), 0);
  chmodSync(join(f, "locked"), 0);
  try {
    const p = await readProject(f);
    // (the rest read: the walk never stopped, nor hung on the FIFO)
    assert.deepEqual(Object.keys(p.files).sort(), ["chap/one.tex", "main.tex", "part.tex"]);
    assert.deepEqual(p.binaries, ["fig.png"]);
    const why = Object.fromEntries(p.skipped.map((s) => [s.path, s.why]));
    assert.match(why["archive/stale.tex"], /^ENOENT/);
    assert.match(why["gone"], /^ENOENT/);
    assert.match(why["loop-a.tex"], /^ELOOP/);
    assert.match(why["loop-b.tex"], /^ELOOP/);
    assert.match(why["self"], /^ELOOP/);
    assert.match(why["pipe.tex"], /not a file/);
    assert.match(why["sock.tex"], /not a file/);
    if (permsBind) {
      assert.match(why["locked"], /^EACCES/);
      assert.match(why["locked.tex"], /^EACCES/);
    }
    assert.ok(p.skipped.every((s) => !s.failure), "each the entry's, none the machine's");
    // (named once, in one line)
    const line = skippedLine(p.skipped)!;
    assert.match(line, /^skipped, can't be read: /);
    assert.equal(line.split("archive/stale.tex").length, 2);
  } finally {
    sock.close();
    done(f);
  }
});

test("the walk follows links as TeX does: a symlinked main file, a main file in a symlinked folder, a link out of the folder; a link back up is a loop, walked once", { skip: !posix }, async () => {
  const f = project();
  const out = mkdtempSync(join(tmpdir(), "phitex-outside-"));
  writeFileSync(join(out, "far.tex"), "far");
  mkdirSync(join(f, "real"));
  writeFileSync(join(f, "real/paper.tex"), "\\documentclass{article}");
  symlinkSync("real", join(f, "linked"));
  symlinkSync("main.tex", join(f, "linkmain.tex"));
  symlinkSync(out, join(f, "outside"));
  symlinkSync("..", join(f, "chap/up"));
  try {
    const w = await walkProject(f);
    const rel = w.paths.map((p) => relPath(f, p)).sort();
    assert.deepEqual(rel, ["chap/one.tex", "fig.png", "linked/paper.tex", "linkmain.tex", "main.tex", "outside/far.tex", "part.tex", "real/paper.tex"]);
    assert.deepEqual(w.skipped, []);
    assert.equal(w.links.get("linked"), join(f, "real"));
    assert.equal(w.links.get("outside"), out);
    const p = await readWalked(f, w);
    assert.equal(p.files["linked/paper.tex"], "\\documentclass{article}");
    assert.equal(p.files["outside/far.tex"], "far");
    assert.equal(findMain(p.files, "linked/paper.tex"), "linked/paper.tex");
  } finally {
    done(f);
    rmSync(out, { recursive: true, force: true });
  }
});

test("a file deleted between the listing and its read, and a folder deleted before it is walked: skipped and named, the rest read", async () => {
  const f = project();
  try {
    const w = await walkProject(f);
    unlinkSync(join(f, "part.tex"));
    const p = await readWalked(f, w);
    assert.deepEqual(Object.keys(p.files).sort(), ["chap/one.tex", "main.tex"]);
    assert.deepEqual(p.skipped.map((s) => s.path), ["part.tex"]);
    assert.match(p.skipped[0].why, /^ENOENT/);
    const gone = await walkProject(join(f, "chap-gone"), f);
    assert.deepEqual(gone.paths, []);
    assert.deepEqual(gone.skipped.map((s) => s.path), ["chap-gone"]);
  } finally {
    done(f);
  }
});

test("names of 255 bytes, in Unicode, with spaces and #, and one not UTF-8: read, or skipped and named, never a stop", { skip: !posix }, async () => {
  const f = project();
  const long = "l".repeat(251) + ".tex";
  writeFileSync(join(f, long), "long");
  mkdirSync(join(f, "thèse #1 ü"));
  writeFileSync(join(f, "thèse #1 ü", "chapitre 2#.tex"), "ü");
  // (a name not UTF-8: Node lists it with U+FFFD, a name that is not on disk)
  const bad = Buffer.concat([Buffer.from(join(f, "bad-")), Buffer.from([0xff, 0xfe]), Buffer.from(".tex")]);
  writeFileSync(bad, "bad");
  try {
    const p = await readProject(f);
    assert.equal(p.files[long], "long");
    assert.equal(p.files["thèse #1 ü/chapitre 2#.tex"], "ü");
    assert.equal(p.files["main.tex"] !== undefined, true);
    const named = p.skipped.map((s) => s.path);
    assert.ok(named.length <= 1 && named.every((n) => n.startsWith("bad-")), `only the name not UTF-8 skipped: ${named}`);
  } finally {
    done(f);
  }
});

test("the rule: the entry's errors are named, the machine's are failures", () => {
  for (const code of ["ENOENT", "ELOOP", "EACCES", "EPERM", "ENAMETOOLONG", "ENOTDIR", "EISDIR", "ENXIO", "EBUSY"]) assert.equal(skippedFor("x", { code }).failure, undefined, code);
  for (const code of ["EIO", "EMFILE", "ENFILE", "ENOMEM"]) assert.equal(skippedFor("x", { code }).failure, true, code);
  assert.equal(skippedLine([]), null);
  const many = Array.from({ length: 12 }, (_, k) => ({ path: `f${k}.tex`, why: "ENOENT" }));
  assert.match(skippedLine(many)!, / and 2 more$/);
});

function syncOn(f: string, given: Record<string, string>, links: Map<string, string>, binaries: string[] = []) {
  const log: string[] = [];
  const sync = new DiskSync({
    folder: f,
    main: "main.tex",
    given,
    binaries: new Binaries(f, binaries),
    links,
    held: () => undefined,
    quiet: 10,
    sink: {
      give: (rel, b) => log.push(`give ${rel} ${b ? new TextDecoder().decode(b) : "null"}`),
      declare: (rel) => log.push(`declare ${rel}`),
      setMain: (t) => log.push(`main ${t}`),
      changed: (files) => log.push(`changed ${files.slice().sort().join(" ")}`),
    },
    log: (s) => log.push(s),
  });
  return { log, sync };
}

test("a link that goes dangling while the preview runs, then leads somewhere again: given as gone, then its new bytes, each one build", { skip: !posix }, async () => {
  const f = project();
  writeFileSync(join(f, "target.tex"), "one");
  symlinkSync("target.tex", join(f, "lnk.tex"));
  try {
    const w = await walkProject(f);
    const p = await readWalked(f, w);
    const { log, sync } = syncOn(f, { ...p.files }, w.links);
    // (the watcher hears the target, not the link)
    unlinkSync(join(f, "target.tex"));
    sync.touched(join(f, "target.tex"));
    await sync.flush();
    assert.ok(log.includes("give lnk.tex null"), log.join("\n"));
    assert.ok(log.includes("give target.tex null"), log.join("\n"));
    log.length = 0;
    writeFileSync(join(f, "target.tex"), "two");
    sync.touched(join(f, "target.tex"));
    await sync.flush();
    assert.ok(log.includes("give lnk.tex two"), log.join("\n"));
    assert.equal(log.at(-1), "changed lnk.tex target.tex");
    sync.dispose();
  } finally {
    done(f);
  }
});

test("DiskSync: a file that becomes unreadable is given as gone and said why; a FIFO made is never read (no hang); a folder made unreadable gives its files as gone", { skip: !posix }, async () => {
  const f = project();
  try {
    const p = await readProject(f);
    const { log, sync } = syncOn(f, p.files, new Map(), p.binaries);
    execFileSync("mkfifo", [join(f, "new.tex")]);
    sync.touched(join(f, "new.tex"));
    await sync.flush();
    assert.ok(log.some((l) => /new\.tex \(skipped, can't be read: not a file/.test(l)), log.join("\n"));
    if (permsBind) {
      log.length = 0;
      chmodSync(join(f, "part.tex"), 0);
      sync.touched(join(f, "part.tex"));
      await sync.flush();
      assert.ok(log.includes("give part.tex null"), log.join("\n"));
      assert.ok(log.some((l) => /part\.tex \(skipped, can't be read: EACCES/.test(l)), log.join("\n"));
      chmodSync(join(f, "part.tex"), 0o644);
      log.length = 0;
      chmodSync(join(f, "chap"), 0);
      sync.touched(join(f, "chap"));
      await sync.flush();
      chmodSync(join(f, "chap"), 0o755);
      assert.ok(log.includes("give chap/one.tex null"), log.join("\n"));
    }
    sync.dispose();
  } finally {
    done(f);
  }
});

/** A stored ZIP of `entries`: each a name, its bytes, and its Unix mode (0: none, made on DOS). */
function zip(entries: [string, Uint8Array, number][], damaged: string[] = []): ArrayBuffer {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let at = 0;
  for (const [name, data, mode] of entries) {
    const n = enc.encode(name);
    const method = damaged.includes(name) ? 8 : 0;
    const body = damaged.includes(name) ? new Uint8Array([0xff, 0xff, 0xff, 0xff]) : data;
    const local = new Uint8Array(30 + n.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(8, method, true);
    l.setUint32(18, body.length, true);
    l.setUint32(22, data.length, true);
    l.setUint16(26, n.length, true);
    local.set(n, 30);
    const c = new Uint8Array(46 + n.length);
    const d = new DataView(c.buffer);
    d.setUint32(0, 0x02014b50, true);
    d.setUint8(5, mode ? 3 : 0);
    d.setUint16(10, method, true);
    d.setUint32(20, body.length, true);
    d.setUint32(24, data.length, true);
    d.setUint16(28, n.length, true);
    d.setUint32(38, (mode << 16) >>> 0, true);
    d.setUint32(42, at, true);
    c.set(n, 46);
    parts.push(local, body);
    central.push(c);
    at += local.length + body.length;
  }
  const size = central.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, entries.length, true);
  e.setUint16(10, entries.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, at, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
  let k = 0;
  for (const p of all) (out.set(p, k), (k += p.length));
  return out.buffer;
}

test("a ZIP's entries that can't be read (a link, a FIFO, a damaged one, text not UTF-8) are skipped and named; the rest read (the web demo's upload, Overleaf's download)", async () => {
  const t = (s: string) => new TextEncoder().encode(s);
  const z = zip(
    [
      ["main.tex", t("\\documentclass{article}"), 0o100644],
      ["archive/stale.tex", t("../missing.tex"), 0o120777],
      ["pipe.tex", new Uint8Array(), 0o010644],
      ["broken.tex", t("x"), 0o100644],
      ["latin1.tex", new Uint8Array([0xe9]), 0],
      ["fig.png", t("png"), 0],
      ["thèse #1/ch 2.tex", t("ü"), 0o100644],
    ],
    ["broken.tex"],
  );
  const r = await readZip(z);
  assert.deepEqual(Object.keys(r.files).sort(), ["main.tex", "thèse #1/ch 2.tex"]);
  assert.deepEqual(Object.keys(r.binaries), ["fig.png"]);
  assert.deepEqual(
    r.skipped.map((s) => `${s.path}: ${s.why}`),
    ["archive/stale.tex: a link", "pipe.tex: not a file", "broken.tex: damaged", "latin1.tex: not UTF-8 text"],
  );
});

test("% !TEX root in the editor's file names the main file, from that file's folder; a Windows path in it too; none above the folder", () => {
  const files = {
    "notes/paper-a/main.tex": "\\documentclass{article}",
    "notes/paper-a/chapters/intro.tex": "% !TEX root = ../main.tex\n\\section{Intro}",
    "notes/paper-b/main.tex": "\\documentclass{article}",
    "notes/paper-b/sec.tex": "%!TeX root=..\\paper-b\\main\n",
    "stray.tex": "% !TEX root = ../../outside.tex\n",
    "sub/standalone.tex": "% !TEX root = ../notes/paper-b/main.tex\n\\documentclass{standalone}",
  };
  assert.equal(texRoot("notes/paper-a/chapters/intro.tex", files["notes/paper-a/chapters/intro.tex"]), "notes/paper-a/main.tex");
  assert.equal(findMain(files, "notes/paper-a/chapters/intro.tex"), "notes/paper-a/main.tex");
  assert.equal(findMain(files, "notes/paper-b/sec.tex"), "notes/paper-b/main.tex");
  assert.equal(texRoot("stray.tex", files["stray.tex"]), null);
  assert.equal(findMain(files, "sub/standalone.tex"), "notes/paper-b/main.tex");
  // (no comment: the editor's own document, else the nearest the root)
  assert.equal(findMain(files, "notes/paper-b/main.tex"), "notes/paper-b/main.tex");
});

test("paths as VS Code gives them: Windows' backslashes and drive letters, WSL's /mnt/c, a folder's trailing slash", () => {
  assert.equal(relPath("C:\\Users\\me\\ws", "C:\\Users\\me\\ws\\notes\\paper-a\\main.tex"), "notes/paper-a/main.tex");
  assert.equal(relPath("c:\\ws\\", "c:\\ws\\a b#\\x.tex"), "a b#/x.tex");
  assert.equal(relPath("/mnt/c/Users/me/ws", "/mnt/c/Users/me/ws/notes/paper-a/format.sty"), "notes/paper-a/format.sty");
  assert.equal(relPath("/mnt/c/ws", "/mnt/c/ws2/x.tex"), null);
});

test("a watch's preview names its files from where phitex watch runs: the main file's folder, or the folder with a phitex.toml", () => {
  assert.equal(watchRoot("/ws", "notes/paper-a/main.tex", false), "/ws/notes/paper-a");
  assert.equal(watchRoot("/ws/", "notes/paper-a/main.tex", false), "/ws/notes/paper-a");
  assert.equal(watchRoot("/ws", "main.tex", false), "/ws");
  assert.equal(watchRoot("/ws", "notes/paper-a/main.tex", true), "/ws");
  assert.equal(watchRoot("C:\\ws", "a/b.tex", false), "C:\\ws/a");
});

test("whether the folder's file system finds a name in another case: probed with the main file's name swapped", () => {
  const f = project();
  try {
    const folds = (() => {
      writeFileSync(join(f, "probe"), "x");
      try {
        return execFileSync("ls", [join(f, "PROBE")], { stdio: "pipe" }).length > 0;
      } catch {
        return false;
      }
    })();
    assert.equal(caseInsensitive(f, "main.tex"), folds);
    // (two files whose names differ in case only: a case-sensitive one's, two files)
    if (!folds) {
      writeFileSync(join(f, "MAIN.TEX"), "other");
      assert.equal(caseInsensitive(f, "main.tex"), false);
    }
    // (no letters: the system's default)
    assert.equal(caseInsensitive(f, "1", "darwin"), true);
    assert.equal(caseInsensitive(f, "1", "linux"), false);
  } finally {
    done(f);
  }
});

test("several documents and no plain main file: the writer is asked, the paper inputting its sections offered first (a note, a scratch file and a ledger after it)", () => {
  const files = {
    "change_note.tex": "\\documentclass{article}\nA note to the co-authors.",
    "figures_scratchpad.tex": "\\documentclass{standalone}\n\\begin{tikzpicture}\\end{tikzpicture}",
    "grail.tex": "\\documentclass{acmart}\n\\input{related_work}\n\\input{evaluation.tex}\n% \\input{old_section3}\n\\include{appendix}",
    "related_work.tex": "\\section{Related}",
    "evaluation.tex": "\\section{Evaluation}",
    "appendix.tex": "\\section{Appendix}",
    "old_section3.tex": "\\section{Old}",
    "TODO_LEDGER.tex": "\\documentclass{article}\n\\input{nosuchfile}",
  };
  // (none open: asked, the paper first)
  assert.deepEqual(mainChoice(files), { all: ["grail.tex", "change_note.tex", "figures_scratchpad.tex", "TODO_LEDGER.tex"] });
  // (a section open, no % !TEX root: still asked)
  assert.equal(mainChoice(files, "evaluation.tex")?.main, undefined);
  // (a document open is not taken for the main file for its \documentclass: still asked; a % !TEX root: that, plainly)
  assert.deepEqual(mainChoice(files, "change_note.tex"), { all: ["grail.tex", "change_note.tex", "figures_scratchpad.tex", "TODO_LEDGER.tex"] });
  assert.equal(mainChoice({ ...files, "evaluation.tex": "% !TEX root = grail.tex\n\\section{Evaluation}" }, "evaluation.tex")?.why, "root");
  // (one document only: it, plainly; none: null)
  assert.deepEqual(mainChoice({ "a.tex": "\\documentclass{article}", "b.tex": "\\section{B}" }), { main: "a.tex", why: "only", all: ["a.tex"] });
  assert.equal(mainChoice({ "b.tex": "\\section{B}" }), null);
});
