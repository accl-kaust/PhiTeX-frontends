// Runs in the page's world (manifest "world": "MAIN"): finds Overleaf's
// CodeMirror 6 EditorView through the DOM, and posts each transaction's
// changes, and each file opened, to the content script. Reads only: it
// never changes the editor. No imports (a classic script).

(() => {
  const SRC = "phitex-hook";
  const post = (msg: object) => window.postMessage({ src: SRC, ...msg }, location.origin);
  let view: any = null;
  let file: string | null = null;

  /**
   * Overleaf's arrows beside the PDF (its SyncTeX's), while ⚡ shows: ours.
   * → the cursor's place on the ⚡ page, as a double-click in the editor; ←
   * the ⚡ page's place in the editor. Told apart by their icons (the labels
   * are translated), Overleaf's own handler not reached (React's, at its
   * root). In the editor's tab, and in the PDF's own ("Open PDF in separate
   * tab": its ← is there, Overleaf's going by its own PDF, hidden under ⚡).
   */
  function arrows(): void {
    document.addEventListener(
      "click",
      (e) => {
        const b = (e.target as Element).closest?.(".synctex-control");
        // (⚡ here, or in the detached PDF tab following this one: its pages, not Overleaf's hidden PDF)
        if (!b || !(document.querySelector(".phitex-on") || document.body.classList.contains("phitex-mirrored"))) return;
        const icon = b.querySelector(".synctex-control-icon")?.textContent ?? "";
        if (!/arrow_(right|left)/.test(icon)) return;
        e.stopPropagation();
        e.preventDefault();
        if (icon.includes("left")) return post({ type: "toCode" });
        if (view && file !== null) post({ type: "sync", file, pos: view.state.selection?.main?.head ?? 0 });
      },
      true,
    );
  }

  // (the PDF's own tab: its arrows only, no editor there)
  if (/^\/project\/([0-9a-f]{24}|mock)\/detached\/?$/.test(location.pathname)) return arrows();
  // (only Overleaf's editor: /project/<24 hex id>; the local mock too)
  if (!/^\/project\/([0-9a-f]{24}|mock)\/?$/.test(location.pathname)) return;

  // Overleaf's "Recompile from scratch" (its menu's "Clear cache and recompile"),
  // told by what it does, not by its label (translated) or its place in the
  // menu (rearranged when Overleaf added "What to compile": a rule by place took
  // "Auto compile"): it deletes the project's output on Overleaf's server,
  // `DELETE /project/<id>/output`, a path nothing else asks (an output file's is
  // under it). Heard as the request is made; Overleaf's own request unchanged.
  const output = location.pathname.replace(/\/$/, "") + "/output";
  const send = window.fetch;
  window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    try {
      const req = input instanceof Request ? input : null;
      const method = (init?.method ?? req?.method ?? "GET").toUpperCase();
      const url = new URL(req ? req.url : String(input), location.href);
      if (method === "DELETE" && url.origin === location.origin && url.pathname === output) post({ type: "scratch" });
    } catch {
      // (a request this cannot read is not the scratch one)
    }
    return send.apply(this, arguments as unknown as [RequestInfo | URL, RequestInit?]);
  } as typeof window.fetch;

  // A figure uploaded or replaced, or a doc made: Overleaf tells each editor of the
  // project on its socket (socket.io 0.9's event frame, `5:::{"name":"reciveNewFile","args":
  // [folder, file, ...]}`: EditorController's addFile and replaceFile; `reciveNewDoc`), and in
  // nothing the page shows. Only heard, each frame still Overleaf's. On its
  // xhr-polling fallback nothing is heard: the figure is new at the next load.
  //
  // Overleaf's main file (the project's root document, its Menu's "Main
  // document") is told on the same socket and nowhere on the page: the
  // join's answer (`joinProjectResponse`, `project.rootDoc_id` and the
  // folder tree, `rootFolder`) and each change (`rootDocUpdated`, the new
  // id). Its path is posted (`rootDoc`), and again whenever the content
  // script asks (`rootDoc?`: it may start after the join).
  let folders: any = null;
  let rootId: string | null = null;
  let rootPath: string | null = null;
  /** The path of doc `id` in Overleaf's folder tree (folders' names, then the doc's), or null. */
  const docPath = (f: any, id: string, at = ""): string | null => {
    for (const d of f?.docs ?? []) if (d?._id === id) return at + d.name;
    for (const c of f?.folders ?? []) {
      const p = docPath(c, id, `${at}${c.name}/`);
      if (p) return p;
    }
    return null;
  };
  const tellRoot = () => {
    rootPath = rootId && folders ? docPath(folders, rootId) : null;
    post({ type: "rootDoc", path: rootPath });
  };
  // The text's sum once typing pauses (300 ms): the host checks its copy by
  // it as well as by length, so a change lost or misapplied that keeps the
  // length (a same-length paste) is found too. FNV-1a over the UTF-16 code
  // units, as PhiTeX's viewer/src/edits.ts textSum (this script imports nothing).
  let sumTimer = 0;
  const sumSoon = (v: any, f: string) => {
    clearTimeout(sumTimer);
    sumTimer = window.setTimeout(() => {
      if (v !== view || f !== file) return;
      const s: string = v.state.doc.toString();
      let h = 0x811c9dc5;
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
      post({ type: "changes", file: f, edits: [], len: s.length, sum: h >>> 0, t: performance.now() });
    }, 300);
  };

  // The project's file tree, kept as Overleaf's editor keeps its own: the
  // join's `rootFolder` (docs with their ids, binary files with their ids
  // and content hashes, folders), then each change the socket tells
  // (`reciveNewDoc`, `reciveNewFile`, `reciveNewFolder`, `removeEntity`,
  // `reciveEntityRename`, `reciveEntityMove`). The content script reads the
  // project by it (`tree?`: each doc by its id, each binary file by its
  // hash, as the editor fetches them), not from Overleaf's ZIP export.
  /** Whether a join was heard (its tree, or none: a join without one is an answer too). */
  let joined = false;
  /** An event the tree couldn't take (a folder it doesn't have): the tree is not the project's until the next join. */
  let stale = false;
  // (as JSON: the content script's own objects, Firefox's too, not the page's behind its wrappers)
  const tellTree = () => post({ type: "tree", joined, stale, tree: JSON.stringify(folders) });
  /** The folder of id `id` in the tree. */
  const folderOf = (f: any, id: string): any => {
    if (!f) return null;
    if (f._id === id) return f;
    for (const c of f.folders ?? []) {
      const r = folderOf(c, id);
      if (r) return r;
    }
    return null;
  };
  /** The entity of id `id`: the list it is in (its folder's docs, fileRefs or folders), where, and which. */
  const entityOf = (f: any, id: string): { list: any[]; at: number; e: any; k: "docs" | "fileRefs" | "folders" } | null => {
    if (!f) return null;
    for (const k of ["docs", "fileRefs", "folders"] as const) {
      const list = f[k] ?? [];
      const at = list.findIndex((e: any) => e?._id === id);
      if (at >= 0) return { list, at, e: list[at], k };
    }
    for (const c of f.folders ?? []) {
      const r = entityOf(c, id);
      if (r) return r;
    }
    return null;
  };
  /** Entity `e` put in folder `fid`'s list `k`, any of that name there before replaced (a folder holds one of each name). */
  const putIn = (fid: string, k: "docs" | "fileRefs" | "folders", e: any) => {
    const f = folderOf(folders, fid);
    if (!e?._id) return;
    if (!f) return void (stale = true);
    for (const kk of ["docs", "fileRefs", "folders"]) f[kk] = (f[kk] ?? []).filter((x: any) => x?.name !== e.name && x?._id !== e._id);
    (f[k] ??= []).push(k === "folders" ? { docs: [], fileRefs: [], folders: [], ...e } : e);
  };
  /** The path of entity `id` (a doc, a file or a folder) in the tree, or null. */
  const entityPath = (f: any, id: string, at = ""): string | null => {
    if (!f) return null;
    for (const k of ["docs", "fileRefs"]) for (const d of f[k] ?? []) if (d?._id === id) return at + d.name;
    for (const c of f.folders ?? []) {
      if (c?._id === id) return at + c.name;
      const p = entityPath(c, id, `${at}${c.name}/`);
      if (p) return p;
    }
    return null;
  };

  const NativeSocket = window.WebSocket;
  window.WebSocket = class extends NativeSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.addEventListener("message", (e) => {
        if (typeof e.data !== "string" || !/"(reciveNewFile|reciveNewDoc|reciveNewFolder|removeEntity|reciveEntityRename|reciveEntityMove|joinProjectResponse|rootDocUpdated)"/.test(e.data)) return;
        const m = /^5:[^:]*:[^:]*:([\s\S]*)$/.exec(e.data);
        try {
          const f = m && JSON.parse(m[1]);
          const a = f?.args ?? [];
          if (f?.name === "reciveNewFile" && a[1]?._id) {
            putIn(a[0], "fileRefs", { _id: a[1]._id, name: a[1].name, ...(typeof a[1].hash === "string" ? { hash: a[1].hash } : {}) });
            post({ type: "fileReplaced", id: a[1]._id, name: a[1].name, path: entityPath(folders, a[1]._id), hash: typeof a[1].hash === "string" ? a[1].hash : null });
            tellTree();
          }
          // (a doc made or uploaded, a .tex the build may look for: `\input` search, `\IfFileExists`)
          if (f?.name === "reciveNewDoc" && a[1]?._id) {
            putIn(a[0], "docs", { _id: a[1]._id, name: a[1].name });
            post({ type: "docAdded", id: a[1]._id, name: a[1].name });
            tellTree();
          }
          if (f?.name === "reciveNewFolder" && a[1]?._id) (putIn(a[0], "folders", a[1]), tellTree());
          if (f?.name === "removeEntity" && typeof a[0] === "string") {
            const r = entityOf(folders, a[0]);
            if (r) (r.list.splice(r.at, 1), tellTree());
          }
          if (f?.name === "reciveEntityRename" && typeof a[0] === "string" && typeof a[1] === "string") {
            const r = entityOf(folders, a[0]);
            if (r) r.e.name = a[1];
            else stale = true;
            tellTree();
          }
          if (f?.name === "reciveEntityMove" && typeof a[0] === "string" && typeof a[1] === "string") {
            const r = entityOf(folders, a[0]);
            if (r) {
              r.list.splice(r.at, 1);
              putIn(a[1], r.k, r.e);
            } else stale = true;
            tellTree();
          }
          if (f?.name === "joinProjectResponse" && a[0]?.project) {
            const p = a[0].project;
            folders = Array.isArray(p.rootFolder) ? p.rootFolder[0] : null;
            rootId = typeof p.rootDoc_id === "string" ? p.rootDoc_id : null;
            joined = true;
            stale = false;
            tellRoot();
            tellTree();
          }
          if (f?.name === "rootDocUpdated") {
            rootId = typeof a[0] === "string" ? a[0] : null;
            tellRoot();
          }
        } catch {
          /* (not an event frame) */
        }
      });
    }
  };

  /**
   * The source editor's EditorView (of its `.cm-content`: `cmView.view` (CM ≤
   * 6.3x), or `cmTile.view`). Never the history's: its document is a version's
   * diff (deleted and added text both, read-only), first in the page while
   * open, and was taken for the file (its text the session's, then the source
   * editor's own changes applied on it).
   */
  function findView(): any {
    for (const el of document.querySelectorAll(".cm-editor .cm-content")) {
      if (el.closest(".history-react, .document-diff-container")) continue;
      const v = (el as any).cmView?.view ?? (el as any).cmTile?.view ?? (el as any).cmView?.rootView?.view;
      if (v?.state?.doc && typeof v.update === "function") return v;
    }
    return null;
  }

  /** The open file's path: Overleaf's breadcrumbs, else the file tree. */
  function openFile(): string | null {
    const crumbs = document.querySelector(".ol-cm-breadcrumbs");
    if (crumbs) {
      const parts = [...crumbs.querySelectorAll("div, span")]
        .filter((e) => e.children.length === 0 || e.querySelector(".material-symbols") === null)
        .map((e) => e.textContent?.trim() ?? "")
        .filter((t) => t && !/^(chevron_right|description|folder_open)$/.test(t));
      const uniq = parts.filter((t, i) => parts.indexOf(t) === i);
      if (uniq.length) return uniq.join("/");
    }
    const sel = document.querySelector('.file-tree-list [role="treeitem"][aria-selected="true"], .file-tree [role="treeitem"][aria-selected="true"]');
    // (a folder selected, clicked open or shut: not the file in the editor)
    if (!sel || sel.querySelector(":scope > .entity")?.getAttribute("data-file-type") === "folder") return null;
    return pathOf(sel) || null;
  }

  const TREE = '.file-tree-list [role="treeitem"], .file-tree [role="treeitem"]';

  /**
   * A tree item's path: its name under its folders'. A folder's children
   * are in the list right after its item (Overleaf now), or inside
   * it (before): a file in a folder named by its name alone was a file the
   * project doesn't have, and its edits went nowhere.
   */
  function pathOf(li: Element): string {
    const names: string[] = [];
    for (let e: Element | null = li; e; ) {
      const n = e.getAttribute("aria-label") ?? e.querySelector(".item-name-button span, .item-name")?.textContent;
      if (n) names.unshift(n.trim());
      const prev = e.parentElement?.closest("ul")?.previousElementSibling;
      e = prev?.matches('[role="treeitem"]') ? prev : (e.parentElement?.closest('[role="treeitem"]') ?? null);
    }
    return names.join("/");
  }

  function changesOf(tr: any): number[][] | null {
    if (!tr.docChanged && !tr.changes?.length) return null;
    const out: any[] = [];
    // (fromA, toA: in the doc before; fromB: in the doc after, which is
    // where the change is once the ones before it are applied)
    tr.changes.iterChanges((fromA: number, toA: number, fromB: number, _toB: number, ins: any) =>
      out.push([fromB, fromB + (toA - fromA), ins.toString()]),
    );
    return out.length ? out : null;
  }

  /**
   * Whether the editor's text is `name`'s: its state names that file
   * (Overleaf keeps the open doc's name among its state's values, its
   * doc-name facet, set with the doc's text), or names none of the
   * project's files (an Overleaf without the facet).
   */
  function stateIs(name: string): boolean {
    const vals = (view?.state?.values ?? []).filter((x: unknown) => typeof x === "string");
    if (vals.includes(name.split("/").pop())) return true;
    const names = new Set([...document.querySelectorAll(TREE)].map((li) => pathOf(li).split("/").pop()));
    return !vals.some((v: string) => names.has(v));
  }

  /**
   * The open doc's id in the editor's state: Overleaf's ranges tracker
   * keeps it beside the text. Found by its shape, as the state's values
   * move between Overleaf's releases.
   */
  function stateDocId(): string | null {
    for (const x of view?.state?.values ?? []) {
      const id = x?.ranges?.docId;
      if (typeof id === "string") return id;
    }
    return null;
  }

  /**
   * The file in the editor, named by its state, which holds its text: the
   * doc's tree item's path; a doc not in the tree (a shut folder's), the
   * page's name if the state names it too (stateIs); no id (an Overleaf
   * without it), the page's name. Read from the page alone, the name and
   * the text changed apart, either first: a file's name with another's
   * text was announced as its whole text (references.bib made grail.tex's
   * and back, two clean builds for one click).
   */
  function editorFile(): string | null {
    const id = stateDocId();
    const li = id && document.querySelector(`[data-file-id="${CSS.escape(id)}"]`)?.closest('[role="treeitem"]');
    if (li) return pathOf(li) || null;
    const name = openFile();
    return name !== null && stateIs(name) ? name : null;
  }

  let identifyTries = 0;
  function identify(): void {
    const name = editorFile();
    if (!view) return;
    // (the file's name not on the page yet: Overleaf draws its breadcrumbs
    // after the editor; looked for again, else a double-click on the page
    // went nowhere until the first keystroke; and a name whose text is not
    // in the editor yet (stateIs): looked for again, its setState comes)
    if (name === null) {
      if (identifyTries++ < 50) setTimeout(identify, 200);
      return;
    }
    identifyTries = 0;
    file = name;
    // (a jump into this file, waiting for it: now)
    if (opening?.path === name) {
      const go = opening.then;
      opening = null;
      go();
    }
    // (the whole text: changes made while the file was not known are in it)
    post({ type: "open", file: name, text: view.state.doc.toString() });
    // (and its collaborators' cursors, told anew for this file)
    lastOthers = "";
    othersSoon();
    marksSoon();
  }

  /** Editors whose hook failed (guard): never hooked again. */
  const broken = new WeakSet<object>();

  /** `v` the editor from now on: patched once, taken again whenever it is the one found (identified anew). */
  function hook(v: any): void {
    // (an editor that made the hook fail once is left as Overleaf made it)
    if (broken.has(v)) return;
    view = v;
    file = null;
    setTimeout(identify, 100);
    if (v.__phitex) return;
    v.__phitex = true;
    const update = v.update, setState = v.setState;
    // (Overleaf's own method always runs first and its result is returned as
    // is; what we do after it never reaches the editor: if it throws, as it
    // could after an Overleaf update changes what we read, the hook takes
    // itself out, the editor gets its own methods back, and the preview
    // stops following this editor rather than the editor breaking)
    const guard = (what: string, f: () => void) => {
      try {
        f();
      } catch (e) {
        console.warn(`PhiTeX: stopped following the editor (${what}):`, e);
        v.update = update;
        v.setState = setState;
        v.__phitex = false;
        broken.add(v);
        if (view === v) view = null;
      }
    };
    v.update = function (trs: any[]) {
      const r = update.call(this, trs);
      guard("update", () => observe(this, trs));
      return r;
    };
    const observe = (ed: any, trs: any[]) => {
      // (an editor no longer the one: its changes are not the file's)
      if (ed !== view) return;
      const edits: any[] = [];
      for (const tr of trs) {
        const c = changesOf(tr);
        if (c) edits.push(...c);
      }
      // (with the text's length after them: the host checks its copy by it;
      // none while the file is not known, the next "open" has them)
      if (edits.length && file !== null) {
        post({ type: "changes", file, edits, len: ed.state.doc.length, t: performance.now() });
        sumSoon(ed, file);
      }
      // (a selection that changed: its text highlighted on the ⚡ page)
      if (trs.some((tr: any) => tr.selection)) selectionSoon();
      // (collaborators' cursors: moved by their own transactions, or by the text's)
      othersSoon();
      // (the build's marks: where their commands are now, or gone with an edit of their line)
      marksSoon();
    };
    v.setState = function (s: any) {
      const r = setState.call(this, s);
      guard("setState", () => {
        if (this !== view) return;
        // (a file switch: the DOM's name settles after the state)
        file = null;
        setTimeout(identify, 100);
      });
      return r;
    };
  }

  // Overleaf builds the editor late and may build a new one: look again.
  setInterval(() => {
    const v = findView();
    if (v && v !== view) hook(v);
    else if (v && file !== null) {
      // (no name now, a folder selected: the open file is still the one it was)
      const now = editorFile();
      if (now !== null && now !== file) identify();
    }
  }, 500);

  /**
   * Select [from, to) and bring it to the middle of the editor, wherever it
   * is, as Overleaf's own SyncTeX jump does (its cursor-position.ts): after
   * the event that asked (a double-click's own selection and focus done
   * first), the selection with EditorView.scrollIntoView's effect, centred,
   * then the focus. A line far off screen is not drawn yet; the effect
   * scrolls to it by the editor's measure of the whole text, and the
   * selection lands there.
   */
  function reveal(from: number, to: number, focus: boolean): void {
    setTimeout(() => {
      const v = view;
      if (!v) return;
      const n = v.state.doc.length;
      const sel = { anchor: Math.min(from, n), head: Math.min(to, n) };
      const into = v.constructor?.scrollIntoView;
      v.dispatch(typeof into === "function" ? { selection: sel, effects: into.call(v.constructor, Math.min(to, n), { y: "center" }) } : { selection: sel, scrollIntoView: true });
      if (focus) v.focus();
    });
  }

  /** Put the cursor at `line`'s column `col` (both 1-based; none: the line's start) and scroll to it. */
  function gotoLine(line: number, col?: number): void {
    const doc = view.state.doc;
    const l = doc.line(Math.max(1, Math.min(line, doc.lines)));
    const at = l.from + Math.max(0, Math.min((col ?? 1) - 1, l.length));
    reveal(at, at, true);
  }

  /** A jump waiting for its file to open: run when the file is the one identified (identify), not polled for. */
  let opening: { path: string; then: () => void } | null = null;

  /** Open `path` in the editor (its file tree item, its folders opened first), then `then`, once the editor has it. */
  function openThen(path: string, then: () => void): void {
    const items = () => [...document.querySelectorAll(TREE)];
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) {
      const dir = items().find((li) => pathOf(li) === parts.slice(0, i).join("/"));
      if (dir?.getAttribute("aria-expanded") === "false") dir.querySelector<HTMLElement>(".folder-expand-collapse-button")?.click();
    }
    // (the latest jump's: an earlier one's file is no longer wanted)
    opening = { path, then };
    // (a folder opened: its items drawn on the next frame)
    setTimeout(() => {
      const item = items().find((li) => pathOf(li) === path);
      const target = item?.querySelector<HTMLElement>(".entity, .item-name-button, .entity-name") ?? (item as HTMLElement | undefined);
      if (!target) return void (opening = null);
      target.click();
    }, parts.length > 1 ? 150 : 0);
  }

  /** Select [from, to) of the open file (UTF-16 offsets) and scroll to it; a selection made on the page keeps the page focused, and its own selection. */
  function gotoRange(from: number, to: number, focus = true): void {
    reveal(from, to, focus);
  }

  /**
   * Collaborators' cursors in the open file: Overleaf's cursor highlights,
   * a decoration each in one of the editor's fields, its `highlight`
   * {label (their name), cursor, hue (their colour)}, at their place.
   */
  function othersOf(state: any): { label: string; hue: number; pos: number }[] {
    for (const x of state.values) {
      if (!x || typeof x.iter !== "function" || !Array.isArray(x.chunk)) continue;
      const out: { label: string; hue: number; pos: number }[] = [];
      for (const it = x.iter(); it.value; it.next()) {
        const h = it.value.highlight;
        if (h && typeof h.hue === "number") out.push({ label: String(h.label ?? ""), hue: h.hue, pos: it.from });
      }
      if (out.length) return out;
    }
    return [];
  }

  /** Collaborators' cursors posted when they change, at most every 50 ms (a timer: a background tab's frames stop). */
  let othersTimer: ReturnType<typeof setTimeout> | undefined;
  let lastOthers = "";
  function othersSoon(): void {
    othersTimer ??= setTimeout(() => {
      othersTimer = undefined;
      if (!view || file === null) return;
      const others = othersOf(view.state);
      const key = `${file}:${JSON.stringify(others)}`;
      if (key === lastOthers) return;
      lastOthers = key;
      post({ type: "others", file, others });
    }, 50);
  }

  /** The editor's selection, posted a moment after it settles (a drag makes many). */
  let selTimer: ReturnType<typeof setTimeout> | undefined;
  let lastSel = "";
  let selFrame = 0;
  function selectionSoon(): void {
    // (the cursor alone, posted once a frame: the page follows it at once)
    if (!selFrame)
      selFrame = requestAnimationFrame(() => {
        selFrame = 0;
        const m = view?.state.selection?.main;
        if (!m || file === null || m.anchor !== m.head) return;
        post({ type: "cursor", file, pos: m.head });
      });
    clearTimeout(selTimer);
    selTimer = setTimeout(() => {
      if (!view || file === null) return;
      const m = view.state.selection?.main;
      if (!m) return;
      const from = Math.min(m.anchor, m.head), to = Math.max(m.anchor, m.head);
      const key = `${file}:${from}:${to}`;
      if (key === lastSel) return;
      lastSel = key;
      post({ type: "select", file, from, to });
    }, 30);
  }

  // A double-click in the editor, or on Overleaf's file outline (whose click
  // has just put the cursor at its heading): that place on the ⚡ page.
  document.addEventListener(
    "dblclick",
    (e) => {
      const t = e.target as Element;
      const inEditor = !!t.closest?.(".cm-editor");
      const inOutline = !!t.closest?.('.outline-container, .outline-pane, [class*="outline-item"]');
      if (!inEditor && !inOutline) return;
      setTimeout(() => {
        if (!view || file === null) return;
        post({ type: "sync", file, pos: view.state.selection?.main?.head ?? 0 });
      }, inOutline ? 250 : 0);
    },
    true,
  );

  /**
   * The build's problems on the editor's lines (the content script's
   * `marks`, from the viewer's plain diagnostics): the command each is
   * about underlined where it is, red for an error, amber for a warning.
   * Drawn over the editor (a layer in its scroller, under the pointer's
   * reach), never in it: the editor's text and state are Overleaf's. A
   * mark is found by its line's text, at its line or near it; an edit of
   * that line takes it away until the next build says it again.
   */
  type Mark = { file: string; line: number; text: string; start: number; len: number; severity: string; message: string };
  let marks: Mark[] = [];
  let marksFrame = 0;
  let marksScroller: any = null;
  function marksSoon(): void {
    if (!marksFrame) marksFrame = requestAnimationFrame(() => ((marksFrame = 0), drawMarks()));
  }
  function drawMarks(): void {
    const v = view;
    const scroller: HTMLElement | undefined = v?.scrollDOM;
    document.querySelectorAll(".phitex-marks").forEach((el) => el.parentElement !== scroller && el.remove());
    if (!v || !scroller) return;
    if (marksScroller !== scroller) {
      marksScroller = scroller;
      scroller.addEventListener("scroll", marksSoon, { passive: true });
      new ResizeObserver(marksSoon).observe(scroller);
    }
    let layer = scroller.querySelector<HTMLElement>(":scope > .phitex-marks");
    const mine = file === null ? [] : marks.filter((m) => m.file === file);
    if (!mine.length) return void layer?.remove();
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "phitex-marks";
      layer.setAttribute("aria-hidden", "true");
      layer.style.cssText = "position:absolute;inset:0 auto auto 0;width:0;height:0;pointer-events:none;z-index:3;";
      if (getComputedStyle(scroller).position === "static") scroller.style.position = "relative";
      scroller.append(layer);
    }
    const doc = v.state.doc;
    const box = scroller.getBoundingClientRect();
    // (elements made, not markup: the page may allow no HTML strings)
    const out: HTMLElement[] = [];
    for (const m of mine) {
      // (its line, or the nearest line within 5 that has its text)
      let at = 0;
      for (let d = 0; d <= 5 && !at; d++)
        for (const n of d ? [m.line - d, m.line + d] : [m.line])
          if (n >= 1 && n <= doc.lines && doc.line(n).text === m.text) {
            at = n;
            break;
          }
      if (!at) continue;
      const l = doc.line(at);
      const from = l.from + Math.min(m.start, l.length);
      const to = Math.min(l.to, from + Math.max(1, m.len));
      const a = v.coordsAtPos(from), b = v.coordsAtPos(to, -1);
      if (!a || !b) continue;
      const el = document.createElement("div");
      el.className = `phitex-mark ${m.severity}`;
      el.title = m.message;
      const colour = m.severity === "error" ? "#d0202a" : "#c77700";
      el.style.cssText = `position:absolute;left:${a.left - box.left + scroller.scrollLeft}px;top:${a.bottom - box.top + scroller.scrollTop - 2}px;width:${Math.max(4, b.left - a.left)}px;height:0;border-bottom:2px solid ${colour};opacity:.9;`;
      out.push(el);
    }
    layer.replaceChildren(...out);
  }

  arrows();

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.src !== "phitex-content") return;
    const m = e.data;
    if (m.type === "hello") identify();
    else if (m.type === "marks" && Array.isArray(m.marks)) {
      marks = m.marks;
      marksSoon();
    }
    else if (m.type === "rootDoc?") post({ type: "rootDoc", path: rootPath });
    else if (m.type === "tree?") tellTree();
    else if (m.type === "goto" && view && typeof m.line === "number") {
      const col = typeof m.col === "number" ? m.col : undefined;
      if (m.file === file) gotoLine(m.line, col);
      else openThen(m.file, () => gotoLine(m.line, col));
    } else if (m.type === "gotoRange" && view && typeof m.from === "number") {
      const focus = m.focus !== false;
      if (m.file === file) gotoRange(m.from, m.to, focus);
      else openThen(m.file, () => gotoRange(m.from, m.to, focus));
    }
  });
})();
