// VS Code's builtin engine and the disk (apps/vscode/src/project.ts,
// DiskSync): what a folder's changes after the preview opened give the
// core. Driven by the paths a watcher would report; the files are real, in
// a temporary folder. apps/vscode/test/disk.ts runs the same on the core.
// The binary files (figures) are declared to the core, read when its build
// asks (Binaries): a change of one it read is given as a text file's is,
// one it never read is not read at all.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Binaries, CoreFiles, DiskSync, jobPdf, projectFile, type Held } from "../../apps/vscode/src/project.ts";


function setup(held: Record<string, Held> = {}, quiet = 20) {
  const folder = mkdtempSync(join(tmpdir(), "phitex-disk-"));
  const files: Record<string, string | Uint8Array> = {
    "main.tex": "\\documentclass{article}\\begin{document}\\input{part}\\includegraphics{fig}\\end{document}",
    "part.tex": "part",
    "refs.bib": "@book{a, title={A}}",
    "chap/one.tex": "one",
  };
  for (const [p, b] of Object.entries({ ...files, "fig.png": "png", "unused.pdf": "pdf" })) {
    mkdirSync(join(folder, p, ".."), { recursive: true });
    writeFileSync(join(folder, p), b);
  }
  const binaries = new Binaries(folder, ["fig.png", "unused.pdf"]);
  const log: string[] = [];
  const sync = new DiskSync({
    folder,
    main: "main.tex",
    given: files,
    binaries,
    held: (rel) => held[rel],
    quiet,
    sink: {
      give: (rel, b) => log.push(`give ${rel} ${b ? new TextDecoder().decode(b) : "null"}`),
      declare: (rel) => log.push(`declare ${rel}`),
      setMain: (t) => log.push(`main ${t}`),
      changed: (files) => log.push(`changed ${files.slice().sort().join(" ")}`),
    },
  });
  const touch = (...ps: string[]) => ps.forEach((p) => sync.touched(join(folder, p)));
  const write = (p: string, b: string) => (mkdirSync(join(folder, p, ".."), { recursive: true }), writeFileSync(join(folder, p), b));
  // (the figure read by the core's build, as its ask reads it)
  const read = () => binaries.serve("fig.png");
  return { folder, sync, log, touch, write, binaries, read, done: () => (sync.dispose(), rmSync(folder, { recursive: true })) };
}

test("an image saved over in place: its new bytes given, one build", async () => {
  const t = setup();
  await t.read();
  t.write("fig.png", "new");
  // (an editor's save: the change heard twice, FSEvents' coalesced or not)
  t.touch("fig.png", "fig.png");
  await t.sync.flush();
  assert.deepEqual(t.log, ["give fig.png new", "changed fig.png"]);
  t.done();
});

test("a binary the build never read, saved over, saved again the same, or touched: nothing read, nothing given, no build", async () => {
  const t = setup();
  t.write("unused.pdf", "a new pdf");
  t.touch("unused.pdf");
  await t.read();
  t.write("fig.png", "png");
  t.touch("fig.png", "fig.png");
  await t.sync.flush();
  assert.deepEqual(t.log, []);
  assert.equal(t.binaries.reads.get("unused.pdf"), undefined);
  // (a clean rebuild's rescan: the same)
  await t.sync.rescan();
  assert.deepEqual(t.log, []);
  assert.equal(t.binaries.reads.get("unused.pdf"), undefined);
  t.done();
});

test("a change heard while the core's read is under way: the read answers the bytes after it", async () => {
  const t = setup();
  const reading = t.read();
  t.write("fig.png", "changed mid-read");
  t.touch("fig.png");
  assert.equal(new TextDecoder().decode((await reading)!), "changed mid-read");
  // (what the core read is the disk's: nothing to give again)
  await t.sync.flush();
  assert.deepEqual(t.log, []);
  t.done();
});

test("an image replaced by a rename (an atomic save): the file given, the temporary one not", async () => {
  const t = setup();
  await t.read();
  t.write("fig.png.tmp~", "renamed");
  t.touch("fig.png.tmp~");
  renameSync(join(t.folder, "fig.png.tmp~"), join(t.folder, "fig.png"));
  t.touch("fig.png.tmp~", "fig.png");
  await t.sync.flush();
  assert.deepEqual(t.log, ["give fig.png renamed", "changed fig.png"]);
  t.done();
});

test("a burst of events waits for the quiet, then builds once", async () => {
  const t = setup({}, 40);
  await t.read();
  t.write("refs.bib", "@book{a, title={B}}");
  t.touch("refs.bib");
  t.write("part.tex", "part two");
  t.touch("part.tex");
  t.write("fig.png", "x");
  t.touch("fig.png", "refs.bib");
  assert.deepEqual(t.log, []);
  // (the quiet over, its one flush started by itself: waited for to its end, a figure's read among it)
  await new Promise((r) => setTimeout(r, 120));
  await t.sync.flush();
  assert.deepEqual(t.log.slice().sort(), ["changed fig.png part.tex refs.bib", "give fig.png x", "give part.tex part two", "give refs.bib @book{a, title={B}}"]);
  assert.equal(t.log.at(-1), "changed fig.png part.tex refs.bib");
  t.done();
});

test("the same bytes saved again: nothing given, no build", async () => {
  const t = setup();
  t.write("part.tex", "part");
  t.touch("part.tex");
  await t.sync.flush();
  assert.deepEqual(t.log, []);
  t.done();
});

test("a file removed, then made again; a folder removed, and one moved in", async () => {
  const t = setup();
  rmSync(join(t.folder, "fig.png"));
  t.touch("fig.png");
  await t.sync.flush();
  assert.deepEqual(t.log.splice(0), ["give fig.png null", "changed fig.png"]);
  // (made again: declared, the build reads it when it asks)
  t.write("fig.png", "back");
  t.touch("fig.png");
  await t.sync.flush();
  assert.deepEqual(t.log.splice(0), ["declare fig.png", "changed fig.png"]);
  // (one never read, removed: withdrawn all the same)
  rmSync(join(t.folder, "unused.pdf"));
  t.touch("unused.pdf");
  await t.sync.flush();
  assert.deepEqual(t.log.splice(0), ["give unused.pdf null", "changed unused.pdf"]);
  // (a folder's delete is one event for its files)
  rmSync(join(t.folder, "chap"), { recursive: true });
  t.touch("chap");
  await t.sync.flush();
  assert.deepEqual(t.log.splice(0), ["give chap/one.tex null", "changed chap/one.tex"]);
  // (and a folder moved in, one event for the folder)
  mkdirSync(join(t.folder, "..", "moved-" + t.folder.split("/").pop()), { recursive: true });
  const elsewhere = join(t.folder, "..", "moved-" + t.folder.split("/").pop());
  writeFileSync(join(elsewhere, "two.tex"), "two");
  writeFileSync(join(elsewhere, "pic.jpg"), "jpg");
  renameSync(elsewhere, join(t.folder, "figs"));
  t.touch("figs");
  await t.sync.flush();
  assert.deepEqual(t.log.splice(0).sort(), ["changed figs/pic.jpg figs/two.tex", "declare figs/pic.jpg", "give figs/two.tex two"]);
  // (that folder removed: its figure withdrawn with its text)
  rmSync(join(t.folder, "figs"), { recursive: true });
  t.touch("figs");
  await t.sync.flush();
  assert.deepEqual(t.log.splice(0).sort(), ["changed figs/pic.jpg figs/two.tex", "give figs/pic.jpg null", "give figs/two.tex null"]);
  t.done();
});

test("a project copy of a distribution file made, then removed: given, then given as gone (CoreFiles withdraws it), each read again", async () => {
  const t = setup();
  t.write("llncs.cls", "% the project's copy");
  t.touch("llncs.cls");
  await t.sync.flush();
  assert.deepEqual(t.log.splice(0), ["give llncs.cls % the project's copy", "changed llncs.cls"]);
  rmSync(join(t.folder, "llncs.cls"));
  t.touch("llncs.cls");
  await t.sync.flush();
  assert.deepEqual(t.log.splice(0), ["give llncs.cls null", "changed llncs.cls"]);
  t.done();
});

test("the main file changed on disk: its text set, no file given", async () => {
  const t = setup();
  t.write("main.tex", "\\documentclass{article}\\begin{document}new\\end{document}");
  t.touch("main.tex");
  await t.sync.flush();
  assert.deepEqual(t.log, ["main \\documentclass{article}\\begin{document}new\\end{document}"]);
  t.done();
});

test("the editor's buffer wins: an unsaved one's file not given; a synced one's given, no build", async () => {
  const t = setup({ "part.tex": "unsaved", "refs.bib": "synced", "main.tex": "synced" });
  t.write("part.tex", "disk");
  t.write("refs.bib", "disk bib");
  t.write("main.tex", "disk main");
  t.touch("part.tex", "refs.bib", "main.tex");
  await t.sync.flush();
  // (the synced one's disk text is what the core reads when its buffer closes)
  assert.deepEqual(t.log, ["give refs.bib disk bib"]);
  t.done();
});

test("outputs and folders the project is not read from: nothing", async () => {
  const t = setup();
  for (const p of ["main.pdf", "main.aux", "main.log", ".git/index", "out/main.pdf", "build/x.png", "node_modules/a/b.tex", ".phitex-diff/main.tex", "notes.md"]) {
    t.write(p, "x");
    t.touch(p);
  }
  await t.sync.flush();
  assert.deepEqual(t.log, []);
  t.done();
});

test("projectFile: what the open's walk reads", () => {
  for (const p of ["main.tex", "a/b/fig.PNG", "refs.bib", "fonts/x.otf", "data/t.csv"]) assert.ok(projectFile(p), p);
  for (const p of ["a.aux", ".git/x.tex", "x/.cache/y.png", "out/a.tex", "node_modules/a.tex", "README.md"]) assert.ok(!projectFile(p), p);
});

test("a core's files across its previews: one removed, and those another open no longer has, withdrawn (never given as absent); the binaries declared at each open, read by its reader", () => {
  const said: string[] = [];
  const read = async () => null;
  const other = async () => null;
  const f = new CoreFiles({
    provide: (n, x) => said.push(`${n} ${new TextDecoder().decode(x.bytes)}`),
    declare: (n, r) => void said.push(`${n} declared${r === other ? " (another reader)" : ""}`),
    withdraw: (n) => void said.push(`${n} withdrawn`),
  });
  f.open(["main.tex", "a.tex"], ["fig.png", "old.png"], read);
  assert.deepEqual(said.splice(0), ["fig.png declared", "old.png declared"]);
  f.give("fig.png", new TextEncoder().encode("3"));
  f.declare("new.pdf");
  f.give("old.png", null);
  assert.deepEqual(said.splice(0), ["fig.png 3", "new.pdf declared", "old.png withdrawn"]);
  // (Restart, the folder as it is now; or another folder's preview: declared again, what the core read of them dropped)
  f.open(["main.tex"], ["fig.png"], other);
  assert.deepEqual(said.splice(0).sort(), ["a.tex withdrawn", "fig.png declared (another reader)", "new.pdf withdrawn"]);
  assert.equal(jobPdf("src/thesis.tex"), "src/thesis.pdf");
});

test("a clean rebuild's rescan: the files changed and removed with no event heard (the machine asleep) given, the rest not", async () => {
  const t = setup();
  await t.read();
  t.write("part.tex", "part, edited while no event came");
  t.write("chap/two.tex", "a new chapter");
  t.write("fig.png", "a figure saved while no event came");
  t.write("new.png", "a figure made");
  rmSync(join(t.folder, "refs.bib"));
  rmSync(join(t.folder, "unused.pdf"));
  await t.sync.rescan();
  assert.deepEqual(t.log.slice().sort(), [
    "changed chap/two.tex fig.png new.png part.tex refs.bib unused.pdf",
    "declare new.png",
    "give chap/two.tex a new chapter",
    "give fig.png a figure saved while no event came",
    "give part.tex part, edited while no event came",
    "give refs.bib null",
    "give unused.pdf null",
  ]);
  // (nothing moved since: a second rescan gives nothing)
  t.log.length = 0;
  await t.sync.rescan();
  assert.deepEqual(t.log, []);
  t.done();
});
