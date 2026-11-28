#!/usr/bin/env bash
# The extension in headless VS Code (index.cjs): the real phitex.preview
# command started on a folder whose tree holds what can't be read (PhiTeX
# #61): a link to a file that is not there (archive/stale.tex, the
# report's), one to a folder that is not there, a loop of two links, a
# FIFO named .tex and a folder of mode 000 beside a valid main.tex. Each
# engine's start: phitex watch (a stand-in phitex, which passes the
# extension's checks and starts, saying nothing) and the builtin engine (its
# downloads question not asked under VS Code's test runner); a profile of
# its own; VS Code without a window (Chromium's headless platform).
#
#   tools/build/build-vscode.sh && apps/vscode/test/vscode/run.sh [EXTENSION_DIR]
#
# EXTENSION_DIR: the extension unpacked (default build/vscode). PHITEX_CODE:
# VS Code's command (default code). PHITEX_CODE_FLAGS: its window's flags
# (default --ozone-platform=headless, no window; "" under xvfb-run, for a
# VS Code whose Electron has no headless platform). Exits 0 when the
# preview started with each engine.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
ext=$(cd "${1:-$here/../../../../build/vscode}" && pwd)
code=${PHITEX_CODE:-code}
t=$(mktemp -d "${TMPDIR:-/tmp}/phitex-vscode-test-XXXXXX")
trap 'chmod -R u+rwx "$t" 2>/dev/null; [ -n "${PHITEX_KEEP:-}" ] || rm -rf "$t"' EXIT
ws=$t/workspace
mkdir -p "$ws/archive" "$ws/locked/inner" "$t/user/User" "$t/extensions" "$t/bin"
# (the stand-in phitex: a version, `watch --lsp`, and a watch that reads the editor's messages and says nothing)
cat > "$t/bin/phitex" <<'EOF'
#!/bin/sh
[ "$1" = --version ] && { echo "phitex 1.0.5-test"; exit 0; }
[ "$1" = watch ] && [ "$2" = --help ] && { echo "  --lsp  the editor's language server"; exit 0; }
exec cat > /dev/null
EOF
chmod +x "$t/bin/phitex"
printf '%s\n' '\documentclass{article}' '\begin{document}' 'Main text. \input{part}' '\end{document}' > "$ws/main.tex"
echo 'The part.' > "$ws/part.tex"
ln -s missing.tex "$ws/archive/stale.tex"
ln -s no-such-folder "$ws/gone"
ln -s loop-b.tex "$ws/loop-a.tex"
ln -s loop-a.tex "$ws/loop-b.tex"
mkfifo "$ws/pipe.tex"
echo x > "$ws/locked/inner/a.tex"
chmod 000 "$ws/locked"
cat > "$t/user/User/settings.json" <<'EOF'
{
  "phitex.engine": "builtin",
  "security.workspace.trust.enabled": false,
  "workbench.startupEditor": "none",
  "extensions.autoUpdate": false,
  "update.mode": "none",
  "telemetry.telemetryLevel": "off"
}
EOF
out=$t/result.json
read -r -a flags <<< "${PHITEX_CODE_FLAGS---ozone-platform=headless}"
set +e
PHITEX_VSCODE_TEST_OUT=$out PHITEX_VSCODE_TEST_PHITEX=$t/bin/phitex "$code" --wait --no-sandbox --disable-gpu "${flags[@]}" --disable-workspace-trust \
  --user-data-dir "$t/user" --extensions-dir "$t/extensions" --disable-extensions \
  --extensionDevelopmentPath="$ext" --extensionTestsPath="$here/index.cjs" "$ws" > "$t/code.log" 2>&1
status=$?
set -e
echo "VS Code exited $status; the test saw: $(cat "$out" 2>/dev/null || echo nothing)"
# (the CLI's own status says nothing of the tests': the test's record does)
if [ $status -ne 0 ] || ! python3 -c 'import json,sys; s=json.load(open(sys.argv[1])); sys.exit(0 if len(s)==2 and all(x["opened"] and not x["error"] for x in s) else 1)' "$out" 2>/dev/null; then
  tail -n 30 "$t/code.log"
  echo FAIL
  exit 1
fi
echo "all passed"
