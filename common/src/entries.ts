// A project's entries that can't be read, one rule for every frontend
// (PhiTeX issue #61): the VS Code extension's folder walk, its disk sync
// and the watch engine's start (apps/vscode/src/project.ts), and the
// ZIPs the web demo and the Overleaf extension unpack (zip.ts). An entry
// that can't be read is skipped and named once (the log, the status
// line), and everything else goes on: a link that leads nowhere or round
// a loop, a file or folder gone between the listing and the read, one
// whose permission is denied, a FIFO, a socket or a device, a name too
// long, a ZIP's link or a damaged entry. The main document unreadable is
// an error; a file it inputs that was skipped is TeX's error at that
// \input (File `x' not found), as pdflatex's is. An error that is the
// machine's, not the entry's (EIO, EMFILE: too many files open), is
// reported as one, the entry left out all the same.

/** An entry left out: its path from the project's root ("/"-separated) and why. */
export interface Skipped {
  path: string;
  why: string;
  /** The machine failed, not the entry (reported as an error, not only named). */
  failure?: boolean;
}

/**
 * The error codes that say the entry itself can't be read (Node's, as
 * POSIX and Windows give them): gone (ENOENT, ENOTDIR: a folder in its
 * path gone or a file), a loop of links (ELOOP), no permission (EACCES,
 * EPERM), a name too long (ENAMETOOLONG), not a file (EISDIR, ENXIO: a
 * socket opened; ENODEV, EINVAL: a device), held by another program
 * (EBUSY: Windows' locked files).
 */
const UNREADABLE = new Set(["ENOENT", "ENOTDIR", "ELOOP", "EACCES", "EPERM", "ENAMETOOLONG", "EISDIR", "ENXIO", "ENODEV", "EINVAL", "EBUSY", "UNKNOWN"]);

/** The entry at `path` (from the root) left out for error `e`. */
export function skippedFor(path: string, e: unknown): Skipped {
  const code = (e as { code?: unknown })?.code;
  const c = typeof code === "string" ? code : "";
  const why = c ? `${c}${WORDS[c] ? `: ${WORDS[c]}` : ""}` : String((e as Error)?.message ?? e);
  return UNREADABLE.has(c) ? { path, why } : { path, why, failure: true };
}

const WORDS: Record<string, string> = {
  ENOENT: "gone, or a link that leads nowhere",
  ELOOP: "a loop of links",
  EACCES: "permission denied",
  EPERM: "not permitted",
  ENAMETOOLONG: "name too long",
  ENOTDIR: "a folder in its path is not one",
};

/** The one line that names what was left out (none: nothing was). */
export function skippedLine(skipped: readonly Skipped[], max = 10): string | null {
  if (!skipped.length) return null;
  const named = skipped.slice(0, max).map((s) => `${s.path} (${s.why})`);
  const more = skipped.length > max ? ` and ${skipped.length - max} more` : "";
  return `skipped, can't be read: ${named.join(", ")}${more}`;
}
