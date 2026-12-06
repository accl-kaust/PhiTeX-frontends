// The toolbar popup: the extension's settings, in chrome.storage.local (the
// content script follows changes live), and actions on the open Overleaf tab.

import { resetAll, usable } from "./settings.ts";
import { ENGINES } from "./common/viewer/engines.ts";
import "./platform.ts";
import { type PackMeta, DEFAULT_CAP_MB, allMeta, capBytes, clearPacks, evict, kvGet, kvSet } from "./common/packstore.ts";
import { type Ahead, setAheadOff } from "./common/prefetch.ts";
import { TERMS } from "./terms.ts";
import { reportRow } from "./report.ts";
import { platform } from "./common/platform.ts";
import { graphStats, graphsOn, setGraphsOn } from "./common/wasm/graphs.ts";
import { AUTO, LANGS, LANG_NAMES, dir, lang, tr, type Key } from "./common/viewer/i18n/index.ts";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The page's words in the language popup-boot.ts chose (each element's data-i18n key; data-i18n-title its tooltip's). */
function translate(): void {
  document.documentElement.lang = lang();
  document.documentElement.dir = dir();
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) el.textContent = tr(el.dataset.i18n as Key);
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-title]")) el.title = tr(el.dataset.i18nTitle as Key);
  // (the footer's license link where {link} is in its sentence)
  const link = $("footerlicense").querySelector("a")!;
  link.textContent = tr("terms.full_license");
  const [before, after] = tr("popup.footer_license", { link: "\u0000" }).split("\u0000");
  $("footerlicense").replaceChildren(before, link, after ?? "");
}
translate();

/** The Language setting: kept as "lang" (content.ts and popup-boot.ts read it); Overleaf's tabs take it when reloaded, this popup at once. */
async function languageRow(): Promise<void> {
  const sel = $<HTMLSelectElement>("lang");
  const { lang: pref } = await chrome.storage.local.get("lang");
  sel.replaceChildren(...[[AUTO, tr("panel.language_auto")], ...LANGS.map((l) => [l, LANG_NAMES[l]])].map(([v, label]) => Object.assign(document.createElement("option"), { value: v, textContent: label })));
  sel.value = typeof pref === "string" && pref ? pref : AUTO;
  sel.onchange = async () => {
    await chrome.storage.local.set({ lang: sel.value });
    location.reload();
  };
}
void languageRow();

async function activeOverleafTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.url && /^https:\/\/www\.overleaf\.com\/project\//.test(tab.url) ? tab : undefined;
}

function seg(id: string, value: string, onPick: (v: string) => void): void {
  const el = $(id);
  for (const b of el.querySelectorAll<HTMLButtonElement>("button")) {
    b.setAttribute("aria-pressed", String(b.dataset.v === value));
    b.onclick = () => {
      for (const o of el.querySelectorAll("button")) o.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-pressed", "true");
      onPick(b.dataset.v!);
    };
  }
}

async function render(): Promise<void> {
  const s = await chrome.storage.local.get(["enabled", "view", "panel", "tipOff", "newsOff", "othersOff", "accepted", "engine", "engines", "follow", "folders", "statusColumn", "hideData", "foldersTipOff"]);
  const accepted = s.accepted === TERMS;
  $<HTMLElement>("version").textContent = chrome.runtime.getManifest().version;
  const enabled = $<HTMLInputElement>("enabled");
  enabled.checked = s.enabled !== false;
  enabled.onchange = () => chrome.storage.local.set({ enabled: enabled.checked });
  seg("view", s.view === "phitex" ? "phitex" : "pdf", (v) => {
    void chrome.storage.local.set({ view: v });
    $("viewnote").textContent = v === "phitex" && !accepted ? tr("popup.instant_will_ask_you") : "";
  });
  seg("follow", (s.follow as string | undefined) ?? "cursor", (v) => void chrome.storage.local.set({ follow: v }));
  // (the engines that run, from ENGINES: one not ready yet is not offered, and a choice of it made before reads as Auto)
  for (const [v, e] of Object.entries(ENGINES)) if (e.ready) $("engine").insertAdjacentHTML("beforeend", `<button data-v="${v}">${e.label}</button>`);
  seg("engine", usable((s.engine as string | undefined) ?? "auto"), (v) => void chrome.storage.local.set({ engine: v }));
  // (projects given their own engine, from the card's buttons: they keep it; cleared here)
  const own = Object.keys((s.engines as Record<string, string> | undefined) ?? {}).length;
  const note = $("enginenote");
  note.textContent = own ? `${tr("popup.n_projects_own_engine", { n: own })} ` : "";
  if (own) {
    const b = document.createElement("button");
    b.className = "btn";
    b.textContent = tr("popup.use_this_setting_for");
    b.onclick = async () => {
      await chrome.storage.local.remove("engines");
      void render();
    };
    note.append(b);
  }
  const tips = $<HTMLInputElement>("tips");
  tips.checked = !s.tipOff;
  tips.onchange = () => chrome.storage.local.set({ tipOff: !tips.checked });
  const folders = $<HTMLInputElement>("folders"), status = $<HTMLInputElement>("status"), hideData = $<HTMLInputElement>("hidedata"), foldersTip = $<HTMLInputElement>("folderstip");
  folders.checked = s.folders !== false;
  status.checked = s.statusColumn === true;
  hideData.checked = s.hideData === true;
  status.disabled = hideData.disabled = !folders.checked;
  folders.onchange = () => {
    status.disabled = hideData.disabled = !folders.checked;
    void chrome.storage.local.set({ folders: folders.checked });
  };
  status.onchange = () => chrome.storage.local.set({ statusColumn: status.checked });
  hideData.onchange = () => chrome.storage.local.set({ hideData: hideData.checked });
  foldersTip.checked = !s.foldersTipOff;
  foldersTip.onchange = () => chrome.storage.local.set({ foldersTipOff: !foldersTip.checked });
  const others = $<HTMLInputElement>("others");
  others.checked = !s.othersOff;
  others.onchange = () => chrome.storage.local.set({ othersOff: !others.checked });
  void cacheStats();
  const news = $<HTMLInputElement>("news");
  news.checked = !s.newsOff;
  news.onchange = () => chrome.storage.local.set({ newsOff: !news.checked });
  $("terms").textContent = accepted
    ? tr("popup.you_accepted_that_this")
    : tr("popup.not_accepted_yet_instant");
  $("terms").className = `terms${accepted ? "" : " warn"}`;
  const withdraw = $<HTMLButtonElement>("withdraw");
  withdraw.disabled = !accepted;
  withdraw.onclick = async () => {
    await chrome.storage.local.set({ accepted: 0, view: "pdf" });
    void render();
  };
  const tab = await activeOverleafTab();
  for (const id of ["whatsnew", "tour"]) {
    const b = $<HTMLButtonElement>(id);
    b.disabled = !tab || !enabled.checked;
    b.onclick = async () => {
      if (!tab?.id) return;
      await chrome.tabs.sendMessage(tab.id, { type: id === "tour" ? "phitex-tour" : "phitex-news" });
      window.close();
    };
  }
  $("tabnote").textContent = tab ? "" : tr("popup.open_overleaf_project_use");
  // (for a bug report, whatever state the tab is in: its own lines, or, with no Overleaf
  // project open (or its page not answering), the extension's and the browser's)
  const dbg = $<HTMLButtonElement>("debuginfo");
  const info = async () => {
    const m = chrome.runtime.getManifest();
    const own = `PhiTeX Instant ${m.version_name ?? m.version}\nbrowser: ${navigator.userAgent}\n`;
    const fromTab = tab?.id ? ((await chrome.tabs.sendMessage(tab.id, { type: "phitex-debug-info" }).catch((e: unknown) => `${own}the Overleaf tab didn't respond: ${e}\n`)) as string | undefined) : undefined;
    return fromTab ?? `${own}no Overleaf project open in this tab\n`;
  };
  // (and how to send it: a GitHub issue or an email, drafted with it, sent by the person)
  $("reportrow").replaceChildren(reportRow(info));
  dbg.onclick = async () => {
    const text = await info();
    await navigator.clipboard.writeText(text).then(
      () => (dbg.textContent = tr("popup.copied")),
      () => (dbg.textContent = tr("popup.couldn_t_copy")),
    );
  };
  // (two clicks: the second, within 4 s, confirms)
  const reset = $<HTMLButtonElement>("reset");
  let armed: ReturnType<typeof setTimeout> | null = null;
  reset.onclick = async () => {
    if (!armed) {
      reset.textContent = tr("popup.click_again_reset");
      reset.classList.add("confirm");
      armed = setTimeout(() => {
        armed = null;
        reset.textContent = tr("popup.reset_extension");
        reset.classList.remove("confirm");
      }, 4000);
      return;
    }
    clearTimeout(armed);
    armed = null;
    await resetAll();
    reset.textContent = tr("popup.reset");
    reset.classList.remove("confirm");
    void render();
  };
}

/** The packs kept in this browser (packstore.ts): how many, how big, the cap, the ones fetched ahead (prefetch.ts), and a clear. */
async function cacheStats(): Promise<void> {
  const out = $("cachestats"), btn = $<HTMLButtonElement>("cacheclear"), aheadNote = $("aheadnote");
  const all = await allMeta().catch(() => new Map<string, PackMeta>());
  let bytes = 0;
  for (const m of all.values()) bytes += m.bytes;
  const mb = (b: number) => (b < 10 * 1048576 ? (b / 1048576).toFixed(1) : String(Math.round(b / 1048576)));
  const cap = await capBytes().catch(() => DEFAULT_CAP_MB * 1048576);
  out.textContent = all.size ? tr("overleaf.packs_mb_downloaded_once", { packs: all.size, size: mb(bytes), cap: mb(cap) }) : tr("popup.empty_packages_are_downloaded");
  seg("cachecap", String(Math.round(cap / 1048576)), (v) => void kvSet("capMB", +v).then(() => evict()).then(cacheStats));
  const sw = $<HTMLInputElement>("ahead");
  sw.checked = !(await kvGet<boolean>("aheadOff").catch(() => false));
  sw.onchange = async () => {
    await setAheadOff(!sw.checked);
    if (sw.checked) void chrome.runtime.sendMessage({ type: "prefetch" });
    void cacheStats();
  };
  const { ahead: a } = (await chrome.storage.local.get("ahead")) as { ahead?: Ahead };
  aheadNote.textContent = !sw.checked || !a?.total ? "" : a.state === "full" ? tr("popup.have_of_total_limit", { have: a.have, total: a.total }) : a.have >= a.total ? tr("popup.all_ready", { total: a.total }) : tr(a.state === "running" ? "popup.have_of_total_downloading" : "popup.have_of_total_ready", { have: a.have, total: a.total });
  // (the projects' engine states, graphs.ts: on by default; off drops them)
  const graph = $<HTMLInputElement>("graph");
  graph.checked = await graphsOn(platform().kv);
  const g = await graphStats(platform().kv).catch(() => ({ entries: 0, bytes: 0 }));
  $("graphnote").textContent = graph.checked && g.entries ? tr("popup.entries_kept_mb", { n: g.entries, size: mb(g.bytes) }) : "";
  graph.onchange = async () => {
    await setGraphsOn(platform().kv, graph.checked).catch(() => undefined);
    void cacheStats();
  };
  btn.disabled = !all.size;
  btn.onclick = async () => {
    btn.disabled = true;
    await clearPacks().catch(() => undefined);
    void cacheStats();
  };
}

void render();
