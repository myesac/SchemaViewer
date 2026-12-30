// ----------------------------------------------------------------------------------
//  Name:    JsonEditor.tsx
//  Author:  Mark Casey
//
//  Purpose: Monaco-based JSON editor with problem markers, minimal-diff updates and an
//           imperative handle (reveal, format, undo, redo).
//
//  Exported API:
//   • JsonEditorHandle             → interface
//   • JsonEditor                   → constant
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { monaco, TabFocus } from '../lib/monaco';
import type { Problem } from '../lib/validator';

export interface JsonEditorHandle {
  reveal(offset: number, length: number, focus?: boolean): void;
  undo(): void;
  redo(): void;
  format(): void;
  focus(): void;
}

interface Props {
  uri: string;
  value: string;
  onChange(v: string): void;
  label: string;                   // names the editor for screen readers
  problems: Problem[];
  theme: 'dark' | 'light';
  onCursor?(offset: number): void;
  placeholder?: string;
}

export const JsonEditor = forwardRef<JsonEditorHandle, Props>(function JsonEditor({ uri, value, label, onChange, problems, theme, onCursor, placeholder }, ref) {

  const host = useRef<HTMLDivElement>(null);
  const ed = useRef<monaco.editor.IStandaloneCodeEditor | undefined>(undefined);
  const cb = useRef({ onChange, onCursor });
  cb.current = { onChange, onCursor };
  const [hint, setHint] = useState('');

  useEffect(() => {

    const model = monaco.editor.getModel(monaco.Uri.parse(uri)) ?? monaco.editor.createModel(value, 'json', monaco.Uri.parse(uri));
    // Without this an editor that starts empty uses \r\n on Windows, and the text never equals the file.
    model.setEOL(monaco.editor.EndOfLineSequence.LF);
    const editor = monaco.editor.create(host.current!, {
      model, automaticLayout: true, minimap: { enabled: false }, fontSize: 13, tabSize: 2,
      fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace", fontLigatures: true,
      scrollBeyondLastLine: false, renderLineHighlight: 'all', smoothScrolling: true, padding: { top: 10 },
      formatOnPaste: true, quickSuggestions: { strings: true, other: true, comments: false }, fixedOverflowWidgets: true,
      bracketPairColorization: { enabled: true }, guides: { bracketPairs: 'active', indentation: true }, stickyScroll: { enabled: true },
      placeholder, ariaLabel: `${label}. Press Control M, then Tab, to leave the editor.`,
    } as monaco.editor.IStandaloneEditorConstructionOptions);
    ed.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () => window.dispatchEvent(new Event('se:palette')));
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyP, () => window.dispatchEvent(new Event('se:palette')));
    editor.addCommand(monaco.KeyCode.F1, () => window.dispatchEvent(new Event('se:help')));

    // Tab indents in the editor, so tell people who got here with Tab how to get out again.
    let tabbedAt = -1000;

    const onKey = (e: KeyboardEvent) => {

      if (e.key === 'Tab') {

        tabbedAt = performance.now();

      }

    };

    document.addEventListener('keydown', onKey, true);
    const showHint = () => setHint(TabFocus.getTabFocusMode() ? 'Tab leaves the editor · Ctrl+M to indent with Tab again' : 'Press Ctrl+M, then Tab, to leave the editor');

    const subs = [
      editor.onDidFocusEditorText(() => {

        if (performance.now() - tabbedAt < 200) {

          showHint();

        }

      }),
      editor.onDidBlurEditorText(() => setHint('')),
      TabFocus.onDidChangeTabFocus(() => {

        if (editor.hasTextFocus()) {

          showHint();

        }

      }),
      editor.onDidChangeModelContent(() => cb.current.onChange(model.getValue())),
      editor.onDidChangeCursorPosition((e) => cb.current.onCursor?.(model.getOffsetAt(e.position))),
    ];

    return () => {

      document.removeEventListener('keydown', onKey, true);
      subs.forEach((s) => s.dispose()); editor.dispose(); model.dispose();

    };

    // The editor is made once for each document; the effects below pass on later changes.

  }, [uri]);      // eslint-disable-line react-hooks/exhaustive-deps

  // External value changes (open file, template…) keep undo history.
  useEffect(() => {

    const model = ed.current?.getModel();

    if (model && model.getValue() !== value) {

      // Replace only the changed middle section so the cursor, scroll and folding survive.
      const old = model.getValue();
      let a = 0;

      while (a < old.length && a < value.length && old[a] === value[a]) {

        a++;

      }

      let b = 0;

      while (b < old.length - a && b < value.length - a && old[old.length - 1 - b] === value[value.length - 1 - b]) {

        b++;

      }

      const s = model.getPositionAt(a), e = model.getPositionAt(old.length - b);
      ed.current!.pushUndoStop();
      model.pushEditOperations([], [{ range: new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column), text: value.slice(a, value.length - b) }], () => null);
      ed.current!.pushUndoStop();

    }

  }, [value]);

  useEffect(() => {

    monaco.editor.setTheme(theme === 'dark' ? 'se-dark' : 'se-light');

  }, [theme]);

  useEffect(() => {

    const model = ed.current?.getModel();

    if (!model) {

      return;

    }

    const len = model.getValueLength();
    monaco.editor.setModelMarkers(model, 'schema-explorer', problems.map((p) => {

      const start = model.getPositionAt(Math.min(p.offset, len));
      const end = model.getPositionAt(Math.min(p.offset + p.length, len));
      return { message: p.message, severity: p.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
        startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: end.lineNumber, endColumn: end.column };

    }));

  }, [problems, value]);

  // Colours each line with a problem and writes the message after it. The editor moves these with
  // the text while typing, until the next result arrives.
  useEffect(() => {

    const editor = ed.current, model = editor?.getModel();

    if (!editor || !model) {

      return;

    }

    const len = model.getValueLength();
    const lines = new Map<number, Problem[]>();

    for (const p of problems) {

      const line = model.getPositionAt(Math.min(p.offset, len)).lineNumber;
      const found = lines.get(line);
      found ? found.push(p) : lines.set(line, [p]);

    }

    const marks = editor.createDecorationsCollection([...lines].map(([line, list]) => {

      const kind = list.some((p) => p.severity === 'error') ? 'error' : 'warning';
      const end = model.getLineMaxColumn(line);
      const text = list[0].message.length > 120 ? `${list[0].message.slice(0, 119)}…` : list[0].message;
      return {
        range: new monaco.Range(line, end, line, end),
        options: {
          isWholeLine: true, showIfCollapsed: true, className: `line-${kind}`, linesDecorationsClassName: `gutter-${kind}`,
          after: { content: `   ${text}${list.length > 1 ? ` (+${list.length - 1} more)` : ''}`, inlineClassName: `line-note line-note-${kind}` },
        },
      };

    }));

    return () => marks.clear();

  }, [problems]);

  useImperativeHandle(ref, () => ({
    reveal(offset, length, focus = true) {

      const editor = ed.current, model = editor?.getModel();

      if (!editor || !model) {

        return;

      }

      const s = model.getPositionAt(offset), e = model.getPositionAt(offset + length);
      const range = new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column);
      editor.setSelection(range);
      editor.revealRangeInCenterIfOutsideViewport(range, monaco.editor.ScrollType.Smooth);

      if (focus) {

        editor.focus();

      }

    },
    undo() {

      ed.current?.trigger('design', 'undo', null);

    },
    redo() {

      ed.current?.trigger('design', 'redo', null);

    },
    format() {

      ed.current?.getAction('editor.action.formatDocument')?.run();

    },
    focus() {

      ed.current?.focus();

    },
  }), []);

  return (
    <>
      <div className="editor-host" ref={host} />
      {hint && <div className="editor-hint">{hint}</div>}
    </>
  );

});
