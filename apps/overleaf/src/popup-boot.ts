// The popup's language before its page is made (popup.html loads this, then
// popup.ts): the Language setting, else the Overleaf interface language the
// last Overleaf tab said (lang.ts), else English.
import { chosenLang } from "./lang.ts";

const { lang, olLang } = await chrome.storage.local.get(["lang", "olLang"]);
(globalThis as { __PHITEX_LANG__?: string }).__PHITEX_LANG__ = chosenLang(lang, olLang as string | undefined);
await import("./popup.ts");
