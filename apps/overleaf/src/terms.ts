// The terms the extension asks for once, before anything of its own is done:
// ⚡ Instant's first use, or the first folder (which makes a project in the
// user's account). It is unofficial and experimental, provided as is. One
// acceptance for both (chrome.storage's `accepted`: this version of them),
// withdrawn in the popup for both. No imports: the dashboard's page script
// bundles it, the content scripts and the popup load it.

/** The terms' version: bump it to ask again. */

import { tr } from "./common/viewer/i18n/index.ts";
export const TERMS = 1;

/** What the user ticks. */
export const AGREE = tr("terms.i_understand_this_unofficial");

/** The licence and the warranty, as the dialogs say them (`license`: the full licence's address). */
export function asIs(license: string): DocumentFragment {
  const a = Object.assign(document.createElement("a"), { href: license, target: "_blank", rel: "noopener", textContent: tr("terms.full_license") });
  const f = document.createDocumentFragment();
  // (the link where {link} is in the sentence)
  const [before, after] = tr("terms.free_software_link", { link: "\u0000" }).split("\u0000");
  f.append(before, a, after ?? "");
  return f;
}
