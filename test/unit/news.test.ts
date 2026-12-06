import { test } from "node:test";
import assert from "node:assert/strict";
import { NEWS, compareVersions, said, unseen, type News } from "../../apps/overleaf/src/news.ts";
import { LANGS } from "../../apps/overleaf/src/common/viewer/i18n/langs.ts";

const news: News[] = ["0.3.0", "0.2.1", "0.2.0", "0.1.0"].map((version) => ({ version, date: "", title: version, items: [] }));

test("versions compare as numbers", () => {
  assert.equal(compareVersions("0.10.0", "0.9.0"), 1);
  assert.equal(compareVersions("1.0", "1.0.0"), 0);
  assert.equal(compareVersions("0.2.0", "0.2.1"), -1);
});

test("unseen: newer than what was seen, not newer than what is installed", () => {
  assert.deepEqual(unseen("0.1.0", "0.2.1", news).map((n) => n.version), ["0.2.1", "0.2.0"]);
  assert.deepEqual(unseen("0.3.0", "0.3.0", news), []);
});

test("a note not yet in a language shows its English, never fails", () => {
  const entry: News = { version: "9.9.9", date: "", title: { en: "Title", es: "Título" }, items: [{ en: "Only English." }, "Bare English.", { en: "Both.", ar: "كلاهما." }] };
  assert.equal(said(entry.title, "es"), "Título");
  for (const l of LANGS) {
    assert.equal(said(entry.title, l), l === "es" ? "Título" : "Title");
    assert.equal(said(entry.items[0], l), "Only English.");
    assert.equal(said(entry.items[1], l), "Bare English.");
    assert.equal(said(entry.items[2], l), l === "ar" ? "كلاهما." : "Both.");
  }
});

test("every shipped note has its English, and only the interface's languages", () => {
  for (const n of NEWS)
    for (const t of [n.title, ...n.items]) {
      if (typeof t === "string") continue;
      assert.ok(t.en, `${n.version}: a note without English`);
      for (const l of Object.keys(t)) assert.ok((LANGS as readonly string[]).includes(l), `${n.version}: ${l} is not one of the interface's languages`);
    }
});
