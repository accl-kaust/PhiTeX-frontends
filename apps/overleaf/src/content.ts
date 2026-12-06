// Content scripts cannot be modules: load the real one as a module.
// First its language (the viewer's i18n reads it as it loads,
// phitex/viewer/src/i18n): the Language setting, else Overleaf's own
// interface language or the browser's (lang.ts's overleafLang, written out here: a classic
// script imports nothing), kept for the popup, which has no Overleaf page.
(async () => {
  const meta = document.querySelector('meta[name="ol-i18n"]')?.getAttribute("content");
  let ol: string | null = null;
  try {
    ol = meta ? (JSON.parse(meta) as { currentLangCode?: string }).currentLangCode ?? null : null;
  } catch {
    // (not JSON: the page's <html lang>)
  }
  ol ??= document.documentElement.getAttribute("lang");
  const { lang } = await chrome.storage.local.get("lang");
  if (ol) void chrome.storage.local.set({ olLang: ol });
  // ("auto": the viewer's i18n takes Overleaf's language if it is one of
  // ours other than English, else the browser's languages: langs.ts autoLang)
  const g = globalThis as { __PHITEX_LANG__?: string; __PHITEX_LANG_PREF__?: string; __PHITEX_LANG_HOST__?: string };
  g.__PHITEX_LANG_PREF__ = typeof lang === "string" && lang ? lang : "auto";
  g.__PHITEX_LANG__ = g.__PHITEX_LANG_PREF__;
  g.__PHITEX_LANG_HOST__ = ol ?? undefined;
  await import(chrome.runtime.getURL("dist/content-main.js"));
})();
