// ----------------------------------------------------------------------------------
//  Name:    DiffDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Compares two saved versions (or the editor) with a Monaco diff and a
//           structural change list.
//
//  Exported API:
//   • Side                         → type
//   • DiffDialog()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CircleMinus, CirclePlus, PenLine, RotateCcw, X } from 'lucide-react';
import { monaco } from '../lib/monaco';
import { api, type VersionSummary } from '../lib/api';
import { diffJson, short } from '../lib/json-diff';
import { parseJson } from '../lib/validator';
import { walk } from '../lib/json-paths';
import { draftLabel } from '../lib/drafts';

//
// A side of the comparison: a stored version, the latest saved content, or the editor's current text.
//
export type Side = { kind: 'version'; id: number } | { kind: 'saved' } | { kind: 'editor' };

interface Props {
  schemaId: number;
  name: string;
  editorText: string;
  editorIsThisSchema: boolean;
  initialLeft: Side;
  initialRight: Side;
  theme: 'dark' | 'light';
  onRestore(schemaId: number, versionId: number): void;
  onClose(): void;
}

const key = (s: Side) => (s.kind === 'version' ? `v${s.id}` : s.kind);
const fromKey = (k: string): Side => (k.startsWith('v') ? { kind: 'version', id: Number(k.slice(1)) } : { kind: k as 'saved' | 'editor' });
const when = (s: string) => new Date(s.replace(' ', 'T') + 'Z').toLocaleString();

export function DiffDialog(p: Props) {

  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [left, setLeft] = useState(p.initialLeft);
  const [right, setRight] = useState(p.initialRight);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [inline, setInline] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const diffEd = useRef<monaco.editor.IStandaloneDiffEditor | undefined>(undefined);

  useEffect(() => {

    api.versions(p.schemaId).then(setVersions, (e) => setError(e.message));
    api.get(p.schemaId).then((r) => setTexts((t) => ({ ...t, saved: r.content })), (e) => setError(e.message));

  }, [p.schemaId]);

  // Load the content of whichever versions are picked.
  useEffect(() => {

    for (const s of [left, right]) {

      if (s.kind === 'version' && texts[key(s)] === undefined) {

        api.version(s.id).then((v) => setTexts((t) => ({ ...t, [key(s)]: v.content })), (e) => setError(e.message));

      }

    }

  }, [left, right]);

  const textOf = (s: Side) => (s.kind === 'editor' ? p.editorText : texts[key(s)]);
  const a = textOf(left), b = textOf(right);

  useEffect(() => {

    const ed = monaco.editor.createDiffEditor(host.current!, {
      readOnly: true, automaticLayout: true, minimap: { enabled: false }, fontSize: 12.5, renderSideBySide: true, originalEditable: false,
      scrollBeyondLastLine: false, fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
    });
    diffEd.current = ed;

    return () => {

      const m = ed.getModel(); ed.dispose(); m?.original.dispose(); m?.modified.dispose();

    };

  }, []);
  useEffect(() => {

    diffEd.current?.updateOptions({ renderSideBySide: !inline });

  }, [inline]);
  useEffect(() => {

    const ed = diffEd.current;

    if (!ed || a === undefined || b === undefined) {

      return;

    }

    const old = ed.getModel();
    ed.setModel({ original: monaco.editor.createModel(a, 'json'), modified: monaco.editor.createModel(b, 'json') });
    old?.original.dispose(); old?.modified.dispose();

  }, [a, b]);

  const changes = useMemo(() => {

    if (a === undefined || b === undefined) {

      return null;

    }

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

  const options = (
    <>
      {p.editorIsThisSchema && <option value="editor">Current editor (unsaved)</option>}
      <option value="saved">Latest saved</option>
      {versions.map((v, i) => <option key={v.id} value={`v${v.id}`}>Version {versions.length - i} · {when(v.created_at)} · {draftLabel(v.draft)}</option>)}
    </>
  );

  return (
    <div className="backdrop" onMouseDown={p.onClose}>
      <div className="modal diff-modal" onMouseDown={(e) => e.stopPropagation()}>
        <header>
          <h2>Compare versions · {p.name}</h2>
          <button className="icon" onClick={p.onClose}><X size={16} /></button>
        </header>
        <div className="diff-bar">
          <select value={key(left)} onChange={(e) => setLeft(fromKey(e.target.value))}>{options}</select>
          <ArrowRight size={15} />
          <select value={key(right)} onChange={(e) => setRight(fromKey(e.target.value))}>{options}</select>
          <div className="spacer" />
          <div className="seg mini">
            <button className={!inline ? 'on' : ''} onClick={() => setInline(false)}>Side by side</button>
            <button className={inline ? 'on' : ''} onClick={() => setInline(true)}>Inline</button>
          </div>
          {left.kind === 'version' && (
            <button className="small" onClick={() => p.onRestore(p.schemaId, (left as { id: number }).id)}><RotateCcw size={12} /> Restore left version</button>
          )}
        </div>
        {error && <div className="error-banner">{error}</div>}
        <div className="diff-body">
          <div className="diff-changes">
            <div className="diff-changes-head">
              {changes === null ? 'Loading…' : changes === 'invalid' ? 'One side is not valid JSON' : changes.length ? `${changes.length} change${changes.length === 1 ? '' : 's'}` : 'No differences'}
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
