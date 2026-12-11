// The folders' language, before any of their modules make their words
// (main.ts imports this first): the Language setting and the Overleaf
// language the editor last said, as dashboard.ts copies them into the
// page's storage, else this page's own (lang.ts).

import { setLang } from "../common/viewer/i18n/index.ts";
import { readLocal } from "../common/format.ts";
import { chosenLang, overleafLang } from "../lang.ts";

const s = readLocal<{ lang?: string; olLang?: string }>("phitex:dashboard", 1) ?? {};
setLang(chosenLang(s.lang, overleafLang() ?? s.olLang));
