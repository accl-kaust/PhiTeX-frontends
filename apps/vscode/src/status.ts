// The status bar's PhiTeX item: what the engine is doing, always true to
// it. Idle, "⚡ PhiTeX" (a click: the menu); while it builds, a spinner and
// the step (starting, fetching a package, making the format, typesetting); built, the last
// build's time and its problems; a crash, in the error colour. Its state is
// phitex/status's (docs/spec-editor-protocol.md: the language server's,
// native or wasm); the builtin engine's events say the same meanwhile.

import * as vscode from "vscode";
import { tr } from "../../../common/src/viewer/i18n/index.ts";
export type EngineState = "off" | "starting" | "fetching" | "format" | "typesetting" | "ready" | "failed" | "stopped" | "crashed";

/** As phitex/status says it. */
export type EngineStatus = {
  state: EngineState;
  engine?: "native" | "wasm";
  /** The last build's time. */
  ms?: number;
  pages?: number;
  errors?: number;
  warnings?: number;
  /** The package being fetched, or the page being typeset. */
  name?: string;
};

export class StatusItem implements vscode.Disposable {
  private item = vscode.window.createStatusBarItem("phitex.status", vscode.StatusBarAlignment.Left, 100);
  private now: EngineStatus = { state: "off" };

  constructor() {
    this.item.name = "PhiTeX";
    this.item.command = "phitex.menu";
    this.draw();
    this.item.show();
  }

  /** The native engine's file and version ("/usr/local/bin/phitex 1.0.5"), named in the tooltip while it runs: which phitex the PATH gave. */
  private nativeBinary = "";
  binary(b: string): void {
    this.nativeBinary = b;
    this.draw();
  }

  get state(): EngineState {
    return this.now.state;
  }

  /** A new status; what it leaves out kept from the last (a step keeps the last build's numbers). */
  set(s: Partial<EngineStatus> & { state: EngineState }): void {
    this.now = s.state === "off" ? { state: "off" } : { ...this.now, ...s };
    this.draw();
  }

  /** The builtin engine's events (the viewer's, common/src/viewer/session.ts's CoreEvent), as phitex/status would say them. */
  event(e: { event: string; [k: string]: unknown }): void {
    if (e.event === "progress") this.set(e.phase === "fetching" ? { state: "fetching", name: String(e.name ?? e.pack ?? "") } : e.phase === "format" ? { state: "format" } : { state: "typesetting", pages: Number(e.pages ?? 0) || undefined });
    else if (e.event === "preparing" && e.on) this.set({ state: "typesetting" });
    else if (e.event === "build" || e.event === "failed") {
      const errors = Array.isArray(e.errors) ? e.errors.length : e.event === "failed" ? 1 : 0;
      this.set({ state: e.event === "failed" || !e.pages ? "failed" : "ready", ms: Number(e.wall_ms ?? 0) || undefined, pages: Number(e.pages ?? 0), errors });
    }
  }

  private draw(): void {
    const s = this.now;
    const it = this.item;
    const engine = s.engine === "native" ? tr("vscode.native_watch", { binary: this.nativeBinary ? `: ${this.nativeBinary}` : "" }) : s.engine === "wasm" ? tr("vscode.wasm_webassembly") : "";
    const problems = `${s.errors ? ` $(error) ${s.errors}` : ""}${s.warnings ? ` $(warning) ${s.warnings}` : ""}`;
    it.backgroundColor = s.state === "crashed" ? new vscode.ThemeColor("statusBarItem.errorBackground") : s.state === "failed" ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
    switch (s.state) {
      case "off":
        it.text = "$(zap) PhiTeX";
        it.tooltip = tr("vscode.phitex_not_running_click");
        break;
      case "starting":
        it.text = "$(loading~spin) PhiTeX";
        it.tooltip = engine ? tr("vscode.status_starting_engine", { engine }) : tr("vscode.starting");
        break;
      case "fetching":
        it.text = `$(loading~spin) PhiTeX: ${s.name || tr("vscode.packages_word")}`;
        it.tooltip = tr("vscode.downloading_kept", { name: s.name || tr("vscode.packages_word") });
        break;
      case "format":
        it.text = `$(loading~spin) PhiTeX: ${tr("vscode.format_word")}`;
        it.tooltip = tr("vscode.phitex_preparing_format_once");
        break;
      case "typesetting":
        it.text = `$(loading~spin) PhiTeX${s.pages ? `: ${tr("vscode.page_short", { page: s.pages })}` : ""}`;
        it.tooltip = tr("vscode.phitex_building");
        break;
      case "ready":
        it.text = `$(zap) ${s.ms !== undefined ? `${Math.round(s.ms)} ms` : "PhiTeX"}${problems}`;
        it.tooltip = tr(s.ms !== undefined ? "vscode.built_in_tooltip" : "vscode.built_tooltip", { ms: Math.round(s.ms ?? 0), n: s.pages ?? 0, engine: engine ? ` · ${engine}` : "" });
        break;
      case "failed":
        it.text = `$(error) PhiTeX${problems || ` ${tr("vscode.failed_word")}`}`;
        it.tooltip = tr("vscode.phitex_build_stopped_see");
        break;
      case "stopped":
        it.text = "$(zap) PhiTeX";
        it.tooltip = tr("vscode.phitex_stopped_click_for");
        break;
      case "crashed":
        it.text = `$(warning) ${tr("vscode.warning_phitex_stopped")}`;
        it.tooltip = tr("vscode.phitex_engine_stopped_unexpectedly");
        break;
    }
  }

  dispose(): void {
    this.item.dispose();
  }
}
