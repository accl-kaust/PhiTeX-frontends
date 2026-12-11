// The extension's language (phitex/viewer/src/i18n), before any module
// makes its words (extension.ts imports this first): the phitex.language
// setting, else VS Code's display language (vscode.env.language). The
// webview takes the same (relay.ts's viewHtml); the command titles and the
// settings' descriptions are VS Code's package.nls.*.json, in VS Code's
// display language whatever the setting says.

import * as vscode from "vscode";
import { setLang } from "../../../common/src/viewer/i18n/index.ts";

/** The language now, from the setting and VS Code's. */
export function chooseLang(): string {
  return setLang(vscode.workspace.getConfiguration("phitex").get<string>("language"), [vscode.env.language]);
}
chooseLang();
