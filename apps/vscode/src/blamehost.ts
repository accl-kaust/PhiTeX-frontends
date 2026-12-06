// Blame's host in VS Code's preview (webview.ts gives it to the panel; the
// viewer's blame.ts draws it): the folder's git history, the project's
// sources and their texts now from the extension host (blame.ts there,
// through the relay), the
// pages' places from the session's glyphs. No DOM, no VS Code here: the unit
// test (test/unit/blame.test.ts) runs it against the extension host's own
// answers.

import type { BlameData, BlameHost } from "../../../common/src/viewer/blame.ts";
import type { CoreRes } from "../../../common/src/viewer/session.ts";
import type { Glyph } from "../../../common/src/viewer/sync.ts";
import { tr } from "../../../common/src/viewer/i18n/index.ts";
/**
 * The host, its asks made with `request` (the relay to the extension host),
 * its pages' glyphs and texts the session's. The sources are the extension
 * host's (`vsc-sources`): the session holds no texts with either engine (the
 * editor's buffers go to the engine through its language server), and the
 * pages' glyphs are no list of them (none yet while the first build streams).
 */
export function vscodeBlame(request: (op: object) => Promise<CoreRes>, session: { pageGlyphs(k: number): Promise<Glyph[]> }): BlameHost {
  return {
    async blame(files, o) {
      const r = await request({ op: "blame", files, ...(o ? { ws: o.ws, moved: o.moved, skip: o.skip } : {}) });
      return r.ok ? (r.json as unknown as BlameData) : (r.error ?? tr("vscode.no_git_history_here"));
    },
    glyphs: (k) => session.pageGlyphs(k),
    // (none (an extension host without the op, a main file not found): the files the pages show, the viewer's own fallback)
    async sources() {
      const r = await request({ op: "vsc-sources" });
      const files = r.ok ? (r.json as { files?: unknown } | undefined)?.files : null;
      return Array.isArray(files) ? files.filter((f): f is string => typeof f === "string") : [];
    },
    // (a file's text now, the editor's else the disk's, and the history's head: Blame's quiet recheck after a
    // build or a commit. The session's texts are none here: an edit never reached Blame, a commit neither)
    async text(f) {
      const r = await request({ op: "vsc-source", file: f });
      const t = r.ok ? (r.json as { text?: unknown } | undefined)?.text : undefined;
      return typeof t === "string" ? t : undefined;
    },
    async head() {
      const r = await request({ op: "vsc-head" });
      const h = r.ok ? (r.json as { head?: unknown } | undefined)?.head : null;
      return typeof h === "string" ? h : null;
    },
    goto: (file, line) => void request({ op: "source", file, line, col: 1 }),
  };
}
