// Projects' binary files (figures, PDFs, fonts) kept in this browser, in
// the extension's IndexedDB (the engine's page's origin, never Overleaf's),
// each by its content hash, Overleaf's own (history-v1's: git's blob hash,
// checked before it is kept): a project opened again fetches only the
// files that changed, and a file two projects share is kept once. Past
// the cap the least recently used go first.

import { platform } from "./common/platform.ts";
import { blobHash } from "./projectfiles.ts";

const BLOBS = "files.blobs",
  META = "files.meta";
/** At most this much kept (bytes). */
export const FILES_CAP = 300 * 1048576;

interface Meta {
  bytes: number;
  /** Last used (ms since the epoch). */
  used: number;
}

const kv = () => platform().kv;

/** The kept file of hash `hash`, marked used now; undefined if none. */
export async function keptFile(hash: string): Promise<Uint8Array | undefined> {
  const b = await kv().get<Uint8Array>(BLOBS, hash);
  if (b) void kv().write([[META, hash, { bytes: b.byteLength, used: Date.now() } satisfies Meta]]).catch(() => undefined);
  return b;
}

/** Keeps `bytes` under `hash` if it is their hash (else nothing: a file not what its hash says is never kept). */
export async function keepFile(hash: string, bytes: Uint8Array): Promise<boolean> {
  if ((await blobHash(bytes)) !== hash) return false;
  if (await kv().get(META, hash)) return true;
  await kv().write([
    [BLOBS, hash, bytes],
    [META, hash, { bytes: bytes.byteLength, used: Date.now() } satisfies Meta],
  ]);
  evictSoon();
  return true;
}

let evicting: ReturnType<typeof setTimeout> | undefined;
/** The least recently used dropped until the rest fit the cap, once the puts of a moment are in. */
function evictSoon(): void {
  clearTimeout(evicting);
  evicting = setTimeout(() => void evict().catch(() => undefined), 2000);
}

async function evict(cap = FILES_CAP): Promise<void> {
  const all = await kv().all<Meta>(META);
  let total = 0;
  for (const m of all.values()) total += m.bytes;
  if (total <= cap) return;
  const gone: [string, string, undefined][] = [];
  for (const [h, m] of [...all].sort((a, b) => a[1].used - b[1].used)) {
    if (total <= cap) break;
    gone.push([BLOBS, h, undefined], [META, h, undefined]);
    total -= m.bytes;
  }
  await kv().write(gone);
}
