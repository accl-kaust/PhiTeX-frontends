// The project's files read as Overleaf's own editor reads them, not from
// its ZIP export (`/download/zip`), which Overleaf makes slowly for a
// project with figures (an 11 MB one: 7 s to its first byte, stalled after
// 7 MB, whole after 91 s): the file tree from the editor's socket (its
// join's `rootFolder`, kept by hook.ts), each doc's text by its id
// (`/doc/:id/download`), each binary file by its content hash
// (`/blob/:hash?fallback=:id`, as the editor fetches a figure: ms each),
// several at once. A binary file this browser has kept (by its hash, in the
// engine's page: engine.ts) is not fetched at all. Each file is sorted as
// the ZIP's reader sorts it (zip.ts's TEXT, by its name): text, or bytes
// given to the core as they arrive.

import { TEXT } from "./common/zip.ts";
import type { Skipped } from "./common/entries.ts";
import type { PageFetch } from "./history.ts";

/** A folder of Overleaf's file tree (ProjectEditorHandler's model, as the join gives it). */
export interface TreeFolder {
  _id: string;
  name: string;
  docs?: { _id: string; name: string }[];
  fileRefs?: { _id: string; name: string; hash?: string }[];
  folders?: TreeFolder[];
}

/** A file of the tree: its path from the project's root, its id, a doc or not, and its content hash (a binary file's). */
export interface TreeFile {
  path: string;
  id: string;
  doc: boolean;
  hash?: string;
}

/** Every file of the tree (the root folder's own name is no part of a path). */
export function treeFiles(root: TreeFolder): TreeFile[] {
  const out: TreeFile[] = [];
  const walk = (f: TreeFolder, at: string) => {
    for (const d of f.docs ?? []) if (d?._id && d.name) out.push({ path: at + d.name, id: d._id, doc: true });
    for (const r of f.fileRefs ?? []) if (r?._id && r.name) out.push({ path: at + r.name, id: r._id, doc: false, ...(typeof r.hash === "string" && /^[0-9a-f]{40}$/.test(r.hash) ? { hash: r.hash } : {}) });
    for (const c of f.folders ?? []) if (c?.name) walk(c, `${at}${c.name}/`);
  };
  walk(root, "");
  return out;
}

/**
 * The per-file read is not there to use (Overleaf answered a file's
 * request as one it doesn't serve: a 404, its API changed): the project
 * is read from its ZIP instead. Not for a failure of Overleaf's (a 5xx,
 * no answer): that is the caller's `failed`, as the ZIP's.
 */
export class NoFiles extends Error {}

/** What a read found: the text files, the binary files (path → content hash, "" none), what was skipped, and how much came from where. */
export interface FilesRead {
  texts: Record<string, string>;
  binaries: Map<string, string>;
  skipped: Skipped[];
  /** Bytes downloaded, and files: those fetched, and those kept in this browser (not fetched). */
  bytes: number;
  fetched: number;
  kept: number;
  /** Every file's size (texts' in UTF-8), for the debug info's largest. */
  sizes: number[];
}

export interface FilesOptions {
  /** The project's path ("/project/<id>"). */
  base: string;
  fetch: PageFetch;
  tree: TreeFolder;
  /** Which of these binary files the engine has kept, by hash, each given to the core there; their sizes. */
  kept(files: [path: string, hash: string][]): Promise<Map<string, number>>;
  /** A binary file's bytes to the core (and, with its hash, kept for the next read). */
  give(path: string, bytes: Uint8Array, hash?: string): Promise<unknown>;
  /** How far: files done of all, bytes downloaded. */
  progress(done: number, total: number, bytes: number): void;
  /** Overleaf failed to answer (`status`, 0: no answer): the caller's error, a ZIP's too. */
  failed(status: number): Error;
  /** At most this many requests at once. */
  at?: number;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** The project's files, file by file (the module's comment). */
export async function readFiles(o: FilesOptions): Promise<FilesRead> {
  const all = treeFiles(o.tree);
  const out: FilesRead = { texts: {}, binaries: new Map(), skipped: [], bytes: 0, fetched: 0, kept: 0, sizes: [] };
  // (the binary files kept in this browser, by hash: given to the core by the engine, none fetched)
  const hashed = all.filter((f) => !f.doc && f.hash && !TEXT.test(f.path));
  const have = hashed.length ? await o.kept(hashed.map((f) => [f.path, f.hash!])).catch(() => new Map<string, number>()) : new Map<string, number>();
  for (const [p, n] of have) {
    out.binaries.set(p, all.find((f) => f.path === p)!.hash!);
    out.sizes.push(n);
    out.kept++;
  }
  // (the binary files first: the bigger ones, fetched while the docs are)
  const todo = all.filter((f) => !have.has(f.path)).sort((a, b) => Number(a.doc) - Number(b.doc));
  let done = out.kept;
  const total = all.length;
  o.progress(done, total, 0);
  const get = async (u: string) => {
    const r = await o.fetch(`${o.base}${u}`, { credentials: "include" }).catch(() => {
      throw o.failed(0);
    });
    if (r.ok) return r;
    // (a 5xx: Overleaf's failure, waited out as the ZIP's; another answer: this way is not there)
    if (r.status >= 500 || r.status === 429) throw o.failed(r.status);
    return null;
  };
  const one = async (f: TreeFile) => {
    let bytes: Uint8Array;
    if (f.doc) {
      const r = await get(`/doc/${f.id}/download`);
      if (!r) throw new NoFiles(`a doc's download was refused`);
      const text = await r.text();
      bytes = new TextEncoder().encode(text);
      if (TEXT.test(f.path)) {
        out.texts[f.path] = text;
        out.sizes.push(bytes.length);
        out.bytes += bytes.length;
        return;
      }
      // (a doc whose name is not a text file's: its bytes, as the ZIP has them)
    } else {
      // (by its hash, as the editor fetches it; Overleaf's own fallback, its id, for a file its history has not yet)
      const r = (f.hash ? await get(`/blob/${f.hash}?fallback=${f.id}`) : null) ?? (await get(`/file/${f.id}`));
      if (!r) throw new NoFiles(`a file's download was refused`);
      bytes = new Uint8Array(await r.arrayBuffer());
    }
    out.bytes += bytes.length;
    out.sizes.push(bytes.length);
    if (TEXT.test(f.path)) {
      try {
        out.texts[f.path] = utf8.decode(bytes);
      } catch {
        out.skipped.push({ path: f.path, why: "not UTF-8 text" });
      }
      return;
    }
    out.binaries.set(f.path, f.hash ?? "");
    await o.give(f.path, bytes, f.hash);
  };
  // (a few at a time, each given as it comes; the first failure stops the rest)
  let next = 0;
  let stop: unknown;
  const lane = async () => {
    while (next < todo.length && stop === undefined) {
      const f = todo[next++];
      try {
        await one(f);
      } catch (e) {
        stop ??= e;
        return;
      }
      out.fetched++;
      o.progress(++done, total, out.bytes);
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.at ?? 8, todo.length) }, lane));
  if (stop !== undefined) throw stop;
  return out;
}

/** Overleaf's content hash of a file (history-v1's, git's blob hash): SHA-1 of "blob <length>\0" and its bytes. */
export async function blobHash(bytes: Uint8Array): Promise<string> {
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  const d = new Uint8Array(await crypto.subtle.digest("SHA-1", all));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}
