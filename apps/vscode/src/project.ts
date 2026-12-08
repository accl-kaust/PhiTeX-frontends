// The builtin engine's project on disk: which of a folder's files the core
// is given (walk, projectFile), and DiskSync, which keeps them given as the
// disk changes after the preview opened: an image saved over, a .bib or an
// \input file edited outside VS Code, a file added or removed. The core
// holds the files it was given (Core.provide) until they are withdrawn
// (Core.withdraw: the name looked up as never given, Shelf's copy found
// again), and the viewer's `changed` names those to read again (PhiTeX's
// spec-editor-protocol §3.1, §4), as `phitex watch` reads what changed on
// disk. No vscode import: the extension feeds it its FileSystemWatcher's
// events, a test node's.

import { readdir, readFile, readlink, realpath, stat } from "node:fs/promises";
import { closeSync, constants, fstatSync, openSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { relPath } from "./changes.ts";
import { skippedFor, type Skipped } from "../../../common/src/entries.ts";

/** The project's text files (what the core reads as source), and the binary ones it is given apart. */
export const TEXT = /\.(tex|sty|cls|bib|bst|cfg|def|clo|fd|ltx|bbx|cbx|lbx|dtx|ins|txt|csv|dat|tikz|pgf|bbl)$/i;
/** (fonts too: xelatex finds the project's own first, kpathsea's "." before TeX Live, so its copy wins over Shelf's of the same name) */
export const BINARY = /\.(png|jpe?g|pdf|eps|gif|otf|ttf|ttc|pfb|pfa|afm|tfm|vf)$/i;
/** Folders never read (VCS, build output, dependencies). */
const SKIP = new Set([".git", "node_modules", ".vscode", "out", "build", ".phitex-diff"]);
/** The most files read from a folder (a project, not a home directory). */
const MAX_FILES = 4000;

/**
 * What a walk of a folder found: the project's files (absolute paths),
 * the entries that can't be read (common/src/entries.ts's rule: skipped,
 * named once by the caller, the rest walked), and the folder's links (a
 * link's path from the folder, and the absolute path it leads to): a
 * change where a link leads is a change of the link's file (DiskSync).
 */
export interface Walked {
  paths: string[];
  skipped: Skipped[];
  links: Map<string, string>;
}

/**
 * The project's files under `dir`, as TeX run there reads them: a link
 * followed, to a file or a folder, inside the folder or out of it (a
 * folder reached by two names has its files under both, as TeX finds
 * them by either); a link back to a folder it is in, not again (a loop).
 * What can't be read is skipped, each said in `skipped`: a link that
 * leads nowhere or round a loop, a folder or file gone between the
 * listing and its read, one whose permission is denied, a FIFO, socket or
 * device with a project file's name (whose read would wait for ever).
 * `root`: the folder names are from (`dir` itself by default).
 */
export async function walkProject(dir: string, root = dir): Promise<Walked> {
  const out: Walked = { paths: [], skipped: [], links: new Map() };
  await walkInto(dir, root, out, new Set());
  return out;
}

/** The project's files under `dir`, absolute (walkProject's, what it skipped left out). */
export async function walk(dir: string): Promise<string[]> {
  return (await walkProject(dir)).paths;
}

async function walkInto(dir: string, root: string, out: Walked, above: Set<string>): Promise<void> {
  const rel = (p: string) => relPath(root, p) ?? p;
  let real: string;
  let entries: import("node:fs").Dirent[];
  try {
    real = await realpath(dir);
    entries = await readdir(dir, { withFileTypes: true });
  } catch (e) {
    out.skipped.push(skippedFor(rel(dir), e));
    return;
  }
  // (a folder it is already in, reached again by a link: a loop)
  if (above.has(real)) return;
  const inside = new Set(above).add(real);
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of entries) {
    if (out.paths.length >= MAX_FILES) break;
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    let folder = e.isDirectory();
    let file = e.isFile();
    if (e.isSymbolicLink()) {
      try {
        out.links.set(rel(p), resolve(dirname(p), await readlink(p)));
      } catch {
        // (gone already: said below)
      }
      try {
        const s = await stat(p);
        folder = s.isDirectory();
        file = s.isFile();
      } catch (err) {
        out.skipped.push(skippedFor(rel(p), err));
        continue;
      }
    }
    if (folder) {
      if (!e.name.startsWith(".")) await walkInto(p, root, out, inside);
    } else if (TEXT.test(e.name) || BINARY.test(e.name)) {
      if (file) out.paths.push(p);
      else out.skipped.push({ path: rel(p), why: "not a file (a FIFO, a socket or a device)" });
    }
  }
}

export interface ProjectListing {
  names: string[];
  files: Record<string, string>;
  binaries: Record<string, Uint8Array>;
  skipped: Skipped[];
  links: Map<string, string>;
}

/**
 * The project's files under `folder` read (those `only` matches, all by
 * default), by path from it: the text files as text, the rest as bytes;
 * what the walk and the reads could not read in `skipped` (a file gone
 * between the two, its permission denied), the rest read all the same.
 */
export async function readProject(folder: string, only?: RegExp): Promise<ProjectListing> {
  return readWalked(folder, await walkProject(folder), only);
}

/** The files walk `w` of `folder` found, read as readProject reads them (one gone since the walk: skipped). */
export async function readWalked(folder: string, w: Walked, only?: RegExp): Promise<ProjectListing> {
  const files: Record<string, string> = {};
  const binaries: Record<string, Uint8Array> = {};
  const skipped = [...w.skipped];
  const names: string[] = [];
  for (const p of w.paths) {
    const r = relPath(folder, p);
    if (!r) continue;
    names.push(r);
    if (only && !only.test(r)) continue;
    try {
      if (BINARY.test(p)) binaries[r] = new Uint8Array(await readFile(p));
      else files[r] = await readFile(p, "utf8");
    } catch (e) {
      skipped.push(skippedFor(r, e));
    }
  }
  return { names, files, binaries, skipped, links: w.links };
}

/**
 * Whether the folder's file system finds a name in another case (macOS's
 * and Windows's by default, a case-sensitive volume not): its file `rel`
 * looked for with its letters' case swapped, the same file. A name with
 * no letters: the system's default.
 */
export function caseInsensitive(folder: string, rel: string, platform: string = process.platform): boolean {
  const swapped = rel.replace(/\p{L}/gu, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
  if (swapped === rel) return platform === "win32" || platform === "darwin";
  try {
    const [a, b] = [statSync(join(folder, rel)), statSync(join(folder, swapped))];
    return a.ino === b.ino && a.dev === b.dev;
  } catch {
    return false;
  }
}

/** Whether `rel` (a path from the folder, "/"-separated) is in a folder walk() reads. */
function readFolder(rel: string): boolean {
  const dirs = rel.split("/").slice(0, -1);
  return !dirs.some((d) => d.startsWith(".") || SKIP.has(d));
}

/** Whether `rel` is a file of the project, as walk() takes them. */
export function projectFile(rel: string): boolean {
  const name = rel.split("/").pop() ?? "";
  return readFolder(rel) && !SKIP.has(name) && (TEXT.test(name) || BINARY.test(name));
}

/** The PDF of `main`'s job, beside it (Save PDF's default, a pdflatex run's): its output, never its input. */
export const jobPdf = (main: string) => main.replace(/\.tex$/i, "") + ".pdf";

/**
 * How the editor holds a file: "synced", a buffer the core has (the language
 * client's didOpen, its changes sent as typed: the buffer is the core's
 * text, the disk's the host's under it, read when the buffer closes);
 * "unsaved", a buffer with changes the core never hears (a language the
 * client does not sync): the buffer wins, the disk's ignored; none: the
 * disk's is the file.
 */
export type Held = "synced" | "unsaved" | undefined;

/** What CoreFiles tells a core (common/src/wasm/core.ts's Core). */
export interface FileCore {
  provide(name: string, f: { path: string; bytes: Uint8Array }): unknown;
  declare(name: string, read: WorkspaceFiles["read"]): void;
  withdraw(name: string): void;
}

/**
 * The files a core was given (Core.provide), by name: it keeps them across
 * its documents, so a preview opened again (Restart, another folder)
 * withdraws those no longer in its project, else a file removed, or another
 * folder's, was still found. A file removed is withdrawn, never given as
 * absent: absent is "nowhere", and a project's copy of a distribution's
 * file (a local llncs.cls) deleted must find the distribution's again.
 */
export class CoreFiles {
  private names = new Set<string>();
  private core: FileCore;
  constructor(core: FileCore) {
    this.core = core;
  }

  /** A document opened with these files (the open gives its texts itself, the binaries are given here): the rest the core has, withdrawn. */
  open(texts: string[], binaries: Record<string, Uint8Array>): void {
    const now = new Set([...texts, ...Object.keys(binaries)]);
    for (const n of this.names) if (!now.has(n)) this.core.withdraw(n);
    for (const [n, bytes] of Object.entries(binaries)) this.core.provide(n, { path: "./" + n, bytes });
    this.names = now;
  }

  /** Replace the previous workspace, including files with the same names. */
  openWorkspace(main: string, workspace: WorkspaceFiles): void {
    this.open([], {});
    this.names.add(main);
    for (const name of workspace.names) this.declare(name, workspace);
  }

  declare(name: string, workspace: WorkspaceFiles): void {
    this.core.declare(name, workspace.read);
    this.names.add(name);
  }

  /** File `rel`'s bytes now (null: gone, withdrawn). */
  give(rel: string, bytes: Uint8Array | null): void {
    if (bytes) {
      this.core.provide(rel, { path: "./" + rel, bytes });
      this.names.add(rel);
    } else {
      this.core.withdraw(rel);
      this.names.delete(rel);
    }
  }
}

/** Only paths discovered in the workspace can be requested by the core. */
export class WorkspaceFiles {
  readonly names: Set<string>;
  readonly digests = new Map<string, string>();
  private folder: string;
  private buffer: (rel: string) => string | undefined;
  private log: (s: string) => void;

  constructor(folder: string, names: string[], main: string, buffer: (rel: string) => string | undefined, log: (s: string) => void) {
    this.folder = folder;
    this.names = new Set(names);
    this.names.delete(main);
    this.names.delete(jobPdf(main));
    this.buffer = buffer;
    this.log = log;
  }

  read = (rel: string): Uint8Array | null => {
    const bytes = this.contents(rel);
    if (bytes) this.digests.set(rel, digest(bytes));
    return bytes;
  };

  // A compare has its own core. Its reads must not acknowledge a disk
  // change before the preview has seen it.
  contents = (rel: string): Uint8Array | null => {
    if (!this.names.has(rel)) return null;
    let fd: number | undefined;
    try {
      const text = TEXT.test(rel) ? this.buffer(rel) : undefined;
      let bytes: Uint8Array;
      if (text !== undefined) bytes = new TextEncoder().encode(text);
      else {
        // A file can have become a FIFO since the directory listing.
        fd = openSync(join(this.folder, rel), constants.O_RDONLY | constants.O_NONBLOCK);
        if (!fstatSync(fd).isFile()) return null;
        bytes = readFileSync(fd);
      }
      return bytes;
    } catch (e) {
      this.log(`disk: ${rel}: ${skippedFor(rel, e).why}`);
      return null;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  };
}

/** What the core is told of the disk. */
export interface DiskSink {
  /** File `rel` (not the main) has these bytes now; null: it is gone. */
  give(rel: string, bytes: Uint8Array | null): void;
  /** The main file's text on disk now (the session's text, not a file it is given). */
  setMain(text: string): void;
  /** A build of what was given: these files read again, nothing else checked (the viewer's `{op: "changed", files}`). */
  changed(files: string[]): void;
}

export interface DiskSyncOptions {
  folder: string;
  main: string;
  /** The files the core was given at the open, by path from the folder (their bytes, the main's text among them). */
  given: Record<string, Uint8Array | string>;
  workspace?: { files: WorkspaceFiles; declare(rel: string): void };
  held(rel: string): Held;
  sink: DiskSink;
  /** The folder's links (walkProject's): a change where one leads is the link's file's. */
  links?: Map<string, string>;
  /** How long a burst of events is waited out (an atomic save's create, rename and delete; FSEvents' coalescing), in ms. */
  quiet?: number;
  log?(s: string): void;
}

const digest = (b: Uint8Array | string) => createHash("sha1").update(b).digest("hex");

/**
 * The folder's changes on disk given to the core: `touched(path)` for each
 * event (a create, change or delete of a file or a folder), and, once
 * they've been quiet for `quiet` ms, each path read as it is now: its bytes
 * given (`give`), or its removal, the main file's text set (`setMain`), and
 * one build of those files (`changed`). A folder's event stands for every file under it. A file
 * whose bytes are the ones last given is not given again (a save of the
 * same bytes, a touch); the job's own PDF never; an unsaved buffer's file
 * not at all. A synced buffer's file is given, but asks no build: the
 * buffer is what the core builds, the language client's.
 */
export class DiskSync {
  private o: DiskSyncOptions;
  /** The digest of what the core was last given of each file. */
  private known = new Map<string, string>();
  private pending = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The flush running (the next waits for it: the disk read in order). */
  private running: Promise<void> = Promise.resolve();
  private disposed = false;
  /** The folder's links, by path from it, and where each leads (absolute). */
  private links: Map<string, string>;
  /** The paths said to be unreadable and never given (said once). */
  private named = new Set<string>();

  constructor(o: DiskSyncOptions) {
    this.o = o;
    if (o.workspace) this.known = o.workspace.files.digests;
    this.links = new Map(o.links ?? []);
    for (const [rel, b] of Object.entries(o.given)) this.known.set(rel, digest(b));
  }

  /** An event of the watcher's at `path` (absolute). */
  touched(path: string): void {
    if (this.disposed) return;
    // (where a link leads: the link's file changed too, as TeX reads it through
    // the link; a link that led nowhere and leads somewhere again, read again)
    const p = path.replace(/\\/g, "/");
    for (const [link, to] of this.links) {
      const t = to.replace(/\\/g, "/");
      if (p === t) this.touch(link);
      else if (p.startsWith(t + "/")) this.touch(link + p.slice(t.length));
      else if (t.startsWith(p + "/")) this.touch(link);
    }
    const rel = relPath(this.o.folder, path);
    if (rel !== null) this.touch(rel);
  }

  private touch(rel: string): void {
    if (!readFolder(rel) || SKIP.has(rel.split("/").pop() ?? "")) return;
    this.pending.add(rel);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.o.quiet ?? 150);
  }

  /** The changes waiting given now; resolved when they (and any flush before) are. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const paths = [...this.pending];
    this.pending.clear();
    this.running = this.running.then(() => this.apply(paths)).catch((e) => this.o.log?.(`disk: ${e}`));
    return this.running;
  }

  /**
   * Every file of the folder read again now (a clean rebuild: what changed on
   * disk unseen, an event lost while the machine slept, given before it
   * builds); resolved when they are given.
   */
  async rescan(): Promise<void> {
    // (the files there now, and those given before, a removed one among them)
    const w = await walkProject(this.o.folder);
    for (const [k, v] of w.links) this.links.set(k, v);
    for (const p of w.paths) this.touched(p);
    for (const s of w.skipped) this.touched(join(this.o.folder, s.path));
    for (const rel of this.o.workspace?.files.names ?? []) this.touched(join(this.o.folder, rel));
    for (const rel of this.known.keys()) this.touched(join(this.o.folder, rel));
    return this.flush();
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
    this.pending.clear();
  }

  private async apply(paths: string[]): Promise<void> {
    const { folder, main, held, sink } = this.o;
    // (each path as it is now: a file, a folder's files, or gone with what was under it)
    const now = new Set<string>();
    const removed = new Set<string>();
    const workspace = this.o.workspace;
    // (what can't be read: given as gone, said with why)
    const why = new Map<string, string>();
    for (const rel of paths) {
      const at = join(folder, rel);
      let s: Awaited<ReturnType<typeof stat>> | null = null;
      try {
        s = await stat(at);
      } catch (e) {
        const k = skippedFor(rel, e);
        if (!/^ENOENT/.test(k.why)) why.set(rel, k.why);
      }
      // (a folder walk() would not enter: none of its files)
      if (s?.isDirectory()) {
        if (!rel.split("/").pop()?.startsWith(".")) {
          const w = await walkProject(at, folder);
          for (const [k, v] of w.links) this.links.set(k, v);
          for (const p of w.paths) now.add(relPath(folder, p) ?? "");
          // (an entry below it that can't be read: gone, with what was given under it)
          for (const k of w.skipped) {
            why.set(k.path, k.why);
            now.add(k.path);
            for (const g of this.known.keys()) if (g.startsWith(k.path + "/")) (why.set(g, k.why), now.add(g));
          }
        }
      } else if (s?.isFile()) now.add(rel);
      else if (s) (why.set(rel, "not a file (a FIFO, a socket or a device)"), now.add(rel));
      // (gone, a link now leading nowhere among them: what was under it too)
      else for (const k of new Set([...this.known.keys(), ...(workspace?.files.names ?? [])])) {
        if (k === rel || k.startsWith(rel + "/")) {
          now.add(k);
          removed.add(k);
        }
      }
    }
    const build: string[] = [];
    const said: string[] = [];
    for (const rel of now) {
      if (this.disposed) return;
      if (!rel || !projectFile(rel) || rel === jobPdf(main)) continue;
      const h = held(rel);
      if (h === "unsaved") continue;
      if (workspace && rel !== main) {
        if (removed.has(rel) || why.has(rel)) {
          if (workspace.files.names.delete(rel)) {
            this.known.delete(rel);
            sink.give(rel, null);
            if (!h) build.push(rel);
          }
          continue;
        }
        if (!workspace.files.names.has(rel)) {
          workspace.files.names.add(rel);
          workspace.declare(rel);
          if (!h) build.push(rel);
          continue;
        }
        if (!this.known.has(rel)) continue;
      }
      const bytes = why.has(rel)
        ? null
        : await readFile(join(folder, rel)).then(
            (b) => new Uint8Array(b),
            (e) => {
              const k = skippedFor(rel, e);
              if (!/^ENOENT/.test(k.why)) why.set(rel, k.why);
              return null;
            },
          );
      const was = this.known.get(rel);
      // (one that can't be read and was never given: said once, nothing given)
      if (!bytes && was === undefined && why.has(rel) && !this.named.has(rel)) (this.named.add(rel), said.push(`${rel} (skipped, can't be read: ${why.get(rel)})`));
      if (bytes) this.named.delete(rel);
      if (bytes ? was === digest(bytes) : was === undefined) continue;
      if (bytes) this.known.set(rel, digest(bytes));
      else {
        this.known.delete(rel);
        workspace?.files.names.delete(rel);
      }
      if (this.disposed) return;
      said.push(`${rel}${bytes ? "" : why.has(rel) ? ` (skipped, can't be read: ${why.get(rel)})` : " (removed)"}${h ? " (the editor's buffer builds)" : ""}`);
      if (rel === main) {
        // (a main file removed: its last text stands, as the watch's)
        if (bytes && !h) sink.setMain(new TextDecoder().decode(bytes));
        continue;
      }
      sink.give(rel, bytes);
      if (!h) build.push(rel);
    }
    if (said.length) this.o.log?.(`disk: ${said.join(", ")}`);
    if (build.length && !this.disposed) sink.changed(build);
  }
}
