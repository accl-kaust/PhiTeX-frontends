// The extensions' words (PhiTeX's string tables, phitex/viewer/src/i18n:
// one per language; phitex/viewer/test/i18n.test.ts checks the tables
// themselves): every key is used by the viewer or an extension; no English
// literal is left where a person reads it (phitex/viewer/tools/i18n-lint.mjs,
// its allowlist i18n-allow.json); and the manifest's _locales and VS Code's
// package.nls*.json are what the tables make (tools/build/i18n.mjs).

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { table } from "../../phitex/viewer/src/i18n/index.ts";
import { lint } from "../../phitex/viewer/tools/i18n-lint.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const walk = (d: string, out: string[] = []): string[] => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) {
      if (f.name !== "common" && f.name !== "node_modules") walk(p, out);
    } else if (f.name.endsWith(".ts")) out.push(p);
  }
  return out;
};
/** The extensions' sources (not PhiTeX's, which apps/overleaf/src/common reaches through a link). */
const ours = [...walk(path.join(root, "apps/overleaf/src")), ...walk(path.join(root, "apps/vscode/src")), ...walk(path.join(root, "common/src")).filter((f) => !f.includes("/viewer/"))];

test("every key is used by the viewer or an extension", () => {
  const viewer = [...walk(path.join(root, "phitex/viewer/src")), path.join(root, "phitex/crates/cli/viewer/cli.ts"), path.join(root, "phitex/crates/cli/viewer/dir.ts")];
  const text = [...ours, ...viewer, path.join(root, "apps/overleaf/popup.html"), path.join(root, "apps/vscode/package.json")]
    .filter((f) => !f.includes("/i18n/"))
    .map((f) => fs.readFileSync(f, "utf8"))
    .join("\n");
  const unused = Object.keys(table("en")).filter((k) => !/^changes\.kind_|^manifest\./.test(k) && !text.includes(`"${k}"`) && !text.includes(`%${k}%`));
  assert.deepEqual(unused, []);
});

test("no English literal is left where a person reads it", () => {
  const allow = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "i18n-allow.json"), "utf8"));
  const found = lint(ours, allow).map((x: { file: string; line: number; text: string; why: string }) => `${path.relative(root, x.file)}:${x.line} (${x.why}) ${x.text}`);
  assert.deepEqual(found, []);
});

test("the manifest's _locales and VS Code's package.nls files are what the tables make", () => {
  execFileSync(process.execPath, [path.join(root, "tools/build/i18n.mjs"), "--check"], { stdio: "pipe" });
  const m = JSON.parse(fs.readFileSync(path.join(root, "apps/overleaf/manifest.base.json"), "utf8"));
  for (const k of ["name", "description"]) assert.match(m[k], /^__MSG_\w+__$/);
  assert.equal(m.default_locale, "en");
  for (const l of fs.readdirSync(path.join(root, "apps/overleaf/_locales"))) {
    const msgs = JSON.parse(fs.readFileSync(path.join(root, "apps/overleaf/_locales", l, "messages.json"), "utf8"));
    // (the stores' limits: a name of 75 characters, a description of 132)
    assert.ok(msgs.name.message.length <= 75, `${l}: name over 75 characters`);
    assert.ok(msgs.description.message.length <= 132, `${l}: description over 132 characters`);
  }
});
