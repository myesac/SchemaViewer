// ----------------------------------------------------------------------------------
//  Name:    TickList.tsx
//  Author:  Mark Casey
//
//  Purpose: Ticks files, one by one, by folder or all together.
//
//  Exported API:
//   • TickList()                   → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { folderOf } from '../lib/last-files';
import { count, fileName } from '../lib/text';
import type { WorkspaceFile } from '../lib/workspace';

// A tick box for files, half ticked when only some of them are.
function TickAll({ label, paths, picked, onPick }: { label: string; paths: string[]; picked: Set<string>; onPick(paths: string[], on: boolean): void }) {

  const n = paths.filter((x) => picked.has(x)).length;
  return (
    <label className="check tick-all">
      <input type="checkbox" checked={n > 0 && n === paths.length} disabled={!paths.length} onChange={(e) => onPick(paths, e.target.checked)} ref={(el) => {

        if (el) {

          el.indeterminate = n > 0 && n < paths.length;

        }

      }} />
      <span>{label}</span> <span className="hint">{n ? `${n} of ${paths.length}` : paths.length}</span>
    </label>
  );

}

//
// @param onOnly - checks one file in the editor, whatever is ticked; null = not possible yet, and without it
//                 there is no button for that
//
export function TickList({ title, note, files, picked, onPick, onOnly }: { title: string; note: ReactNode; files: WorkspaceFile[]; picked: string[]; onPick(paths: string[]): void; onOnly?: ((path: string) => void) | null }) {

  const [filter, setFilter] = useState('');
  const q = filter.trim().toLowerCase(), ticked = new Set(picked);
  const shown = files.filter((f) => f.path.toLowerCase().includes(q));
  const folders = [...new Set(shown.map((f) => folderOf(f.path)))];

  const change = (paths: string[], on: boolean) => onPick(on ? [...new Set([...picked, ...paths])] : picked.filter((x) => !paths.includes(x)));

  return (
    <section className="start-list" aria-label={title}>
      <h2>{title}</h2>
      {note}
      {files.length > 8 && <label className="files-filter"><Search size={13} /><input placeholder="Filter by name or folder" aria-label="Filter the data files" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>}
      {shown.length > 0 && <TickAll label={q ? 'All that match' : 'All files'} paths={shown.map((f) => f.path)} picked={ticked} onPick={change} />}
      <div className="tick-folders">
        {folders.map((d) => {

          const inside = shown.filter((f) => folderOf(f.path) === d);
          return (
            <fieldset key={d}>
              <legend className="sr-only">{d || 'This folder'}</legend>
              <TickAll label={d || 'This folder'} paths={inside.map((f) => f.path)} picked={ticked} onPick={change} />
              {inside.map((f) => (
                <div key={f.path} className="tick-row">
                  <label className="check tick-file"><input type="checkbox" checked={ticked.has(f.path)} onChange={(e) => change([f.path], e.target.checked)} />{fileName(f.path)}</label>
                  {onOnly !== undefined && <button className="ghost small" disabled={!onOnly} aria-label={`Check only this: ${f.path}`} title={onOnly ? 'Open this file in the editor with its errors. The ticks stay as they are.' : 'Choose a schema first'} onClick={() => onOnly?.(f.path)}>Check only this</button>}
                </div>
              ))}
            </fieldset>
          );

        })}
      </div>
      {!shown.length && <p className="hint">{files.length ? 'Nothing matches the filter.' : 'There are no data files in this folder.'}</p>}
      {q && picked.length > 0 && <p className="hint">{count(picked.length, 'file')} ticked, also those the filter hides.</p>}
    </section>
  );

}
