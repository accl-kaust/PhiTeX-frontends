// Overleaf's "Open PDF in separate tab": the detached tab has no editor, so
// it mirrors the editor tab's session. The editor tab sends everything its
// sink is told (remote.ts's tee); the detached tab asks for the pages it
// scrolls to. One BroadcastChannel a project, between the two tabs' content
// scripts.
//
// A page's drawing is a canvas (the strips composed, strips.ts), which no
// channel carries: the editor tab sends a page without it (mirrorOut), and
// the detached tab composes its own from the same strips, at its own zoom
// and over the part of the page in its own view, asking the editor tab's
// core for them (core asks, answered by `cored`).
//
// Changes (Diff and Blame) in the detached tab are the editor tab's work
// too, as the pages are: its Diff runs the editor tab's compare (its core
// typesets the marked-up document, whose pages come here told with `doc`
// "diff" and are drawn from that document's strips), and Blame reads the
// editor tab's texts and its pages' glyphs; each asked by a `call`
// (serveCalls there, remoteCalls here).

import type { CoreReq, CoreRes, CoreTransport, PageImage, PreviewSink } from "./common/viewer/session.ts";
import { apply, tee, type Told } from "./common/viewer/remote.ts";

export { tee };

/** Detached → editor. */
export type Ask =
  | { t: "hello" }
  | { t: "need"; k: number }
  | { t: "page"; k: number }
  | { t: "goto"; file: string; line: number; col?: number }
  | { t: "sync"; k: number; x: number; y: number }
  | { t: "bye" }
  /** A request for the editor tab's core (a page's frame, its strips), answered by `cored` with the same id; `doc` "diff": the compare's marked-up document's. */
  | { t: "core"; id: string; op: CoreReq; doc?: Doc }
  /** A call of the editor tab's (serveCalls' `m`, its arguments `a`): taken at once (`took`), answered by `called`, its callbacks' calls told by `back` meanwhile. */
  | { t: "call"; id: string; m: string; a: unknown[] };

/** Another document of the editor tab's core than the editor's own: Changes' Diff's marked-up one. */
export type Doc = "diff";

/** Editor → detached: a `core` ask's answer. */
export type Cored = { t: "cored"; id: string; res: CoreRes };

/** Editor → detached: a `call` taken (by editor tab `by`), its callback `n` called with `a`, its answer (or why not), and editor tab `by` going (the calls it took never answered). */
export type Called = { t: "took"; id: string; by: string } | { t: "back"; id: string; n: number; a: unknown[] } | { t: "called"; id: string; ok: true; res: unknown } | { t: "called"; id: string; ok: false; error: string } | { t: "down"; by: string };

export const channel = (project: string) => new BroadcastChannel(`phitex:${project}`);

/** A page told without its drawing (what the detached tab draws itself): its size and links. */
type Stub = Pick<PageImage, "w" | "h" | "links">;

/**
 * The editor tab's side of `ch` for tee: every sink call as it is, but a
 * page's without its canvas (it doesn't clone: the call was dropped, and the
 * detached tab stayed blank); `doc`: the document whose session it is (a
 * page told so is drawn from that document's strips).
 */
export function mirrorOut(ch: BroadcastChannel, doc?: Doc): { postMessage(m: Told): void } {
  return {
    postMessage(m) {
      if (m.t === "sink" && m.m === "page" && m.a[0]) {
        const { w, h, links } = m.a[0] as PageImage;
        m = { ...m, a: [{ w, h, links } satisfies Stub, ...m.a.slice(1)], ...(doc ? { doc } : {}) };
      }
      ch.postMessage(m);
    },
  };
}

/** The editor tab's answer to a detached tab's `core` ask, from `t` (the pages' transport; none yet: not ok). */
export async function answer(ch: BroadcastChannel, a: Extract<Ask, { t: "core" }>, t: CoreTransport | undefined): Promise<void> {
  const res: CoreRes = t ? await t.request(a.op).catch(() => ({ ok: false })) : { ok: false };
  // (a page's drawing never goes: the detached tab asks frames and strips, plain bytes)
  delete res.canvas;
  ch.postMessage({ t: "cored", id: a.id, res } satisfies Cored);
}

/** How long a `core` ask waits for the editor tab (gone, or not started: not ok). */
const CORE_WAIT_MS = 20_000;

/** The editor tab's core, over `ch`: for the detached tab's own StripPages (`doc`: that document's, the editor's own if none). */
export function remoteCore(ch: BroadcastChannel, doc?: Doc): CoreTransport {
  const me = Math.random().toString(36).slice(2);
  let n = 0;
  const waiting = new Map<string, (r: CoreRes) => void>();
  ch.addEventListener("message", (e: MessageEvent<Cored>) => {
    if (e.data?.t !== "cored") return;
    const ok = waiting.get(e.data.id);
    // (two editor tabs of the project both answer: the first wins)
    if (ok) waiting.delete(e.data.id), ok(e.data.res);
  });
  return {
    request(op) {
      const id = `${me}:${++n}`;
      return new Promise((ok) => {
        waiting.set(id, ok);
        ch.postMessage({ t: "core", id, op, ...(doc ? { doc } : {}) } satisfies Ask);
        setTimeout(() => waiting.delete(id) && ok({ ok: false, json: { error: "the editor tab didn't answer" } }), CORE_WAIT_MS);
      });
    },
  };
}

/**
 * In the detached tab: the editor tab's sink calls, applied to ours. A page
 * (told without its drawing) is drawn here by `draw` (this tab's
 * StripPages' png over remoteCore), then told to the sink; a page told
 * again before an older one's drawing came wins over it.
 */
export function follow(ch: BroadcastChannel, sink: PreviewSink, draw: (k: number, doc?: Doc) => Promise<CoreRes>): void {
  const latest = new Map<number, number>();
  let seq = 0;
  ch.addEventListener("message", (e: MessageEvent<Told>) => {
    // (the editor tab (re)started after us: say hello again)
    if (e.data?.t === "up") return ch.postMessage({ t: "hello" } satisfies Ask);
    if (e.data?.t === "sink" && e.data.m === "page" && e.data.a[0]) {
      const [, k, n, hash] = e.data.a as [Stub, number, number, string | null | undefined];
      const mine = ++seq;
      latest.set(k, mine);
      void draw(k, (e.data as { doc?: Doc }).doc).then((r) => {
        // (not drawn (the editor tab gone): the page as it was; asked again when it is wanted)
        if (latest.get(k) !== mine || !r.ok || !r.canvas || !r.size) return;
        sink.page({ canvas: r.canvas, w: r.size[0], h: r.size[1], links: r.links }, k, n, hash);
      });
      return;
    }
    apply(sink, e.data);
  });
  ch.postMessage({ t: "hello" } satisfies Ask);
  addEventListener("pagehide", () => ch.postMessage({ t: "bye" } satisfies Ask));
}

/** How long a `call` waits to be taken by an editor tab (none open, or one too old to know it: why not, said). */
const TAKE_MS = 5_000;

/**
 * The editor tab's calls, over `ch` (the detached tab's side): `call(m, a,
 * backs)` resolves with its answer, rejects with why not (no editor tab
 * took it, the editor tab closed before answering, its own error); `backs`
 * are called as the editor tab calls them (a diff's progress, its counts).
 */
export function remoteCalls(ch: BroadcastChannel): (m: string, a?: unknown[], backs?: ((...a: never[]) => void)[]) => Promise<unknown> {
  const me = Math.random().toString(36).slice(2);
  let n = 0;
  const waiting = new Map<string, { took: string | null; backs: ((...a: unknown[]) => void)[]; ok(r: unknown): void; no(e: Error): void }>();
  ch.addEventListener("message", (e: MessageEvent<Called>) => {
    const d = e.data;
    if (d?.t === "down") {
      for (const [id, w] of waiting) if (w.took === d.by) waiting.delete(id), w.no(new Error("the editor tab was closed: open the project in a tab again"));
      return;
    }
    if (d?.t !== "took" && d?.t !== "back" && d?.t !== "called") return;
    const w = waiting.get(d.id);
    if (!w) return;
    if (d.t === "took") w.took ??= d.by;
    else if (d.t === "back") w.backs[d.n]?.(...d.a);
    // (two editor tabs of the project both answer: the first wins)
    else (waiting.delete(d.id), d.ok ? w.ok(d.res) : w.no(new Error(d.error)));
  });
  return (m, a = [], backs = []) =>
    new Promise((ok, no) => {
      const id = `${me}:${++n}`;
      const w = { took: null as string | null, backs: backs as ((...a: unknown[]) => void)[], ok, no };
      waiting.set(id, w);
      ch.postMessage({ t: "call", id, m, a } satisfies Ask);
      setTimeout(() => !w.took && waiting.delete(id) && no(new Error("the editor tab didn't answer: keep the project open in a tab of its own")), TAKE_MS);
    });
}

/** What serveCalls answers: by name, each given the call's arguments and its callbacks (`back(n, ...a)`). */
export type Served = Record<string, (a: unknown[], back: (n: number, ...a: unknown[]) => void) => unknown>;

/** The editor tab's side of remoteCalls: each `call` taken at once, then answered from `served`; this tab going told (`down`). */
export function serveCalls(ch: BroadcastChannel, served: Served): void {
  const me = Math.random().toString(36).slice(2);
  ch.addEventListener("message", (e: MessageEvent<Ask>) => {
    const a = e.data;
    if (a?.t !== "call") return;
    const f = served[a.m];
    if (!f) return;
    ch.postMessage({ t: "took", id: a.id, by: me } satisfies Called);
    const back = (n: number, ...x: unknown[]) => {
      try {
        ch.postMessage({ t: "back", id: a.id, n, a: x } satisfies Called);
      } catch {
        /* (a value that doesn't clone: not told) */
      }
    };
    void (async () => f(a.a, back))().then(
      (res) => ch.postMessage({ t: "called", id: a.id, ok: true, res: res ?? null } satisfies Called),
      (err: unknown) => ch.postMessage({ t: "called", id: a.id, ok: false, error: (err as Error)?.message ?? String(err) } satisfies Called),
    );
  });
  addEventListener("pagehide", () => ch.postMessage({ t: "down", by: me } satisfies Called));
}
