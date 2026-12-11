// PhiTeX ⚡ Instant in VS Code: "PhiTeX: Open preview" typesets the project
// the active .tex file is in and shows its pages in a webview beside the
// editor (webview.ts: the viewer every host shows, its session and panel,
// the pages drawn there by MuPDF). Its core is the Wasm engine (core.ts:
// the wasm core in the extension host, CoreSession) or, with the setting
// phitex.engine "phitex watch", the native engine as the folder's language
// server; the webview's requests are relayed to it (relay.ts). The editor's
// changes go to the core as they are typed, the cursor's place too (its
// words marked on the page); a double-click on a page opens its source.

import { chooseLang } from "./lang.ts";
import * as vscode from "vscode";
import { existsSync, readFileSync } from "node:fs";
import { AbstractMessageReader, AbstractMessageWriter, CloseAction, ErrorAction, ExecuteCommandRequest, LanguageClient, RevealOutputChannelOn, State, type DataCallback, type LanguageClientOptions, type Message, type ShowDocumentParams, type ShowDocumentResult } from "vscode-languageclient/node";
import { dirname, join } from "node:path";
import { availableParallelism } from "node:os";
import { setPlatform } from "../../../common/src/platform.ts";
import type { CoreTransport } from "../../../common/src/viewer/session.ts";
import { fileStem, jobOf } from "../../../common/src/viewer/filename.ts";
import type { Core, CoreSession } from "../../../common/src/wasm/core.ts";
import { mainChoice, relPath, watchRoot } from "./changes.ts";
import type { Mains } from "./relay.ts";
import { prefetch, startCore } from "./core.ts";
import { keepDiffPacks, lspChannel, type CoreIndex, type LspChannel } from "../../../common/src/wasm/host.ts";
import { fsKeyValue, nodePlatform } from "./platform.ts";
import { kvGraphs, type GraphCap } from "../../../common/src/wasm/graphs.ts";
import type { KeyValue } from "../../../common/src/platform.ts";
import { relay, viewHtml, WatchLink, type Relayed } from "./relay.ts";
import { compareHost } from "./compare.ts";
import type { Down } from "./webview.ts";
import { StatusItem, type EngineStatus } from "./status.ts";
import { texEngineOf } from "./texengine.ts";
import { INSTALL_URL, nativeProblem, probeNative, type Native } from "./native.ts";
import { latexmkFiles } from "../../../common/src/viewer/latexmkrc.ts";
import { Binaries, caseInsensitive, CoreFiles, DiskSync, jobPdf, readProject, TEXT, type Held, type Project } from "./project.ts";
import { skippedLine, type Skipped } from "../../../common/src/entries.ts";
import { tr } from "../../../common/src/viewer/i18n/index.ts";
/**
 * The project in `folder`: its text files (the open documents' text over
 * what is on disk) and its binary ones' names, as project.ts's readProject
 * reads them (a binary file is read when the build asks for it:
 * Binaries). What can't be read is skipped and named once in the log
 * (common/src/entries.ts's rule), the rest read: a link that leads
 * nowhere, a file gone mid-read, a folder not readable never stop a
 * preview. An error that is the machine's (EIO, too many files open) is
 * said as a warning too.
 */
async function loadProject(folder: string, log?: vscode.OutputChannel, only?: RegExp): Promise<Project> {
  const p = await readProject(folder, only);
  for (const d of vscode.workspace.textDocuments) {
    const r = d.uri.scheme === "file" ? relPath(folder, d.uri.fsPath) : null;
    if (r && TEXT.test(r) && (!only || only.test(r))) p.files[r] = d.getText();
  }
  const line = skippedLine(p.skipped);
  if (line) log?.appendLine(line);
  const failed = p.skipped.filter((k) => k.failure);
  if (failed.length) void vscode.window.showWarningMessage(tr("vscode.couldn_t_read_files", { files: failed.map((k) => `${k.path} (${k.why})`).join(", ") }));
  return p;
}

/** Why the main file asked for (the setting's, else the editor's) can't be built: the walk skipped it and no editor holds its text (none: it can). */
function mainUnreadable(main: string | null | undefined, project: { files: Record<string, string>; skipped: Skipped[] }): string | undefined {
  if (!main || main in project.files) return undefined;
  const k = project.skipped.find((s) => s.path === main);
  return k && tr("vscode.phitex_can_t_read", { main, why: k.why });
}

/** The PDF `transport` gives, saved where the user says. */
async function savePdf(transport: CoreTransport, folder: string, main: string): Promise<void> {
  const r = await transport.request({ op: "pdf" });
  if (!r.pdf?.length) return void vscode.window.showWarningMessage(tr("vscode.phitex_no_pdf_yet"));
  // (named after the PDF's title, else the main file, as pdflatex names it; beside the main file)
  const t = await transport.request({ op: "title" } as never).catch(() => null);
  const name = `${fileStem(t?.ok && typeof t.json?.title === "string" ? t.json.title : null, jobOf(main))}.pdf`;
  const to = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(join(folder, dirname(main), name)) });
  if (to) await vscode.workspace.fs.writeFile(to, r.pdf);
}

let builtin: ReturnType<typeof startCore> | undefined;
/** The files the builtin core was given, across its previews (project.ts); one a core. */
const coreFiles = new WeakMap<Core, CoreFiles>();
/** The Wasm engine's folder (its document keys), and its preview: the core holds one document, so one preview. */
let builtinFolder = "";
let builtinView: vscode.WebviewPanel | undefined;

/** Where this host keeps its store (the builtin's caches). */
let storeDir = "";
/** Where the documents' persisted graphs are kept: the workspace's storage (activate). */
let graphKv: KeyValue | undefined;
/** The graphs a workspace keeps at most: past them the least recently used go first. */
const GRAPH_CAP: GraphCap = { count: 16, bytes: 2 * 1073741824 };
/** Whether the Wasm engine keeps each document's graph (the setting phitex.graph, on by default). */
const graphOn = async () => vscode.workspace.getConfiguration("phitex").get<boolean>("graph") !== false;
/** The status bar's item (status.ts). */
let status: StatusItem;
/** The preview last opened: what the menu's Stop, Restart and Download PDF act on. */
let current: { folder: string; view: vscode.WebviewPanel; save(): void; rescan?(): Promise<void> } | undefined;

/** The language server of the preview open (the watch's), for the protocol's commands (docs/spec-editor-protocol.md). */
let server: LanguageClient | undefined;
const setServer = (c: LanguageClient | undefined) => {
  server = c;
  void vscode.commands.executeCommand("setContext", "phitex.lsp", !!c);
};
/** The server's command `command` with `arg`; its answer, or undefined (an error said). */
async function exec<T>(command: string, arg?: unknown): Promise<T | undefined> {
  if (!server) return void vscode.window.showWarningMessage(tr("vscode.phitex_open_preview_first"));
  try {
    return (await server.sendRequest(ExecuteCommandRequest.type, { command, arguments: arg === undefined ? [] : [arg] })) as T;
  } catch (e) {
    void vscode.window.showErrorMessage(tr("vscode.phitex", { error: (e as Error).message ?? e }));
  }
}
const size = (b: number) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1048576 ? `${Math.round(b / 1048576)} MB` : `${Math.round(b / 1024)} kB`);
type Cache = { scope: "build" | "packages"; location: string; bytes: number; entries: number; last_used: string | null; hits: number; misses: number };
const ago = (iso: string | null) => {
  if (!iso) return tr("vscode.never_used");
  const s = (Date.now() - Date.parse(iso)) / 1000;
  return s < 90 ? tr("vscode.used_just_now") : s < 5400 ? tr("vscode.used_min_ago", { n: Math.round(s / 60) }) : s < 129600 ? tr("vscode.used_h_ago", { n: Math.round(s / 3600) }) : tr("vscode.used_days_ago", { n: Math.round(s / 86400) });
};

/**
 * The settings the engine takes (section "phitex": docs/spec-editor-protocol.md §3.5).
 * Threads 0: null, the server's default (one thread, PhiTeX 1.0); the builtin
 * engine takes this machine's cores instead (at most 4: core.ts).
 */
const settings = () => {
  const c = vscode.workspace.getConfiguration("phitex");
  const threads = c.get<number>("threads") || null;
  return { threads, main: c.get<string>("main") || undefined, follow: c.get<string>("follow") ?? "cursor" };
};

/** This extension, as the server is told (initializationOptions.client: docs/spec-editor-protocol.md §1); set at activation. */
let clientInfo = { name: "phitex-vscode", version: "" };
/** The editor protocol this extension speaks: an older server's (capabilities.experimental.phitex.protocol) is said. */
const PROTOCOL = 1;

/** The TeX engine for a project's main file (texengine.ts), the setting phitex.texEngine's; one not runnable yet said. */
function texEngine(main: string | undefined): string {
  const r = texEngineOf(main, vscode.workspace.getConfiguration("phitex").get<string>("texEngine") ?? "auto");
  if (r.unready) void vscode.window.showWarningMessage(tr("vscode.phitex_this_project_needs", { engine: r.unready }));
  return r.engine;
}

/** Which engine builds: the setting phitex.engine. */
const engineSetting = () => (vscode.workspace.getConfiguration("phitex").get<string>("engine") === "phitex watch" ? "phitex watch" : "builtin");

export function activate(ctx: vscode.ExtensionContext): void {
  const root = ctx.extensionPath;
  picked = ctx.workspaceState;
  clientInfo = { name: "phitex-vscode", version: ctx.extension.packageJSON.version };
  storeDir = join(ctx.globalStorageUri.fsPath, "store");
  setPlatform(nodePlatform(root, storeDir));
  // (the documents' graphs in this workspace's storage, the global one without a workspace)
  graphKv = fsKeyValue(join((ctx.storageUri ?? ctx.globalStorageUri).fsPath, "graphs"));
  // (the few packs a Compare's markup may load, kept on this machine now: a first diff downloads nothing)
  void keepDiffPacks().catch(() => undefined);
  const log = vscode.window.createOutputChannel("PhiTeX");
  status = new StatusItem();
  const open = (folder?: string) => preview(ctx, root, log, folder);
  /** The preview closed, its engine with it (the builtin core's document closed, the watch stopped). */
  const stop = () => current?.view.dispose();
  const restart = async () => {
    const folder = current?.folder;
    stop();
    await Promise.all(stopping);
    await open(folder);
  };
  ctx.subscriptions.push(
    log,
    status,
    vscode.commands.registerCommand("phitex.preview", () => open()),
    vscode.commands.registerCommand("phitex.stop", stop),
    vscode.commands.registerCommand("phitex.restart", restart),
    // (a preview tab restored after a restart: its preview started again in it, for the
    // folder open; one that can't be (no folder, a second tab) closed, never left stale)
    ...["phitex.preview", "phitex.watch"].map((type) =>
      vscode.window.registerWebviewPanelSerializer(type, {
        async deserializeWebviewPanel(p) {
          restored = p;
          await open().catch(() => undefined);
          if (restored === p) {
            restored = undefined;
            p.dispose();
          }
        },
      }),
    ),
    // (another TeX engine chosen: the open builtin preview typeset again with it)
    vscode.workspace.onDidChangeConfiguration((e) => void (e.affectsConfiguration("phitex.texEngine") && current && builtinView === current.view && restart())),
    // (the language: the extension's words at once, the preview's when it opens again)
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration("phitex.language")) return;
      chooseLang();
      if (current) void vscode.window.showInformationMessage(tr("vscode.language_changed"), tr("vscode.restart")).then((a) => a === tr("vscode.restart") && void vscode.commands.executeCommand("phitex.restart"));
    }),
    vscode.commands.registerCommand("phitex.savePdf", () => (current ? current.save() : void vscode.window.showWarningMessage(tr("vscode.phitex_open_preview_first")))),
    vscode.commands.registerCommand("phitex.showLog", () => log.show()),
    // (the main file picked again: from the folder's files with a \documentclass; the preview then opens on it)
    vscode.commands.registerCommand("phitex.chooseMain", async () => {
      const ed = vscode.window.activeTextEditor;
      const ws = ed ? vscode.workspace.getWorkspaceFolder(ed.document.uri) : vscode.workspace.workspaceFolders?.[0];
      const folder = current?.folder ?? (ws?.uri.scheme === "file" ? ws.uri.fsPath : undefined);
      if (!folder) return void vscode.window.showWarningMessage(tr("vscode.phitex_open_tex_file"));
      const m = mainFor(folder, (await loadProject(folder, log, /\.tex$/i)).files, undefined);
      if (!m) return void vscode.window.showErrorMessage(tr("vscode.phitex_no_tex_file"));
      const pick = await vscode.window.showQuickPick(
        m.names.map((n) => ({ label: n, description: n === m.main && !m.ask ? tr("vscode.current_main_file") : undefined })),
        { title: tr("vscode.phitex_choose_main_file"), placeHolder: tr("vscode.file_phitex_builds_your") },
      );
      if (!pick) return;
      await mainPicked(folder, pick.label, current?.folder === folder ? m.main : undefined);
      if (current?.folder !== folder) await open(folder);
    }),
    // (from scratch: the Wasm engine's files read again from disk first, as the watch reads them itself)
    vscode.commands.registerCommand("phitex.rebuild", async () => (await current?.rescan?.(), exec("phitex.rebuild"))),
    // (Clear cache…: with no scope, the caches listed with their sizes, one or all picked and confirmed
    // (phitex.caches, its old name, the same); with one (the picker's, a keybinding's), that one cleared)
    vscode.commands.registerCommand("phitex.clearCache", async (scope?: string) => {
      if (!scope) return void (await vscode.commands.executeCommand("phitex.caches"));
      const r = await exec<{ freed_bytes: number }>("phitex.clearCache", { scope });
      if (r) void vscode.window.showInformationMessage(tr(scope === "all" ? "vscode.cleared_caches" : "vscode.cleared_scope_cache", { scope, size: size(r.freed_bytes) }));
    }),
    vscode.commands.registerCommand("phitex.caches", async () => {
      const r = await exec<{ caches: Cache[] }>("phitex.cacheStats");
      if (!r) return;
      type Item = vscode.QuickPickItem & { scope?: string };
      const name = { build: tr("vscode.build_cache"), packages: tr("vscode.package_cache") };
      const items: Item[] = r.caches.map((c) => ({
        label: `$(database) ${name[c.scope] ?? c.scope}`,
        description: tr("vscode.entries", { size: size(c.bytes), entries: c.entries }),
        detail: tr("vscode.this_session_hits_misses", { location: c.location, ago: ago(c.last_used), hits: c.hits, misses: c.misses }),
        scope: c.scope,
      }));
      items.push({ label: `$(trash) ${tr("vscode.trash_clear_all")}`, scope: "all" });
      const pick = await vscode.window.showQuickPick(items, { title: tr("vscode.phitex_clear_cache_pick") });
      if (!pick?.scope) return;
      const what = pick.scope === "all" ? tr("vscode.all_caches") : tr("vscode.the_scope_cache", { scope: pick.scope });
      if ((await vscode.window.showWarningMessage(tr("vscode.clear_what", { what }), { modal: true }, tr("vscode.clear"))) === tr("vscode.clear")) await vscode.commands.executeCommand("phitex.clearCache", pick.scope);
    }),
    vscode.commands.registerCommand("phitex.switchEngine", async () => {
      const to = engineSetting() === "builtin" ? "phitex watch" : "builtin";
      // (where it is set: the folder's settings if they say it, else the user's)
      const set = vscode.workspace.getConfiguration("phitex").inspect<string>("engine");
      const target = set?.workspaceFolderValue !== undefined ? vscode.ConfigurationTarget.WorkspaceFolder : set?.workspaceValue !== undefined ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
      await vscode.workspace.getConfiguration("phitex").update("engine", to, target);
      if (current) await restart();
      void vscode.window.showInformationMessage(tr(to === "builtin" ? "vscode.now_using_wasm" : "vscode.now_using_native"));
    }),
    vscode.commands.registerCommand("phitex.menu", async () => {
      const other = engineSetting() === "builtin" ? tr("vscode.switch_to_native") : tr("vscode.switch_to_wasm");
      type Item = vscode.QuickPickItem & { run(): unknown };
      const items: Item[] = [
        ...(current
          ? [
              { label: `$(eye) ${tr("vscode.eye_show_preview")}`, run: () => current?.view.reveal(vscode.ViewColumn.Beside, true) },
              { label: `$(file-pdf) ${tr("vscode.file_pdf_download_pdf")}`, run: () => current?.save() },
              { label: `$(debug-restart) ${tr("vscode.debug_restart_restart")}`, run: restart },
              ...(server ? [{ label: `$(refresh) ${tr("vscode.refresh_clean_rebuild")}`, run: () => vscode.commands.executeCommand("phitex.rebuild") }, { label: `$(database) ${tr("vscode.database_clear_cache")}`, run: () => vscode.commands.executeCommand("phitex.caches") }] : []),
              { label: `$(debug-stop) ${tr("vscode.debug_stop_stop")}`, description: tr("vscode.closes_preview"), run: stop },
            ]
          : [{ label: `$(zap) ${tr("vscode.zap_open_preview")}`, description: tr("vscode.ctrl_alt_p"), run: () => open() }]),
        { label: `$(arrow-swap) ${tr("vscode.arrow_swap_switch_engine")}`, description: other, run: () => vscode.commands.executeCommand("phitex.switchEngine") },
        { label: `$(file) ${tr("vscode.file_choose_main_file")}`, run: () => vscode.commands.executeCommand("phitex.chooseMain") },
        { label: `$(output) ${tr("vscode.output_view_log")}`, run: () => log.show() },
        { label: `$(gear) ${tr("vscode.gear_settings")}`, run: () => vscode.commands.executeCommand("workbench.action.openSettings", "@ext:accl-kaust.phitex") },
      ];
      const pick = await vscode.window.showQuickPick(items, { title: tr("vscode.phitex_show_actions"), placeHolder: status.state === "off" ? tr("vscode.not_running") : tr("vscode.running", { engine: engineSetting() }) });
      await pick?.run();
    }),
  );
}

/** Previews whose engine is gone: kept, their pages dimmed (the viewer's banner says why); opening the preview again starts anew. */
const lost = new WeakSet<vscode.WebviewPanel>();
/** `view`'s engine gone by itself: its pages dimmed under the viewer's banner, kept until closed or restarted. */
function disconnected(view: vscode.WebviewPanel, why: string): void {
  lost.add(view);
  void view.webview.postMessage({ t: "connection", up: false, why } satisfies Down);
}

/** The engine stopped by itself: the status bar says so, and a notification offers what to do. */
function crashed(why: string, log: vscode.OutputChannel): void {
  status.set({ state: "crashed" });
  void vscode.window.showErrorMessage(tr("vscode.phitex_2", { why }), tr("vscode.restart"), tr("vscode.view_log")).then((a) => {
    if (a === tr("vscode.restart")) void vscode.commands.executeCommand("phitex.restart");
    if (a === tr("vscode.view_log")) log.show();
  });
}

/**
 * Ctrl+click or a middle click on a link in `from`: the same preview in a new tab beside it,
 * at the link's target, on the same core (a relay of its own: the core serves both, as the
 * watch does two browser tabs). It closes with the preview it came from (whose core it uses:
 * that one's closing stops it); its own links open more. Not restored after a restart: its
 * view type has no serializer. `main`: the preview's main file (Blame's sources). `asks`: the webview's other asks of this host, as the
 * preview's are answered (compareHost: Changes' Diff, View log, a diff saved): the tab
 * offers all the preview does.
 */
function tabsAt(ext: vscode.Uri, from: vscode.WebviewPanel, engine: "builtin" | "watch", core: Relayed, folder: string, pdf: () => void, log: vscode.OutputChannel, main: string, asks: (view: vscode.WebviewPanel) => vscode.Disposable): (k: number, top: number | null) => void {
  const open = (k: number, top: number | null): void => {
    const v = vscode.window.createWebviewPanel("phitex.previewAt", tr("vscode.phitex_page", { page: k + 1 }), { viewColumn: from.viewColumn ?? vscode.ViewColumn.Beside, preserveFocus: false }, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(ext, "dist"), vscode.Uri.joinPath(ext, "fonts")],
    });
    v.webview.html = viewHtml(v.webview, ext, engine, [k, top]);
    // (its main file as the preview's, for Blame's sources; the preview asks which it is, not the tab)
    const r = relay(v, core, folder, pdf, (s) => log.appendLine(s), tabsAt(ext, v, engine, core, folder, pdf, log, main, asks), main);
    const a = asks(v);
    const gone = from.onDidDispose(() => v.dispose());
    v.onDidDispose(() => (r.dispose(), a.dispose(), gone.dispose()));
  };
  return open;
}

/** A preview tab VS Code restored after a restart, waiting for its preview (the next tab made takes it). */
let restored: vscode.WebviewPanel | undefined;

/** A preview's tab: the restored one if there is one (its options given again), else a new one beside the editor. */
/** The preview tab's name: the PDF it shows, after the main file ("⚡ paper.pdf"), as either engine makes it. */
export const tabTitle = (main: string) => `⚡ ${main.replace(/^.*[\\/]/, "").replace(/\.tex$/i, "")}.pdf`;

function previewPanel(type: string, title: string, options: vscode.WebviewPanelOptions & vscode.WebviewOptions): vscode.WebviewPanel {
  const r = restored;
  restored = undefined;
  if (!r) return vscode.window.createWebviewPanel(type, title, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, options);
  r.webview.options = options;
  r.title = title;
  return r;
}

/** Said once a window: in Restricted Mode the native engine is off, the builtin one previews. */
let restrictedSaid = false;
function restricted(): void {
  if (restrictedSaid) return;
  restrictedSaid = true;
  const trust = tr("vscode.manage_workspace_trust");
  void vscode.window
    .showInformationMessage(tr("vscode.phitex_this_folder_restricted"), trust)
    .then((a) => a === trust && void vscode.commands.executeCommand("workbench.trust.manage"));
}

async function preview(ctx: vscode.ExtensionContext, root: string, log: vscode.OutputChannel, at?: string): Promise<void> {
  const ed = vscode.window.activeTextEditor;
  const ws = at ? { uri: vscode.Uri.file(at) } : ed ? vscode.workspace.getWorkspaceFolder(ed.document.uri) : vscode.workspace.workspaceFolders?.[0];
  if (!ws || ws.uri.scheme !== "file") {
    void vscode.window.showErrorMessage(tr("vscode.phitex_open_tex_file"));
    return;
  }
  const folder = ws.uri.fsPath;
  // (Restricted Mode: never the native phitex, which runs TeX (and its shell escape) on this machine; the
  // Wasm engine, sandboxed in WebAssembly, previews the folder instead, and says why once)
  if (engineSetting() === "phitex watch" && !vscode.workspace.isTrusted) restricted();
  else if (engineSetting() === "phitex watch") return previewWatch(ctx.extensionUri, folder, ed, log);
  if (!builtin) {
    const go = await downloads(ctx);
    if (go === "watch") return previewWatch(ctx.extensionUri, folder, ed, log);
    if (!go) return;
  }
  if (builtinView && lost.has(builtinView)) builtinView.dispose();
  if (builtinView && builtinFolder === folder) return builtinView.reveal(vscode.ViewColumn.Beside, true);
  builtinView?.dispose();

  // (the folder watched from before it is read: a change after the read is
  // heard, given to the core once the document is open: project.ts's DiskSync)
  const disk = diskEvents(folder);
  const project = await loadProject(folder, log);
  const mains = mainFor(folder, project.files, ed ? (relPath(folder, ed.document.uri.fsPath) ?? undefined) : undefined);
  const main = mains?.main;
  // (the main file itself can't be read: an error, not a skip)
  const unread = mainUnreadable(main, project);
  if (!main || unread) return void (disk.dispose(), vscode.window.showErrorMessage(unread ?? tr("vscode.phitex_no_tex_file")));
  // (the job's own PDF is its output, not one of its files; the figures, PDFs and fonts
  // named to the core, each read when the build asks for it)
  const binaries = new Binaries(folder, project.binaries.filter((b) => b !== jobPdf(main)));
  builtinFolder = folder;
  // (the engine's threads: this machine's cores, as in the browser: overleaf/src/worker.ts)
  if (!builtin) {
    status.set({ state: "starting", engine: "wasm" });
    const started = (builtin = startCore(root, () => builtinFolder, (s) => log.append(s.endsWith("\n") ? s : s + "\n"), settings().threads ?? availableParallelism(), undefined, (why) => {
      // (a trap: this core is gone, the next preview starts another; this one's pages kept, dimmed;
      // its workers ended, its threads may never return)
      if (builtin === started) builtin = undefined;
      void started.then(({ core }) => core.end(true), () => undefined);
      if (builtinView) disconnected(builtinView, /[.!?]$/.test(why) ? why : tr("vscode.wasm_engine_stopped", { why }));
      crashed(tr("vscode.wasm_engine_stopped", { why }), log);
    }, graphKv && kvGraphs(graphKv, () => builtinFolder, GRAPH_CAP, graphOn)));
    // (its events, once per core: the status bar's)
    void started.then(({ session }) => session.onEvent((e) => status.event(e as never)), () => undefined);
  }

  const view = previewPanel("phitex.preview", tabTitle(main), {
    enableScripts: true,
    retainContextWhenHidden: true,
    localResourceRoots: [vscode.Uri.joinPath(ctx.extensionUri, "dist"), vscode.Uri.joinPath(ctx.extensionUri, "fonts")],
  });
  builtinView = view;
  view.webview.html = viewHtml(view.webview, ctx.extensionUri, "builtin");
  if (status.state !== "starting") status.set({ state: "starting", engine: "wasm" });

  let core: Core, session: CoreSession, index: CoreIndex;
  try {
    ({ core, session, index } = await builtin);
  } catch (e) {
    builtin = undefined;
    log.appendLine(`core: ${e}`);
    disk.dispose();
    view.dispose();
    status.set({ state: "off" });
    return void vscode.window.showErrorMessage(tr("vscode.phitex_engine_didn_t", { error: String(e) }));
  }
  // (the document's language server, in this process: the editor's buffers,
  // diagnostics, a double-click's source (window/showDocument), the cursor,
  // the commands, as with the watch's; the caches' commands answered here)
  const channel = lspChannel(core, storeDir, graphKv);
  const client = ownCommands(new LanguageClient("phitex", "PhiTeX", async () => ({ reader: new ChannelReader(channel), writer: new ChannelWriter(channel) }), clientOptions(folder, log)));
  let closed = false;
  // (the disk's changes given to the core, once it is open)
  let sync: DiskSync | undefined;
  const rescan = async () => void (await sync?.rescan());
  // (the preview's Clean rebuild: every file read again from disk, then built from the start)
  const fresh: Relayed = {
    request: async (op) => ((op as { op?: string }).op === "cold" && (await rescan()), session.request(op as never)),
    onEvent: (cb) => session.onEvent(cb),
  };
  // (Compare, View log, Clear cache: what the webview asks of this host, the preview's and each tab its links open)
  // (its core started from the editor's persisted graph, the editor's own job: the diff's first build an edit of the editor's)
  const asks = (v: vscode.WebviewPanel) => compareHost(v, { root, folder, main, files: Object.keys(project.files), binaries, graphs: graphKv && kvGraphs(graphKv, () => folder, GRAPH_CAP, graphOn), log: (s) => log.append(s.endsWith("\n") ? s : s + "\n") });
  const subs: vscode.Disposable[] = [
    disk,
    relay(view, fresh, folder, () => void savePdf(session, folder, main), (s) => log.appendLine(s), tabsAt(ctx.extensionUri, view, "builtin", fresh, folder, () => void savePdf(session, folder, main), log, main, asks), main, { ...mains!, pick: (m) => void mainPicked(folder, m, main) }),
    asks(view),
  ];
  current = { folder, view, save: () => void savePdf(session, folder, main), rescan };
  view.onDidDispose(() => {
    closed = true;
    subs.forEach((s) => s.dispose());
    if (current?.view === view) current = undefined;
    if (server === client) setServer(undefined);
    if (builtinView === view) builtinView = undefined;
    // (the server told it ends, then the document closed: the core idle until the next
    // preview, which waits for this; a core that trapped is gone already)
    const s = client.stop(2000).catch(() => undefined).then(() => {
      channel.close();
      if (!builtinView && builtin) core.close();
    });
    stopping.add(s);
    void s.finally(() => stopping.delete(s));
    if (status.state !== "crashed" && status.state !== "stopped") status.set({ state: "off" });
  });

  // (the project's binary files declared first, then its text and the open)
  await Promise.all(stopping);
  if (!coreFiles.has(core)) coreFiles.set(core, new CoreFiles(core));
  const given = coreFiles.get(core)!;
  given.open(Object.keys(project.files), binaries.names, binaries.serve);
  const engine = texEngine(project.files[main]);
  if (engine !== "pdflatex") log.appendLine(`engine: ${engine}`);
  prefetch(core, index, project.files, engine);
  // (the folder's latexmkrc, as the browser's extension gives it: its search paths applied, the rest said; read again at each open)
  const rc = latexmkFiles((p) => {
    try {
      return readFileSync(join(folder, p), "utf8");
    } catch {
      return undefined;
    }
  });
  // (a folder on a case-insensitive file system: a name in another case is its file, as pdflatex there finds it)
  const r = await session.request({ op: "open", main, files: project.files, engine, latexmk: rc && { files: rc, exact: false }, projectFiles: rc && [...Object.keys(project.files), ...binaries.names], caseInsensitive: caseInsensitive(folder, main) } as never);
  if (!r.ok) {
    log.appendLine(`open: ${r.error}`);
    void vscode.window.showErrorMessage(tr("vscode.phitex_3", { error: r.error ?? "" }));
    return view.dispose();
  }
  if (closed) return;
  // (the disk's changes from now on, and those heard since the read: the core given them, and built)
  disk.start((sync = new DiskSync({
    folder,
    main,
    given: project.files,
    binaries,
    links: project.links,
    held: (rel) => held(folder, rel),
    sink: {
      // (Compare's figures too: `binaries`' names, read from disk as it asks)
      give: (rel, bytes) => given.give(rel, bytes),
      declare: (rel) => given.declare(rel),
      setMain: (text) => void session.request({ op: "set_file", file: main, text } as never),
      changed: (files) => void session.request({ op: "changed", files } as never),
    },
    log: (s) => log.appendLine(s),
  })));
  const opened = settings();
  subs.push(
    client.onNotification("phitex/status", (s: EngineStatus) => status.set(s)),
    followCursor(client, folder),
    // (what only this host does, the core's events: stopped (phitex.stop), the preview
    // closed; the engine's settings changed (threads, main), the preview opened again)
    { dispose: session.onEvent((e) => {
      const c = e as { event: string; settings?: { main?: string } };
      if (c.event === "stop") view.dispose();
      if (c.event === "configure" && (c.settings?.main ?? opened.main) !== opened.main) void vscode.commands.executeCommand("phitex.restart");
    }) },
  );
  await client.start();
  if (!closed) setServer(client);
}

/**
 * `client` leaving the server's commands (executeCommandProvider) to this
 * extension, which offers them itself (activate's, through exec()): the
 * client's own registration of each as a VS Code command clashed with
 * ours, and with another client's still stopping ("command 'phitex.rebuild'
 * already exists": its initialization failed).
 */
function ownCommands(client: LanguageClient): LanguageClient {
  Object.assign(client.getFeature(ExecuteCommandRequest.method), { initialize: () => undefined, register: () => undefined });
  return client;
}

/** The documents the language client syncs with the server (didOpen, didChange): the folder's TeX buffers. */
const synced = (folder: string) => ["latex", "tex", "bibtex"].map((language) => ({ scheme: "file", language, pattern: `${folder}/**/*` }));

/** How the editor holds the project file `rel` (project.ts's Held): a buffer the server has, one with unsaved changes it has not, or none. */
function held(folder: string, rel: string): Held {
  const d = vscode.workspace.textDocuments.find((d) => !d.isClosed && d.uri.scheme === "file" && relPath(folder, d.uri.fsPath) === rel);
  if (!d) return undefined;
  if (vscode.languages.match(synced(folder), d) > 0) return "synced";
  return d.isDirty ? "unsaved" : undefined;
}

/**
 * The disk's changes under `folder` (a create, change or delete of any
 * file or folder: VS Code's file watcher, FSEvents on macOS), kept until
 * `start` gives them to a DiskSync, then passed on as they come.
 */
function diskEvents(folder: string): vscode.Disposable & { start(s: DiskSync): void } {
  const w = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(folder), "**/*"));
  const early: string[] = [];
  let sync: DiskSync | undefined;
  const heard = (u: vscode.Uri) => (u.scheme !== "file" ? undefined : sync ? sync.touched(u.fsPath) : void early.push(u.fsPath));
  const subs = [w, w.onDidCreate(heard), w.onDidChange(heard), w.onDidDelete(heard)];
  return {
    start(s) {
      sync = s;
      for (const p of early.splice(0)) s.touched(p);
    },
    dispose() {
      subs.forEach((d) => d.dispose());
      sync?.dispose();
    },
  };
}

/** What the language client says to either engine's server: the folder's TeX buffers, its settings, no restart behind the user's back. */
function clientOptions(folder: string, log: vscode.OutputChannel): LanguageClientOptions {
  return {
    documentSelector: synced(folder),
    workspaceFolder: vscode.workspace.getWorkspaceFolder(vscode.Uri.file(folder)),
    outputChannel: log,
    // (the engine's settings: at the start, and each change (workspace/configuration))
    // (phitexCursor: this client sends phitex/cursor, so the server's documentHighlight makes no forward search of its own: one a move, not two)
    initializationOptions: { ...settings(), client: clientInfo, phitexCursor: true },
    synchronize: { configurationSection: "phitex" },
    // (never restarted behind the user's back: the watch's viewer's address would change
    // under the preview, the builtin's document is the preview's; an exit is said, with
    // Restart offered: crashed())
    errorHandler: { error: () => ({ action: ErrorAction.Continue }), closed: () => ({ action: CloseAction.DoNotRestart, handled: true }) },
    // (its failures to start said by this extension once, in words (nativeFailed, startWatch), never as the
    // client's own "couldn't create connection" / "Server initialization failed" / "write EPIPE" toasts; in the log)
    revealOutputChannelOn: RevealOutputChannelOn.Never,
    initializationFailedHandler: (e) => (log.appendLine(`PhiTeX: the engine's initialization failed: ${e instanceof Error ? e.message : JSON.stringify(e)}`), false),
    // (a double-click on the pages: its source in the editor beside them, never over them)
    middleware: { window: { showDocument: (params) => showSource(params) } },
  };
}

/**
 * window/showDocument's place in an editor: the column already showing that
 * file, else one showing another (the editor beside the preview), else a
 * new one beside; the client's own opens it in the active column, which is
 * the preview's after a double-click on its pages.
 */
async function showSource(params: ShowDocumentParams): Promise<ShowDocumentResult> {
  const uri = vscode.Uri.parse(params.uri);
  if (params.external) return { success: await vscode.env.openExternal(uri) };
  const isPreview = (t: vscode.Tab | undefined) => t?.input instanceof vscode.TabInputWebview && /phitex\.(preview|watch)$/.test(t.input.viewType);
  const column =
    vscode.window.visibleTextEditors.find((e) => e.document.uri.toString() === uri.toString())?.viewColumn ??
    vscode.window.tabGroups.all.find((g) => !isPreview(g.activeTab))?.viewColumn ??
    vscode.ViewColumn.Beside;
  const r = params.selection;
  const selection = r && new vscode.Range(r.start.line, r.start.character, r.end.line, r.end.character);
  const editor = await vscode.window.showTextDocument(uri, { viewColumn: column, preserveFocus: !params.takeFocus, selection });
  if (selection) editor.revealRange(selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  return { success: true };
}

/**
 * The cursor and its selection sent as they move (phitex/cursor with its
 * range: the cursor's word and line marked on the page, a selection's text
 * too, an empty one clearing it), the latest at most every 30 ms; as
 * phitex.follow says: "cursor" every move, "selection" only while there is
 * one (and as it ends), "dblclick" never.
 */
function followCursor(client: LanguageClient, folder: string): vscode.Disposable {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest: object | undefined;
  let selected = false;
  const at = (p: vscode.Position) => ({ line: p.line, character: p.character });
  return vscode.window.onDidChangeTextEditorSelection((e) => {
    const doc = e.textEditor.document;
    if (!relPath(folder, doc.uri.fsPath)) return;
    const f = settings().follow;
    const sel = e.selections[0];
    const ended = selected && sel.isEmpty;
    if (f === "dblclick" || (f === "selection" && sel.isEmpty && !ended)) return;
    selected = !sel.isEmpty;
    latest = { textDocument: { uri: doc.uri.toString() }, position: at(sel.active), range: { start: at(sel.anchor), end: at(sel.active) } };
    timer ??= setTimeout(() => {
      timer = undefined;
      void client.sendNotification("phitex/cursor", latest);
    }, 30);
  });
}

/** The builtin's language server's messages, as the client reads them. */
class ChannelReader extends AbstractMessageReader {
  private channel: LspChannel;
  constructor(channel: LspChannel) {
    super();
    this.channel = channel;
  }
  listen(cb: DataCallback): vscode.Disposable {
    this.channel.onMessage((m) => cb(m));
    return { dispose: () => undefined };
  }
}

/** The client's messages to the builtin's language server. */
class ChannelWriter extends AbstractMessageWriter {
  private channel: LspChannel;
  constructor(channel: LspChannel) {
    super();
    this.channel = channel;
  }
  async write(m: Message): Promise<void> {
    try {
      this.channel.send(m);
    } catch (e) {
      this.fireError(e as Error, m);
    }
  }
  end(): void {}
}

/**
 * The preview by `phitex watch --lsp` (the setting phitex.engine): the
 * native engine as this folder's language server. The editors' buffers are
 * built as they are typed (didChange), TeX's errors are diagnostics, a
 * double-click on a page opens its source here (window/showDocument), and
 * the cursor's words are marked on the page (phitex/cursor, when the
 * cursor rests). The watch serves the viewer every host shows (PhiTeX's
 * viewer/src) and says where (window/logMessage); the webview shows it.
 */
const watches = new Set<LanguageClient>();
/** Watches still stopping: a new one starts after them (each registers the server's commands, phitex.openViewer, which one stopping still holds). */
const stopping = new Set<Promise<void>>();
/** A folder's preview by its watch: one a folder, shown again when asked again. */
const watchViews = new Map<string, vscode.WebviewPanel | "starting">();
/** Whether the phitex command runs the preview (found, `watch --lsp`), for the watch engine: the user's own TeX Live. */
const phitexRuns = async (cmd: string) => (await probeNative(cmd)).ok;

/**
 * A phitex that can't run the preview (none at phitex.path or on the PATH,
 * one too old for `watch --lsp`, one that fails): said once, in words, with
 * what to do: its install page, the Wasm engine (nothing to install), the
 * setting. Nothing is started, so the language client says nothing of its own.
 */
function nativeFailed(n: Exclude<Native, { ok: true }>, open: () => unknown): void {
  status.set({ state: "off" });
  const install = tr("vscode.install_phitex"), builtin = tr("vscode.use_wasm_engine"), setting = tr("vscode.open_setting");
  void vscode.window.showErrorMessage(nativeProblem(n), install, builtin, setting).then(async (a) => {
    if (a === install) void vscode.env.openExternal(vscode.Uri.parse(INSTALL_URL));
    if (a === setting) void vscode.commands.executeCommand("workbench.action.openSettings", "phitex.path");
    if (a === builtin) {
      const set = vscode.workspace.getConfiguration("phitex").inspect<string>("engine");
      const target = set?.workspaceFolderValue !== undefined ? vscode.ConfigurationTarget.WorkspaceFolder : set?.workspaceValue !== undefined ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
      await vscode.workspace.getConfiguration("phitex").update("engine", "builtin", target);
      await open();
    }
  });
}

/**
 * The Wasm engine's downloads, asked once before the first: it reads TeX Live's packages
 * from PhiTeX's package server, never the machine's TeX Live, so a first build fetched them
 * unasked, beside a TeX Live of the user's own. "builtin": allowed (kept, not asked again);
 * "watch": the user's TeX Live through the phitex command (phitex.engine set, nothing
 * fetched); null: neither, no preview.
 */
async function downloads(ctx: vscode.ExtensionContext): Promise<"builtin" | "watch" | null> {
  if (ctx.globalState.get("phitex.downloads") === "allowed") return "builtin";
  // (under VS Code's test runner, which shows no dialog and keeps no state: allowed, apps/vscode/test/vscode/)
  if (ctx.extensionMode === vscode.ExtensionMode.Test) return "builtin";
  const cmd = vscode.workspace.getConfiguration("phitex").get<string>("path") || "phitex";
  // (in Restricted Mode, the native command is neither run nor offered)
  const watch = vscode.workspace.isTrusted && (await phitexRuns(cmd));
  const local = tr("vscode.use_my_tex_live"), allow = tr("vscode.allow_downloads");
  const pick = await vscode.window.showInformationMessage(
    tr("vscode.phitex_download_tex_live"),
    {
      modal: true,
      detail: `${tr("vscode.downloads_detail")}\n\n${watch ? tr("vscode.downloads_or_native", { cmd }) : tr("vscode.downloads_install_native")}`,
    },
    ...(watch ? [local, allow] : [allow]),
  );
  if (pick === allow) return void (await ctx.globalState.update("phitex.downloads", "allowed")), "builtin";
  if (pick === local) return void (await vscode.workspace.getConfiguration("phitex").update("engine", "phitex watch", vscode.ConfigurationTarget.Global)), "watch";
  return null;
}

async function previewWatch(ext: vscode.Uri, folder: string, ed: vscode.TextEditor | undefined, log: vscode.OutputChannel): Promise<void> {
  // (one whose watch exited: closed, a new one started)
  const was = watchViews.get(folder);
  if (was && was !== "starting" && lost.has(was)) was.dispose();
  const have = watchViews.get(folder);
  if (have === "starting") return;
  if (have) return have.reveal(vscode.ViewColumn.Beside, true);
  watchViews.set(folder, "starting");
  try {
    await startWatch(ext, folder, ed, log);
  } finally {
    if (watchViews.get(folder) === "starting") watchViews.delete(folder);
  }
}

/** Each folder's main file as the writer picked it (this workspace's state, never a file in their project). */
let picked: vscode.Memento | undefined;

/**
 * The main file to build and the ones to pick from (the preview's Main file: Settings', and the
 * strip over the pages while `ask`): the setting phitex.main; else the editor's `% !TEX root`;
 * else the one the writer picked for this folder, while it still has a \documentclass; else the
 * folder's only one; else, with several, the likeliest (mainChoice's first: the one inputting
 * the most files) built while the strip asks which. Null: no file with a \documentclass.
 */
function mainFor(folder: string, files: Record<string, string>, active: string | undefined): Mains | null {
  const c = mainChoice(files, active);
  const set = settings().main;
  if (set) return { main: set, names: c?.all.includes(set) ? c.all : [set, ...(c?.all ?? [])], ask: false };
  if (!c) return null;
  if (c.why === "root") return { main: c.main!, names: c.all, ask: false };
  const before = picked?.get<string>(`phitex.main:${folder}`);
  if (before && c.all.includes(before)) return { main: before, names: c.all, ask: false };
  if (c.main) return { main: c.main, names: c.all, ask: false };
  return { main: c.all[0], names: c.all, ask: true };
}

/**
 * The writer's pick of `main` for `folder` (the preview's strip or Settings, or the command): kept
 * (the setting phitex.main where they set one, else this workspace's state), and the preview
 * opened on it if it is another file than the one built.
 */
async function mainPicked(folder: string, main: string, built: string | undefined): Promise<void> {
  const c = vscode.workspace.getConfiguration("phitex").inspect<string>("main");
  const target = c?.workspaceFolderValue ? vscode.ConfigurationTarget.WorkspaceFolder : c?.workspaceValue ? vscode.ConfigurationTarget.Workspace : c?.globalValue ? vscode.ConfigurationTarget.Global : undefined;
  if (target !== undefined) await vscode.workspace.getConfiguration("phitex").update("main", main, target);
  else await picked?.update(`phitex.main:${folder}`, main);
  if (built !== undefined && main !== built) await vscode.commands.executeCommand("phitex.restart");
}

async function startWatch(ext: vscode.Uri, folder: string, ed: vscode.TextEditor | undefined, log: vscode.OutputChannel): Promise<void> {
  // (the one place the native command starts: never in Restricted Mode, whoever asks)
  if (!vscode.workspace.isTrusted) return restricted();
  // (the folder's .tex files, to find the main one: what can't be read skipped and named, project.ts)
  const texts = await loadProject(folder, log, /\.tex$/i);
  const files = texts.files;
  const active = ed ? (relPath(folder, ed.document.uri.fsPath) ?? undefined) : undefined;
  const mains = mainFor(folder, files, active);
  const main = mains?.main;
  const unread = mainUnreadable(main, texts);
  if (!main || unread) return void vscode.window.showErrorMessage(unread ?? tr("vscode.phitex_no_tex_file"));
  const setting = vscode.workspace.getConfiguration("phitex").get<string>("path") || "phitex";
  // (which file that is, and whether it can: a missing or old one said once, nothing started)
  const native = await probeNative(setting, folder);
  if (!native.ok) {
    log.appendLine(`phitex watch: ${nativeProblem(native)}`);
    return nativeFailed(native, () => vscode.commands.executeCommand("phitex.preview"));
  }
  // (the very file found, not the name again: what runs is what the status bar names)
  const cmd = native.path;
  status.binary(`${native.path} ${native.version}`);
  log.appendLine(`phitex watch: ${cmd} (${native.version}) watch ${main} --lsp (in ${folder})`);
  // (the tab at once, saying what the watch does until its viewer is up: a
  // first run builds the format, seconds)
  const view = previewPanel("phitex.watch", tabTitle(main), {
    enableScripts: true,
    retainContextWhenHidden: true,
    localResourceRoots: [vscode.Uri.joinPath(ext, "dist"), vscode.Uri.joinPath(ext, "fonts")],
  });
  watchViews.set(folder, view);
  status.set({ state: "starting", engine: "native" });
  const said: string[] = [];
  const waiting = () => {
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"></head>
<body style="font:13px system-ui,sans-serif;padding:24px;color:var(--vscode-foreground)"><b>${esc(tr("vscode.starting_phitex_watch_ellipsis"))}</b><pre style="opacity:.75">${esc(said.slice(-8).join("\n"))}</pre></body></html>`;
  };
  waiting();
  const client = ownCommands(new LanguageClient(
    "phitex",
    "PhiTeX",
    { command: cmd, args: ["watch", main, "--lsp"], options: { cwd: folder, env: { ...process.env, CI: "" } } },
    clientOptions(folder, log),
  ));
  watches.add(client);
  // (the tab closed, even while the watch starts: the watch ends with it)
  let closed = false;
  const subs: vscode.Disposable[] = [];
  view.onDidDispose(() => {
    closed = true;
    if (current?.view === view) current = undefined;
    if (server === client) setServer(undefined);
    if (status.state !== "crashed" && status.state !== "stopped") status.set({ state: "off" });
    watchViews.delete(folder);
    subs.forEach((s) => s.dispose());
    watches.delete(client);
    const s = client.stop().catch(() => undefined);
    stopping.add(s);
    void s.finally(() => stopping.delete(s));
  });
  // (what the watch says: the tab's text while it starts, and the viewer's
  // address when it is up; once the viewer is shown, the log only)
  let shown = false;
  let found: (u: string | null) => void = () => undefined;
  const url = new Promise<string | null>((done) => (found = done));
  subs.push(
    // (what the engine is doing: the status bar's, docs/spec-editor-protocol.md)
    client.onNotification("phitex/status", (s: EngineStatus) => status.set(s)),
    // (the client writes each one to the PhiTeX output itself)
    client.onNotification("window/logMessage", (p: { message: string }) => {
      said.push(...p.message.split("\n").map((l) => l.trim()).filter(Boolean));
      if (!closed && !shown) waiting();
      const m = p.message.match(/http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]+\//);
      if (m) found(m[0]);
    }),
  );
  try {
    await Promise.all(stopping);
    await client.start();
  } catch (e) {
    log.appendLine(`phitex watch --lsp: ${e}`);
    found(null);
  }
  const page0 = await url;
  if (closed) return;
  if (!page0) {
    watches.delete(client);
    view.dispose();
    status.set({ state: "off" });
    void vscode.window.showErrorMessage(tr("vscode.phitex_phitex_didn_t", { version: native.version, cmd }), tr("vscode.view_log"), tr("vscode.use_wasm_engine")).then(async (a) => {
      if (a === tr("vscode.view_log")) log.show();
      if (a === tr("vscode.use_wasm_engine")) await vscode.workspace.getConfiguration("phitex").update("engine", "builtin", vscode.ConfigurationTarget.Global), void vscode.commands.executeCommand("phitex.preview");
    });
    return;
  }
  // (the viewer in the webview, its core the watch's, through this host:
  // the watch's address is this host's, local to the watch)
  shown = true;
  // (a phitex older than this extension's protocol: said, the preview opened all the same)
  const init = client.initializeResult;
  if (!(Number(init?.capabilities.experimental?.phitex?.protocol) >= PROTOCOL)) {
    // (Upgrade: phitex upgrade in a terminal, where it asks before it installs; then PhiTeX: Restart)
    void vscode.window
      .showErrorMessage(tr("vscode.too_old_upgrade", { version: init?.serverInfo?.version ?? tr("vscode.unknown_version") }), tr("vscode.upgrade"))
      .then((a) => {
        if (a !== tr("vscode.upgrade")) return;
        const t = vscode.window.createTerminal("phitex upgrade");
        t.show();
        // (quoted only with a space in its path: PowerShell runs a quoted path by `&`)
        const run = /\s/.test(cmd) ? (process.platform === "win32" ? `& ${JSON.stringify(cmd)}` : JSON.stringify(cmd)) : cmd;
        t.sendText(`${run} upgrade`);
      });
  }
  const link = new WatchLink(page0);
  current = { folder, view, save: () => void savePdf(link, folder, main) };
  setServer(client);
  // (the viewer's events too: its progress, until phitex/status says it all)
  link.onEvent((e) => status.event(e as never));
  if (status.state === "starting") status.set({ state: "ready" });
  view.webview.html = viewHtml(view.webview, ext, "watch");
  // (the project's texts and figures' names, for Compare's own core: the Wasm engine's preview reads them as it opens)
  const project = await loadProject(folder);
  const binaries = new Binaries(folder, project.binaries.filter((b) => b !== jobPdf(main)));
  const names = watchRoot(folder, main, existsSync(join(folder, "phitex.toml")));
  const named = relPath(names, join(folder, main)) ?? main;
  // (Compare, as in the Wasm engine's preview: the version from git, typeset by a core of this host's own; the preview's and each tab its links open)
  const asks = (v: vscode.WebviewPanel) => compareHost(v, { root: ext.fsPath, folder, main, files: Object.keys(project.files), binaries, log: (s) => log.append(s.endsWith("\n") ? s : s + "\n") });
  subs.push(
    // (the watch's names are from where it runs: the main file's folder, as latexmk -cd; changes.ts's watchRoot;
    // the main file named from there too, for Blame's sources)
    relay(view, link, names, () => void savePdf(link, folder, main), (s) => log.appendLine(s), tabsAt(ext, view, "watch", link, names, () => void savePdf(link, folder, main), log, named, asks), named, { ...mains!, pick: (m) => void mainPicked(folder, m, main) }),
    asks(view),
    { dispose: () => link.close() },
  );
  subs.push(
    followCursor(client, folder),
    client.onDidChangeState((s) => {
      if (s.newState !== State.Stopped) return;
      log.appendLine("phitex watch ended");
      if (closed) return;
      // (stopped as asked, phitex.stop: its last phitex/status said so; else it exited by itself)
      if (status.state === "stopped") return void view.dispose();
      status.set({ state: "crashed" });
      disconnected(view, tr("vscode.phitex_watch_stopped_unexpectedly"));
      crashed(tr("vscode.phitex_watch_stopped_unexpectedly"), log);
    }),
  );
}

export function deactivate(): void {
  for (const c of watches) void c.stop().catch(() => undefined);
  // (its threads returned, their workers gone: nothing of it left in the extension host)
  void builtin?.then(({ core }) => core.end()).catch(() => undefined);
  builtin = undefined;
}
