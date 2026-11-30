// VS Code's text changes as the session takes them (common/src/edits.ts's
// Edit: UTF-16 offsets, each against the text just before it). Pure: no
// vscode import, so tests run it on a mock document.
//
// A TextDocumentChangeEvent's contentChanges are applied in the order given,
// as VS Code's extension host applies them to its own copy of the document
// (ExtHostDocumentData.onEvents): the editor reports a multi-cursor edit
// last change first, each `rangeOffset` in the text before the event, which
// is also where it is once the later ones are in. Offsets and lengths are
// UTF-16 code units, as the session's are; it makes the bytes.

import type { Edit } from "../../../common/src/viewer/edits.ts";

/** What a change says (TextDocumentContentChangeEvent, less its Range). */
export interface Change {
  rangeOffset: number;
  rangeLength: number;
  text: string;
}

/** `changes` as the session's sequential edits. */
export function toEdits(changes: readonly Change[]): Edit[] {
  return changes.map((c) => ({ from: c.rangeOffset, to: c.rangeOffset + c.rangeLength, text: c.text }));
}

/** A project file's path as the session names it: relative to the project's folder, with "/" (null: outside it). */
export function relPath(folder: string, file: string): string | null {
  const f = folder.replace(/\\/g, "/").replace(/\/$/, "");
  const p = file.replace(/\\/g, "/");
  return p.startsWith(f + "/") ? p.slice(f.length + 1) : null;
}

/**
 * The main file among the project's: the one the editor's file names in a
 * `% !TEX root = …` magic comment (from that file's folder, as TeXShop,
 * LaTeX Workshop and `phitex watch` read it), else a \documentclass in one
 * (the editor's first, if it has one), else none.
 */
export function findMain(files: Record<string, string>, active?: string): string | null {
  const has = (n: string) => /\.tex$/i.test(n) && /(^|\n)[^%\n]*\\documentclass/.test(files[n] ?? "");
  const root = active && texRoot(active, files[active] ?? "");
  if (root && has(root)) return root;
  if (active && has(active)) return active;
  const all = Object.keys(files).filter(has);
  // (nearest the root first, then by name: a thesis' main.tex over its chapters' own test documents)
  return all.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))[0] ?? null;
}

/**
 * The main file's candidates: every .tex file with a \documentclass (`all`, nearest the
 * folder's top first, then by name), and the one the project names plainly, with why: the
 * editor's `% !TEX root` ("root"), the editor's own \documentclass ("active"), the folder's
 * only one ("only"); `main` absent: several, none plain, the writer asked. Null: none at all.
 */
export function mainChoice(files: Record<string, string>, active?: string): { main?: string; why?: "root" | "only"; all: string[] } | null {
  const has = (n: string) => /\.tex$/i.test(n) && /(^|\n)[^%\n]*\\documentclass/.test(files[n] ?? "");
  // (the likeliest first: the one that inputs the most of the project's files (a paper's main
  // file its sections; a note or a scratch document none), then nearest the folder's top, then by name)
  const inputs = (n: string): number => {
    const dir = n.includes("/") ? n.slice(0, n.lastIndexOf("/") + 1) : "";
    const text = (files[n] ?? "").replace(/(^|[^\\])%.*$/gm, "$1");
    let k = 0;
    for (const m of text.matchAll(/\\(?:input|include|subfile|import\{[^}]*\}|subimport\{[^}]*\})\s*\{([^}]+)\}/g)) {
      const f = m[1].trim().replace(/^\.\//, "");
      if ([f, `${f}.tex`, `${dir}${f}`, `${dir}${f}.tex`].some((c) => c in files)) k++;
    }
    return k;
  };
  const all = Object.keys(files)
    .filter(has)
    .map((n) => ({ n, k: inputs(n), d: n.split("/").length }))
    .sort((a, b) => b.k - a.k || a.d - b.d || a.n.localeCompare(b.n))
    .map((x) => x.n);
  if (!all.length) return null;
  const root = active && texRoot(active, files[active] ?? "");
  if (root && has(root)) return { main: root, why: "root", all };
  return all.length === 1 ? { main: all[0], why: "only", all } : { all };
}

/**
 * The main file `% !TEX root = PATH` names in `text` (its first 20 lines),
 * a path from the folder of `file` (both from the project's folder, "/"
 * between folders; a backslash taken as one): from the project's
 * folder, or none (no such comment, or one above the project's folder).
 */
export function texRoot(file: string, text: string): string | null {
  const m = /^[ \t]*%[ \t]*!T[eE]X[ \t]+root[ \t]*=[ \t]*(.+?)[ \t]*$/m.exec(text.split("\n").slice(0, 20).join("\n"));
  if (!m) return null;
  const parts = file.split("/").slice(0, -1);
  for (const c of m[1].replace(/\\/g, "/").split("/")) {
    if (c === "" || c === ".") continue;
    if (c === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(c);
  }
  const p = parts.join("/");
  return p ? (/\.tex$/i.test(p) ? p : p + ".tex") : null;
}

/**
 * The folder `phitex watch MAIN` names its files from, run in `folder`
 * (both "/"-separated, `main` from `folder`): `folder` when it holds a
 * phitex.toml (the watch runs there), else the main file's own folder, as
 * latexmk -cd runs it. The viewer's file names in a watch's preview are
 * from there (a double-click's source, Copy for an assistant, Blame's).
 */
export function watchRoot(folder: string, main: string, toml: boolean): string {
  const k = main.lastIndexOf("/");
  return toml || k < 0 ? folder : `${folder.replace(/[\\/]$/, "")}/${main.slice(0, k)}`;
}
