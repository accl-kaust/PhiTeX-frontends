// A preview tab VS Code opens at a place (Ctrl+click or a middle click on a
// link: extension.ts's tabsAt, the webview with PHITEX_AT) offers what the
// preview does: Changes (Diff and Blame) included. Its webview builds the
// panel with them, and the extension host answers its Changes' asks
// (compareHost: the compare's texts, its own core, View log, a diff saved)
// as it answers the preview's; before, the tab had no Changes at all, and
// a compare it asked for was answered by no one.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const webview = readFileSync(new URL("../../apps/vscode/src/webview.ts", import.meta.url), "utf8");
const extension = readFileSync(new URL("../../apps/vscode/src/extension.ts", import.meta.url), "utf8");

/** The source of the call `name(` … its closing parenthesis. */
function callOf(src: string, from: number): string {
  let depth = 0;
  for (let i = src.indexOf("(", from); i < src.length; i++) {
    if (src[i] === "(") depth++;
    if (src[i] === ")" && --depth === 0) return src.slice(from, i + 1);
  }
  throw new Error("unbalanced");
}

test("the webview's panel offers Blame and Changes whether or not it was opened at a place", () => {
  const panel = callOf(webview, webview.indexOf("new Panel("));
  const blame = /\n {4}blame: ([^\n]*)/.exec(panel)?.[1] ?? "";
  const changes = /\n {4}changes: ([^\n]*)/.exec(panel)?.[1] ?? "";
  assert.ok(blame && changes, "the panel's blame and changes options");
  assert.doesNotMatch(blame, /startAt/, "Blame not left out of a tab opened at a place");
  assert.doesNotMatch(changes, /startAt/, "Changes not left out of a tab opened at a place");
  assert.doesNotMatch(webview, /still starting/, "no Diff that refuses while a preview starts");
});

test("a tab opened at a place has the preview's asks answered (compareHost), and closes them with it", () => {
  const at = extension.indexOf("function tabsAt(");
  const body = extension.slice(at, extension.indexOf("\n}\n", at));
  const made = /const (\w+) = relay\(v, /.exec(body);
  assert.ok(made, "the tab's relay");
  const asks = /const (\w+) = asks\(v\)/.exec(body);
  assert.ok(asks, "the tab's own asks answered as the preview's");
  assert.match(body, new RegExp(`v\\.onDidDispose\\(\\(\\) => \\([^\\n]*${asks![1]}\\.dispose\\(\\)`), "and let go of when the tab closes");
  // (each preview, the Wasm engine's and the watch's, gives its tabs the asks it answers for itself)
  const calls = [...extension.matchAll(/\btabsAt\((ctx\.extensionUri|ext), view, [^\n]*/g)].map((m) => callOf(m[0], 0));
  assert.equal(calls.length, 2, "both previews open tabs");
  for (const c of calls) assert.match(c, /, asks\)$/, `tabsAt(…) given the preview's asks: ${c}`);
  assert.equal([...extension.matchAll(/^ {4}asks\(view\),$/gm)].length, 2, "the same asks the preview's own");
});
