// The folders' content script (page world, from the page's start; bundled
// to dist/folders.js): on the project dashboard (/project, /project/owned,
// /project/tags/<id>, ...), not in the editor (/project/<24 hex id>).
//
// Its settings are the extension's (the popup's, chrome.storage), which the
// page's world can't read: dashboard.ts, in the content scripts' world,
// keeps a copy in the page's localStorage, read here at once (the rows
// hidden from React's first render), and posts each change; and is asked
// here to save the tip turned off.

import "./lang.ts";
import { folderConsent, folderTip, searchTip } from "./intro.ts";
import { mount } from "./ui.ts";
import { readLocal } from "../common/format.ts";
import { lang } from "../common/viewer/i18n/index.ts";
import { chosenLang, overleafLang } from "../lang.ts";

/** As dashboard.ts writes it. */
type Settings = { on: boolean; status: boolean; hide: boolean; tip: boolean; searchTip: boolean; accepted: boolean; license: string };
const KEY = "phitex:dashboard";

/** The defaults, as the popup's. */
const DEFAULTS: Settings = { on: true, status: false, hide: false, tip: true, searchTip: true, accepted: false, license: "" };

function stored(): Settings {
  // (the bridge's copy, format 1 (dashboard.ts); one lacking a newer setting: its default)
  return { ...DEFAULTS, ...readLocal<Partial<Settings>>(KEY, 1) };
}

if (!/^\/project\/([0-9a-f]{24}|mock)/.test(location.pathname)) {
  let now = stored();
  /** What the bridge saves for the page (dashboard.ts). */
  const tell = (m: object) => window.postMessage({ src: "phitex-folders", ...m }, location.origin);
  let unmount: (() => void) | null = null;
  const start = () => {
    unmount?.();
    unmount = now.on
      ? mount({
          // (the extension's terms, one acceptance with ⚡ Instant's: accepted here, saved by the bridge)
          ask: (exists) => folderConsent({ accepted: now.accepted, license: now.license, accept: () => tell({ accept: true }) }, exists),
          accepted: () => now.accepted,
          status: now.status,
          hideStorage: now.hide,
          drawn: (v) => {
            if (now.tip) folderTip(v, () => tell({ tipOff: true }));
            if (now.searchTip) searchTip(v, () => tell({ searchTipSeen: true }));
          },
        })
      : null;
  };
  start();
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.src !== "phitex-dashboard") return;
    // (the language the page was made in is the copy's of the last visit, read
    // before this one was written: a Language changed since, or Overleaf's,
    // and the page is made again in it, the copy now the new one)
    const l = e.data.settings as { lang?: string; olLang?: string };
    if (chosenLang(l.lang, overleafLang() ?? l.olLang) !== lang()) return location.reload();
    const s = { ...DEFAULTS, ...(e.data.settings as Partial<Settings>) };
    const again = s.on !== now.on || s.status !== now.status || s.hide !== now.hide;
    now = s;
    if (again) start();
  });
}
