// ----------------------------------------------------------------------------------
//  Name:    DiffDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Compares two JSON texts (e.g. the file on disk and the editor) with a
//           Monaco diff and a structural change list.
//
//  Exported API:
//   • Side                         → type
//   • DiffDialog()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, CircleMinus, CirclePlus, PenLine, X } from 'lucide-react';
import { monaco } from '../lib/monaco';
import { diffJson, short } from '../lib/json-diff';
import { parseJson } from '../lib/validator';
import { useEscape, useFocusTrap } from '../lib/focus';
import { walk } from '../lib/json-paths';
import { count } from '../lib/text';

//
// One side of the comparison: a label and its text.
//
export interface Side { label: string; text: string }

interface Props {
  title:  string;
  left:   Side;
  right:  Side;
  theme:  'dark' | 'light';
  action?: { label: string; wait?: string; run(): void };      // e.g. save the right-hand side; wait = why that is not possible yet
  note?:  ReactNode;                         // what to look at first
  onClose(): void;
}

export function DiffDialog(p: Props) {

  const [inline, setInline] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);

  useEscape(p.onClose);

  const diffEd = useRef<monaco.editor.IStandaloneDiffEditor | undefined>(undefined);

  const a = p.left.text, b = p.right.text;

  useEffect(() => {

    const ed = monaco.editor.createDiffEditor(host.current!, {
      readOnly: true, automaticLayout: true, minimap: { enabled: false }, fontSize: 12.5, renderSideBySide: true, originalEditable: false,
      scrollBeyondLastLine: false, fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
    });
    diffEd.current = ed;

    return () => {

      const m = ed.getModel();
      ed.dispose();
      // The editor reports an error if the texts disappear while it is still comparing them.
      setTimeout(() => {

        m?.original.dispose(); m?.modified.dispose();

      }, 2000);

    };

  }, []);
  useEffect(() => {

    diffEd.current?.updateOptions({ renderSideBySide: !inline });

  }, [inline]);
  useEffect(() => {

    const ed = diffEd.current;

    if (!ed) {

      return;

    }

    const old = ed.getModel();
    ed.setModel({ original: monaco.editor.createModel(a, 'json'), modified: monaco.editor.createModel(b, 'json') });
    old?.original.dispose(); old?.modified.dispose();

  }, [a, b]);

  const changes = useMemo(() => {

    const pa = parseJson(a), pb = parseJson(b);

    if (pa.errors.length || pb.errors.length) {

      return 'invalid' as const;

    }

    return diffJson(pa.value, pb.value);

  }, [a, b]);

  const reveal = (path: (string | number)[], side: 'original' | 'modified') => {

    const ed = diffEd.current;

    if (!ed) {

      return;

    }

    const target = side === 'original' ? ed.getOriginalEditor() : ed.getModifiedEditor();
    const text = target.getModel()!.getValue();
    const { node } = walk(parseJson(text).tree, path.map(String));

    if (!node) {

      return;

    }

    const pos = target.getModel()!.getPositionAt(node.offset);
    target.revealLineInCenter(pos.lineNumber);
    target.setSelection(new monaco.Range(pos.lineNumber, 1, pos.lineNumber, 1000));

  };

  return (
    <div className="backdrop" onMouseDown={p.onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="diff-title" tabIndex={-1} className="modal diff-modal" onMouseDown={(e) => e.stopPropagation()}>
        <header>
          <h2 id="diff-title">{p.title}</h2>
          <button className="icon" onClick={p.onClose} aria-label="Close"><X size={16} /></button>
        </header>
        {p.note}
        <div className="diff-bar">
          <span className="diff-side">{p.left.label}</span>
          <ArrowRight size={15} />
          <span className="diff-side">{p.right.label}</span>
          <div className="spacer" />
          <div className="seg mini" role="group" aria-label="Show the differences">
            <button aria-pressed={!inline} className={!inline ? 'on' : ''} onClick={() => setInline(false)}>Side by side</button>
            <button aria-pressed={inline} className={inline ? 'on' : ''} onClick={() => setInline(true)}>Inline</button>
          </div>
          {p.action && <button className="primary" disabled={!!p.action.wait} title={p.action.wait} onClick={p.action.run}>{p.action.label}</button>}
        </div>
        <div className="diff-body">
          <div className="diff-changes">
            <div className="diff-changes-head">
              {changes === 'invalid' ? 'One side is not valid JSON' : changes.length ? count(changes.length, 'change') : 'No differences'}
            </div>
            {Array.isArray(changes) && changes.map((c, i) => (
              <button key={i} className={`chg ${c.kind}`} onClick={() => reveal(c.path, c.kind === 'removed' ? 'original' : 'modified')}>
                {c.kind === 'added' ? <CirclePlus size={13} /> : c.kind === 'removed' ? <CircleMinus size={13} /> : <PenLine size={13} />}
                <div>
                  <code>#{c.path.map((s) => '/' + s).join('') || '/'}</code>
                  <span className="chg-val">
                    {c.kind === 'changed' ? <>{short(c.before)} → {short(c.after)}</> : short(c.kind === 'added' ? c.after : c.before)}
                  </span>
                </div>
              </button>
            ))}
          </div>
          <div className="diff-editor" ref={host} />
        </div>
      </div>
    </div>
  );

}
