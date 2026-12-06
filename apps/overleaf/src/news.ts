// What's new: the release notes users see once after an update. They ship
// with the extension (never fetched: nothing leaves the browser). Add an
// entry, newest first, when bumping manifest.base.json's version: a user
// sees every entry newer than the version they last saw, so a skipped
// update's notes still show. For a message without an update, Shelf's
// release.json `notice` (a banner on every page, shelf.PhiTeX.org/release.py).

export interface News {
  version: string;
  date: string;
  title: string;
  items: string[];
  /** GitHub logins of the people whose reports shaped this release: thanked under its notes, their names aglow. */
  thanks?: string[];
  /** GitHub logins of the people whose pull requests were merged in this release: thanked after the reporters, in the same glow. */
  pulls?: string[];
  /** A button beside "Got it" (e.g. a donation page), opened in a new tab. */
  link?: { label: string; href: string };
}

/** A "Support PhiTeX" button on every What's new (null: none), e.g. { label: "♥ Support PhiTeX", href: "https://…" }. */
export const SUPPORT: { label: string; href: string } | null = null;

export const NEWS: News[] = [
  {
    version: "1.0.5",
    date: "2026-12-06",
    title: "± Changes",
    items: [
      "Compare and Blame are now one button, ± Changes. Close its popover and the diff or Blame's colours stay on the pages until you stop them. Pick any two versions, step through the changes with ] and [, and choose how they look.",
      "Blame shows who typed every character, read straight from the project's history.",
      "Projects open faster: PhiTeX reads your files one by one and keeps them in your browser, so reopening a project fetches only what changed.",
      "Double-click works while the first build is still running.",
      "Page colours in Settings: Sepia, Dark, High contrast or your own.",
      "Download PDF names the file after your document's title, or the project's name.",
      "Fixed: switching files no longer rebuilds the document, and Compare builds pages where removed text used colours, counters or equations.",
    ],
    thanks: ["vancleve", "mocenigo", "mateoinc", "niv-l", "yzr278892", "Sam-Fic"],
    pulls: ["faris0x"],
  },
  {
    version: "1.0.4",
    date: "2026-11-17",
    title: "Compare, rethought",
    items: [
      "Compare follows your document's structure. Figures, tables, pictures and equations are compared as whole pieces or row by row, a replaced image appears next to the old one, and citations show only the references that changed.",
      "Blame, next to Compare, shows who last changed each line right on the pages, coloured by author or age, or since a version you pick.",
      "Fixed: projects open in Firefox again.",
    ],
  },
  {
    version: "1.0.3",
    date: "2026-11-17",
    title: "Reopening in an instant",
    items: [
      "Reopening a project is fast. \u26a1 Instant keeps what it built and continues from there, often in well under a second instead of several.",
      "Your recent projects appear first in the folder view, along with the folder each one is in.",
      "Fixed: Compare works in Firefox again.",
      "Citation cards link to the DOI, so you can click it to open the paper.",
      "The contents panel shows the page numbers your document prints, like iv or A-3.",
      "Fixed: double-click and selection land on the right text in floats on later pages.",
      "If \u26a1 Instant can't start, it tells you where it stopped and why instead of waiting on \u201cReading the project\u201d, and Copy debug info still works.",
    ],
  },
  {
    version: "1.0.2",
    date: "2026-11-15",
    title: "Zoom and Colour lines",
    items: [
      "Zoom into a link preview with Ctrl+scroll, a pinch or its magnifier buttons. A pinned preview keeps its zoom, and you can drag to look around.",
      "Colour lines: a reading aid that shades each line in its own colour so your eyes don't lose their place. It has its own Settings tab and handles two-column layouts.",
      "Holding j or k scrolls smoothly, and J and K zoom smoothly like the mouse wheel.",
      "Bug fixes.",
    ],
  },
  {
    version: "1.0.1",
    date: "2026-11-12",
    title: "Fixes",
    items: [
      "Fixed: a citation's card shows the work it cites, not the entry before it.",
      "Fixed: after a keystroke, the status shows how long that page took (\u201cBuilt · 35 ms\u201d), not an older, longer wait.",
      "Fixed: Bad Apple plays from its first frame, and a newly picked loading animation plays the next time you open a document.",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-11-08",
    title: "PhiTeX 1.0",
    items: [
      "The engine's first stable release. For a pdfLaTeX document, its PDF is byte for byte what pdfTeX makes, from the first build and after every edit.",
      "Firefox: the extension runs there too.",
      "Code listings with <code>minted</code> work: Pygments runs in your browser.",
      "Typing is faster: a keystroke's page comes sooner, most of all in long documents.",
      "A <code>latexmkrc</code> at the project's root is read: the folders its <code>TEXINPUTS</code> adds are searched.",
      "A project made or copied inside a folder on Overleaf's dashboard stays in that folder.",
      "PNG and JPEG figures show on the ⚡ page.",
      "A loading animation while the first page is typeset, a different one each time. Pick one, or none, in Settings › Appearance.",
    ],
  },
  {
    version: "0.7.0",
    date: "2026-10-30",
    title: "A new package server, and a clean recompile",
    items: [
      "TeX Live packages now come from Shelf's new server (TeX Live 2026, release 7), and every package is checked against the release's list of fingerprints before it is used or kept.",
      "⚡ Instant has its own clean recompile button beside Recompile; Overleaf's \"Recompile from scratch\" also starts ⚡ Instant from scratch.",
      "Restoring a file from Overleaf's history now updates the ⚡ preview; before, the old text could stay in it.",
      "While you type, the preview marks the word you are in, no longer flickering to the whole line.",
    ],
  },
  {
    version: "0.5.2",
    date: "2026-10-08",
    title: "A smaller download",
    items: [
      "The extension is about half the size: the TeX Live packages it used to include now download in the background after install, with the others most papers use.",
    ],
  },
  {
    version: "0.5.1",
    date: "2026-10-08",
    title: "Edits in files inside folders show again",
    items: [
      "Editing a file inside a folder (sections/intro.tex, …) updates the ⚡ preview again; before, the edit was built but the page never changed.",
      "Clicking a folder in the file tree no longer stops the open file's edits from reaching the preview.",
      "Jumping from the preview to a file in a closed folder opens the folder first.",
    ],
  },
  {
    version: "0.5.0",
    date: "2026-10-08",
    title: "Faster start, packages kept in your browser",
    items: [
      "After install, the TeX Live packages and fonts most arXiv papers use (about 60 MB) download in the background, so opening a project rarely waits on downloads.",
      "Packages already downloaded are reused straight from your browser on every start, without downloading them again.",
      "The package cache has a size limit (300 MB by default; 100 MB or 1 GB in the toolbar popup). Past it, the least recently used packages are removed first. The background download can be turned off there too.",
      "Startup does less work: the package index loads about four times faster, and the typesetter starts its steps in parallel.",
      "This update clears the old package cache once: packages download again the first time they're needed.",
    ],
  },
  {
    version: "0.4.1",
    date: "2026-10-07",
    title: "Firefox: projects with figures open again",
    items: [
      "In Firefox, a project with figures or other binary files no longer stops at \"Unpacking the project\".",
      "If a project can't be opened, the panel now says why instead of waiting.",
    ],
  },
  {
    version: "0.4.0",
    date: "2026-10-07",
    title: "XeLaTeX, figures, and a faster, clearer preview",
    items: [
      "Projects using <b>fontspec</b>, <b>unicode-math</b> or <b>polyglossia</b> now typeset with real XeLaTeX, in your browser: TeX Live's OpenType fonts by name or your own uploaded ones, Arabic, Hebrew, Chinese (xeCJK, ctex).",
      "<b>Figures</b> in the instant preview: PNG, JPEG, PDF figures and matplotlib plots, trimmed and clipped.",
      "<b>minted</b> code listings with Pygments' colours, and coloured text (<code>\\textcolor</code>).",
      "A half-typed command no longer turns references into <b>??</b>: the last good pages stay until it is fixed.",
      "Pages drawn as <b>Vector</b> (instant, selectable) or with <b>PDF.js</b>; a highlight that follows your cursor, chosen in the tour.",
      "Opening a project shows what it is doing, step by step; an idle tab no longer uses any CPU.",
    ],
  },
  {
    version: "0.1.0",
    date: "2026-09-30",
    title: "⚡ Instant arrives",
    items: [
      "A live PhiTeX preview in Overleaf's PDF pane: switch between <b>PDF</b> and <b>⚡ Instant</b> (Alt+Shift+P).",
      "The page repaints as you type, usually in a few milliseconds, entirely in your browser.",
      "Diagnostics with jump-to-line, selectable text, and PhiTeX's PDF from the download menu.",
    ],
  },
];

/** -1, 0, 1 as `a` is older, the same, newer than `b` (dotted numbers). */
export function compareVersions(a: string, b: string): number {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** The entries newer than `seen` (all of them for an unknown `seen`), up to `current`. */
export function unseen(seen: string | undefined, current: string, news = NEWS): News[] {
  return news.filter((n) => compareVersions(n.version, current) <= 0 && (!seen || compareVersions(n.version, seen) > 0));
}
