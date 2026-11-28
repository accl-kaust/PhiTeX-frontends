// A ZIP reader for Overleaf's project download and the web demo's
// upload: stored and deflated entries (DecompressionStream, native). An
// entry that can't be read is skipped and named (entries.ts's rule): a
// link (a Unix ZIP keeps its target as its bytes, which no TeX reads as
// the file), a FIFO, socket or device, an entry stored another way, one
// damaged, a text file that is not UTF-8; the rest read all the same.

import type { Skipped } from "./entries.ts";

/** The files read as text (the rest are binary: figures, fonts); VS Code's project reading takes the same. latexmk's rc files too (`latexmkrc`, `.latexmkrc`, a `.rc` one of them loads): the session reads them. */
export const TEXT = /\.(tex|ltx|sty|cls|def|cfg|clo|fd|bib|bbl|bst|bbx|cbx|dbx|lbx|ind|idx|ist|txt|aux|dtx|ins|mf|mp|rc)$|(^|\/)\.?latexmkrc$/i;

async function inflate(b: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const out = new Uint8Array(await new Response(s).arrayBuffer());
  // (copied into this script's own memory: in Firefox the Response is the
  // page's, and its bytes refuse this script's reads, e.g. a subarray's
  // "Permission denied to access property constructor")
  const own = new Uint8Array(out.length);
  own.set(out);
  return own;
}

/** The text files of a ZIP, by path, and the binary ones; those that can't be read in `skipped`, each with why. */
/** `onFile`: each file as it is read (its name, its index, the count), for the loading card. */
export async function readZip(buf: ArrayBuffer, onFile?: (name: string, k: number, n: number) => void): Promise<{ files: Record<string, string>; skipped: Skipped[]; binaries: Record<string, Uint8Array> }> {
  const b = new Uint8Array(buf);
  const d = new DataView(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--)
    if (d.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error("not a zip");
  const n = d.getUint16(eocd + 10, true);
  let p = d.getUint32(eocd + 16, true);
  const files: Record<string, string> = {};
  const skipped: Skipped[] = [];
  /** The other files (figures, fonts): their bytes. */
  const binaries: Record<string, Uint8Array> = {};
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  for (let k = 0; k < n; k++) {
    if (d.getUint32(p, true) !== 0x02014b50) throw new Error("bad central directory");
    const madeOn = d.getUint8(p + 5);
    const method = d.getUint16(p + 10, true);
    const csize = d.getUint32(p + 20, true);
    const nlen = d.getUint16(p + 28, true);
    const xlen = d.getUint16(p + 30, true);
    const clen = d.getUint16(p + 32, true);
    const local = d.getUint32(p + 42, true);
    // (a Unix ZIP's file type, in its external attributes' high half)
    const mode = madeOn === 3 ? d.getUint32(p + 38, true) >>> 16 : 0;
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (name.endsWith("/")) continue;
    onFile?.(name, k, n);
    const type = mode & 0o170000;
    if (type === 0o120000) {
      skipped.push({ path: name, why: "a link" });
      continue;
    }
    if (type && type !== 0o100000) {
      skipped.push({ path: name, why: "not a file" });
      continue;
    }
    if (method !== 0 && method !== 8) {
      skipped.push({ path: name, why: `stored with method ${method}` });
      continue;
    }
    const at = local + 30 + d.getUint16(local + 26, true) + d.getUint16(local + 28, true);
    const raw = b.subarray(at, at + csize);
    let bytes: Uint8Array;
    try {
      bytes = method === 8 ? await inflate(raw) : raw.slice();
    } catch {
      skipped.push({ path: name, why: "damaged" });
      continue;
    }
    if (!TEXT.test(name)) {
      binaries[name] = bytes;
      continue;
    }
    try {
      files[name] = utf8.decode(bytes);
    } catch {
      skipped.push({ path: name, why: "not UTF-8 text" });
    }
  }
  return { files, skipped, binaries };
}
