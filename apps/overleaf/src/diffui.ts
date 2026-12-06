// Changes in Overleaf's PDF toolbar: one ± Changes button (Overleaf's own
// toolbar markup) beside the download, in place of Compare's and Blame's
// two; the popover under it is the viewer's (changes.ts), Diff and Blame as
// one, its history Overleaf's (blame.ts, olhistory.ts). Hovering it peeks,
// a click keeps it on. While a diff is on the pages, the popover closed,
// Changes puts its chip after the button ("Comparing v8", ✕ Stop): the
// toolbar placed again as the group changes size (`refit`), so what gives
// way on a narrow toolbar counts it (content-main.ts tick: tight leaves
// ✕ Stop alone).

import type { Panel } from "./common/viewer/panel.ts";
import { CHANGES_BUTTON_CSS } from "./common/viewer/changes.ts";
import { html } from "./dom.ts";
import { tr } from "./common/viewer/i18n/index.ts";
export function changesButton(host: HTMLElement, panel: Panel, refit?: () => void): void {
  if (host.querySelector("#phitex-changes") || !panel.changes) return;
  if (!document.getElementById("phitex-changes-css")) {
    const st = document.createElement("style");
    st.id = "phitex-changes-css";
    st.textContent = `${CHANGES_BUTTON_CSS}
#phitex-changes { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
#phitex-changes .chg-glyph { font: 600 15px ui-monospace, monospace; line-height: 1; }
#phitex-changes.on { background: var(--toolbar-btn-hover-bg-color, rgba(127,127,127,.18)); }
.btn-group:has(> #phitex-changes) { align-items: center; }`;
    document.head.append(st);
  }
  const g = document.createElement("div");
  g.className = "btn-group";
  g.replaceChildren(html`<button type="button" id="phitex-changes" aria-label="${tr("diffui.changes")}" title="${tr("diffui.changes_see_what_changed")}" aria-pressed="false" class="pdf-toolbar-btn toolbar-item btn btn-link"><span class="chg-glyph" aria-hidden="true">±</span><span class="button-content">${tr("diffui.changes")}</span><span class="chg-badge" id="phitex-changes-n"></span></button>`);
  host.append(g);
  panel.changes.attach(g.querySelector<HTMLElement>("#phitex-changes")!, g.querySelector<HTMLElement>("#phitex-changes-n")!);
  // (its chip come or gone, its count grown: the toolbar placed again at the next frame, not inside the observer)
  if (refit && typeof ResizeObserver === "function") new ResizeObserver(() => requestAnimationFrame(refit)).observe(g);
}
