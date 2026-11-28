// The extension in VS Code itself (its extension host, the real
// `phitex.preview` command as a user runs it), on the folder run.sh made,
// whose tree holds what can't be read (PhiTeX #61: 1.0.4 stopped the
// preview's start with ENOENT at a link that leads nowhere, anywhere in the
// folder). The editor's main.tex opened, the preview asked for with each
// engine: "phitex watch" (run.sh's stand-in phitex, which starts and says
// nothing), then the builtin engine. Each passes when the preview's tab,
// "⚡ main.pdf", opens and the command has not failed. What it saw goes to
// PHITEX_VSCODE_TEST_OUT, for run.sh to say.

const vscode = require("vscode");
const fs = require("node:fs");

const TAB = "⚡ main.pdf";
const tabs = () => vscode.window.tabGroups.all.flatMap((g) => g.tabs);

/** The preview started with `engine`: whether its tab opened, and the command's error if it failed. */
async function start(engine) {
  const conf = vscode.workspace.getConfiguration("phitex");
  await conf.update("engine", engine, vscode.ConfigurationTarget.Global);
  if (process.env.PHITEX_VSCODE_TEST_PHITEX) await conf.update("path", process.env.PHITEX_VSCODE_TEST_PHITEX, vscode.ConfigurationTarget.Global);
  const folder = vscode.workspace.workspaceFolders[0].uri;
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, "main.tex")));
  let error = null;
  let ended = false;
  // (the watch's command waits for its watch's viewer, which the stand-in never gives: the tab is what is asked of it)
  vscode.commands.executeCommand("phitex.preview").then(
    () => (ended = true),
    (e) => ((error = String((e && e.message) || e)), (ended = true)),
  );
  let opened = false;
  for (let k = 0; k < 600 && !error && !opened; k++) {
    opened = tabs().some((t) => t.label === TAB);
    if (!opened) await new Promise((r) => setTimeout(r, 200));
  }
  // (the builtin engine's command ends once its preview is up: no error then either)
  for (let k = 0; engine === "builtin" && opened && !ended && k < 600; k++) await new Promise((r) => setTimeout(r, 200));
  const seen = { engine, opened, error, tabs: tabs().map((t) => t.label) };
  // (closed: the engine with it)
  await vscode.window.tabGroups.close(tabs().filter((t) => t.label === TAB));
  await new Promise((r) => setTimeout(r, 500));
  return seen;
}

exports.run = async function run() {
  const seen = [];
  for (const engine of ["phitex watch", "builtin"]) seen.push(await start(engine));
  if (process.env.PHITEX_VSCODE_TEST_OUT) fs.writeFileSync(process.env.PHITEX_VSCODE_TEST_OUT, JSON.stringify(seen));
  const bad = seen.filter((s) => s.error || !s.opened);
  if (bad.length) throw new Error(`the preview did not start: ${JSON.stringify(bad)}`);
};
