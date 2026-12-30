// ----------------------------------------------------------------------------------
//  Name:    monaco.ts
//  Author:  Mark Casey
//
//  Purpose: Monaco setup: workers, themes and JSON language configuration.
//
//  Exported API:
//   • SCHEMA_URI                   → constant
//   • DATA_URI                     → constant
//   • configureJson()              → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
// Only the editor core, the features a JSON editor uses, and the JSON language.
// Importing 'monaco-editor' itself would add every language and feature.
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/editor/contrib/bracketMatching/browser/bracketMatching';
import 'monaco-editor/esm/vs/editor/contrib/caretOperations/browser/caretOperations';
import 'monaco-editor/esm/vs/editor/contrib/clipboard/browser/clipboard';
import 'monaco-editor/esm/vs/editor/contrib/comment/browser/comment';
import 'monaco-editor/esm/vs/editor/contrib/contextmenu/browser/contextmenu';
import 'monaco-editor/esm/vs/editor/contrib/cursorUndo/browser/cursorUndo';
import 'monaco-editor/esm/vs/editor/contrib/dnd/browser/dnd';
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController';
import 'monaco-editor/esm/vs/editor/contrib/folding/browser/folding';
import { TabFocus } from 'monaco-editor/esm/vs/editor/browser/config/tabFocus';
import 'monaco-editor/esm/vs/editor/contrib/toggleTabFocusMode/browser/toggleTabFocusMode';
import 'monaco-editor/esm/vs/editor/contrib/format/browser/formatActions';
import 'monaco-editor/esm/vs/editor/contrib/documentSymbols/browser/documentSymbols';
import 'monaco-editor/esm/vs/editor/contrib/gotoError/browser/gotoError';
import 'monaco-editor/esm/vs/editor/contrib/hover/browser/hoverContribution';
import 'monaco-editor/esm/vs/editor/contrib/indentation/browser/indentation';
import 'monaco-editor/esm/vs/editor/contrib/lineSelection/browser/lineSelection';
import 'monaco-editor/esm/vs/editor/contrib/linesOperations/browser/linesOperations';
import 'monaco-editor/esm/vs/editor/contrib/links/browser/links';
import 'monaco-editor/esm/vs/editor/contrib/multicursor/browser/multicursor';
import 'monaco-editor/esm/vs/editor/contrib/smartSelect/browser/smartSelect';
import 'monaco-editor/esm/vs/editor/contrib/stickyScroll/browser/stickyScrollContribution';
import 'monaco-editor/esm/vs/editor/contrib/suggest/browser/suggestController';
import 'monaco-editor/esm/vs/editor/contrib/tokenization/browser/tokenization';
import 'monaco-editor/esm/vs/editor/contrib/wordHighlighter/browser/wordHighlighter';
import 'monaco-editor/esm/vs/editor/contrib/wordOperations/browser/wordOperations';
import 'monaco-editor/esm/vs/editor/contrib/wordPartOperations/browser/wordPartOperations';
import 'monaco-editor/esm/vs/editor/contrib/readOnlyMessage/browser/contribution';
import 'monaco-editor/esm/vs/editor/common/standaloneStrings';
import 'monaco-editor/esm/vs/language/json/monaco.contribution';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import { editingMetaSchema } from './meta';
import type { Draft } from './drafts';

self.MonacoEnvironment = { getWorker: (_id, label) => (label === 'json' ? new jsonWorker() : new editorWorker()) };

export const SCHEMA_URI = 'inmemory://editor/schema.json';
export const DATA_URI = 'inmemory://editor/data.json';

monaco.editor.defineTheme('se-dark', { base: 'vs-dark', inherit: true, rules: [
  { token: 'string.key.json', foreground: '9cdcfe' }, { token: 'string.value.json', foreground: 'ce9178' } ],
colors: { 'editor.background': '#14161c', 'editorGutter.background': '#14161c', 'editor.lineHighlightBackground': '#1c1f27' } });
monaco.editor.defineTheme('se-light', { base: 'vs', inherit: true, rules: [], colors: { 'editor.background': '#ffffff' } });

//
// We do our own diagnostics with Ajv; Monaco's JSON service provides completion/hover only.
//
export function configureJson(draft: Draft, userSchema: unknown) {

  const schemas: { uri: string; fileMatch: string[]; schema: object }[] = [
    { uri: `meta://editing/${draft}`, fileMatch: [SCHEMA_URI], schema: editingMetaSchema(draft) },
  ];

  if (userSchema && typeof userSchema === 'object') {

    schemas.push({ uri: 'user://schema', fileMatch: [DATA_URI], schema: userSchema });

  }

  monaco.languages.json.jsonDefaults.setDiagnosticsOptions({ validate: false, enableSchemaRequest: false, schemas });

}

export { monaco, TabFocus };
