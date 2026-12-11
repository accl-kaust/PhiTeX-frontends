// The extensions' store and manifest words from PhiTeX's string tables
// (phitex/viewer/src/i18n: the interface's, one per language): the browser
// extension's _locales/<lang>/messages.json (the manifest's __MSG_*__:
// manifest.* keys) and VS Code's package.nls.json and package.nls.<lang>.json
// (package.json's %vscodepkg.*%: its commands' titles, its settings'
// descriptions, shown in VS Code's display language).
//
//   node tools/build/i18n.mjs           # write them (apps/overleaf/_locales, apps/vscode/package.nls*.json)
//   node tools/build/i18n.mjs --check   # fail if they are not what the tables make (test/unit/i18n.test.ts)
import fs from "node:fs";
import path from "node:path";
import { LANGS, table } from "../../phitex/viewer/src/i18n/index.ts";

const root = path.resolve(import.meta.dirname, "../..");
const check = process.argv.includes("--check");
// (each language's folder: Chrome's locale codes; VS Code's file suffixes)
const CHROME = { en: "en", ar: "ar", "zh-CN": "zh_CN", hi: "hi", es: "es" };
const VSCODE = { ar: "ar", "zh-CN": "zh-cn", hi: "hi", es: "es" };
const files = new Map();
for (const l of LANGS) {
  const t = table(l);
  const messages = Object.fromEntries(
    Object.entries(t)
      .filter(([k]) => k.startsWith("manifest."))
      .map(([k, v]) => [k.slice("manifest.".length), { message: v }]),
  );
  files.set(`apps/overleaf/_locales/${CHROME[l]}/messages.json`, messages);
  const nls = Object.fromEntries(Object.entries(t).filter(([k]) => k.startsWith("vscodepkg.")));
  files.set(l === "en" ? "apps/vscode/package.nls.json" : `apps/vscode/package.nls.${VSCODE[l]}.json`, nls);
}
let stale = 0;
for (const [rel, obj] of files) {
  const text = `${JSON.stringify(obj, null, 2)}\n`;
  const file = path.join(root, rel);
  if (check) {
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) (stale++, console.error(`${rel} is not what the tables make: run node tools/build/i18n.mjs`));
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
}
if (stale) process.exit(1);
