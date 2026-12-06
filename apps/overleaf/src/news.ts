// What's new: the release notes users see once after an update. They ship
// with the extension (never fetched: nothing leaves the browser). Add an
// entry, newest first, when bumping manifest.base.json's version: a user
// sees every entry newer than the version they last saw, so a skipped
// update's notes still show. For a message without an update, Shelf's
// release.json `notice` (a banner on every page, shelf.PhiTeX.org/release.py).

import { tr } from "./common/viewer/i18n/index.ts";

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
    title: tr("news.changes"),
    items: [
      tr("news.compare_blame_are_now"),
      tr("news.blame_shows_who_typed"),
      tr("news.projects_open_faster_phitex"),
      tr("news.double_click_works_while"),
      tr("news.page_colours_settings_sepia"),
      tr("news.download_pdf_names_file"),
      tr("news.fixed_switching_files_no"),
    ],
    thanks: ["vancleve", "mocenigo", "mateoinc", "niv-l", "yzr278892", "Sam-Fic"],
    pulls: ["faris0x"],
  },
  {
    version: "1.0.4",
    date: "2026-11-17",
    title: tr("news.compare_rethought"),
    items: [
      tr("news.compare_follows_your_document"),
      tr("news.blame_next_compare_shows"),
      tr("news.fixed_projects_open_firefox"),
    ],
  },
  {
    version: "1.0.3",
    date: "2026-11-17",
    title: tr("news.reopening_instant"),
    items: [
      tr("news.reopening_project_fast_instant"),
      tr("news.your_recent_projects_appear"),
      tr("news.fixed_compare_works_firefox"),
      tr("news.citation_cards_link_doi"),
      tr("news.contents_panel_shows_page"),
      tr("news.fixed_double_click_selection"),
      tr("news.if_instant_can_t"),
    ],
  },
  {
    version: "1.0.2",
    date: "2026-11-15",
    title: tr("news.zoom_colour_lines"),
    items: [
      tr("news.zoom_into_link_preview"),
      tr("news.colour_lines_reading_aid"),
      tr("news.holding_j_or_k"),
      tr("news.bug_fixes"),
    ],
  },
  {
    version: "1.0.1",
    date: "2026-11-12",
    title: tr("news.fixes"),
    items: [
      tr("news.fixed_citation_s_card"),
      tr("news.fixed_after_keystroke_status"),
      tr("news.fixed_bad_apple_plays"),
    ],
  },
  {
    version: "1.0.0",
    date: "2026-11-08",
    title: tr("news.phitex_1_0"),
    items: [
      tr("news.engine_s_first_stable"),
      tr("news.firefox_extension_runs_there"),
      tr("news.code_listings_with_code"),
      tr("news.typing_faster_keystroke_s"),
      tr("news.code_latexmkrc_code_at"),
      tr("news.project_made_or_copied"),
      tr("news.png_jpeg_figures_show"),
      tr("news.loading_animation_while_first"),
    ],
  },
  {
    version: "0.7.0",
    date: "2026-10-30",
    title: tr("news.new_package_server_clean"),
    items: [
      tr("news.tex_live_packages_now"),
      tr("news.instant_has_its_own"),
      tr("news.restoring_file_from_overleaf"),
      tr("news.while_you_type_preview"),
    ],
  },
  {
    version: "0.5.2",
    date: "2026-10-08",
    title: tr("news.smaller_download"),
    items: [
      tr("news.extension_about_half_size"),
    ],
  },
  {
    version: "0.5.1",
    date: "2026-10-08",
    title: tr("news.edits_files_inside_folders"),
    items: [
      tr("news.editing_file_inside_folder"),
      tr("news.clicking_folder_file_tree"),
      tr("news.jumping_from_preview_file"),
    ],
  },
  {
    version: "0.5.0",
    date: "2026-10-08",
    title: tr("news.faster_start_packages_kept"),
    items: [
      tr("news.after_install_tex_live"),
      tr("news.packages_already_downloaded_are"),
      tr("news.package_cache_has_size"),
      tr("news.startup_does_less_work"),
      tr("news.this_update_clears_old"),
    ],
  },
  {
    version: "0.4.1",
    date: "2026-10-07",
    title: tr("news.firefox_projects_with_figures"),
    items: [
      tr("news.firefox_project_with_figures"),
      tr("news.if_project_can_t"),
    ],
  },
  {
    version: "0.4.0",
    date: "2026-10-07",
    title: tr("news.xelatex_figures_faster_clearer"),
    items: [
      tr("news.projects_using_b_fontspec"),
      "<b>Figures</b> in the instant preview: PNG, JPEG, PDF figures and matplotlib plots, trimmed and clipped.",
      "<b>minted</b> code listings with Pygments' colours, and coloured text (<code>\\textcolor</code>).",
      tr("news.half_typed_command_no"),
      tr("news.pages_drawn_as_b"),
      tr("news.opening_project_shows_what"),
    ],
  },
  {
    version: "0.1.0",
    date: "2026-09-30",
    title: tr("news.instant_arrives"),
    items: [
      tr("news.live_phitex_preview_overleaf"),
      tr("news.page_repaints_as_you"),
      tr("news.diagnostics_with_jump_line"),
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
