// The extension's interface language (phitex/viewer/src/i18n): the
// Language setting ("lang" in chrome.storage: "auto" or a language), else
// Overleaf's own interface language. Overleaf says it in its ol-i18n meta
// (currentLangCode), else in <html lang>; content.ts reads them on the
// editor's page (and keeps the answer as "olLang"), the folders on the
// dashboard's. Any language PhiTeX has no table for is English.

/** Overleaf's interface language as `doc` says it, or null. */
export function overleafLang(doc: Document = document): string | null {
  const meta = doc.querySelector('meta[name="ol-i18n"]')?.getAttribute("content");
  if (meta)
    try {
      const code = (JSON.parse(meta) as { currentLangCode?: string }).currentLangCode;
      if (code) return code;
    } catch {
      // (not JSON: the page's <html lang>)
    }
  return doc.documentElement.getAttribute("lang");
}

/** The language to use: the setting `pref` unless it is "auto" or unset, else Overleaf's `ol`, else English. */
export function chosenLang(pref: unknown, ol: string | null | undefined): string {
  return typeof pref === "string" && pref && pref !== "auto" ? pref : (ol ?? "en");
}
