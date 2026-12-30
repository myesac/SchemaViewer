// ----------------------------------------------------------------------------------
//  Name:    monaco-tab-focus.d.ts
//  Author:  Mark Casey
//
//  Purpose: Types for the Monaco setting that decides whether Tab indents or leaves
//           the editor; Monaco ships it without any.
// ----------------------------------------------------------------------------------

declare module 'monaco-editor/esm/vs/editor/browser/config/tabFocus' {

  export const TabFocus: {
    getTabFocusMode(): boolean;
    onDidChangeTabFocus(listener: (leaves: boolean) => void): { dispose(): void };
  };

}
