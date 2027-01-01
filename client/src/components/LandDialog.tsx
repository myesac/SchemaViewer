// ----------------------------------------------------------------------------------
//  Name:    LandDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Shows which change requests get the status "Landed", and saves that after the user
//           agreed.
//
//  Exported API:
//   • LandDialog()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import type { StatusChange } from '../lib/candidate-files';
import { INDEX_FILE } from '../lib/candidate-index';
import { markKey } from '../lib/candidate-marks';
import type { Candidate } from '../lib/candidates';
import { count } from '../lib/text';
import { BranchNote } from './CandidateNotes';
import { Modal } from './Dialogs';

// ── Helpers ────────────────────────────────────────────────
function Change({ of, none }: { of: StatusChange['file']; none: string }) {

  return of ? <span className="land-change" title={`${of.was || 'No status'}\n→ ${of.after}`}><span>{of.was || 'No status'}</span> <strong>→ {of.after}</strong></span> : <span className="hint">{none}</span>;

}

// ── Dialog ─────────────────────────────────────────────────
//
// @param branch - see BranchNote()
// @param onSave - changes the files; throws when nothing was saved
//
export function LandDialog({ items, branch, onSave, onClose }: { items: StatusChange[]; branch: string | null; onSave(items: Candidate[]): Promise<void>; onClose(): void }) {

  const [rows] = useState(items);                          // the list does not change while it is saved
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chosen = rows.filter(({ c }) => !off.includes(markKey(c)));

  const save = async () => {

    setBusy(true); setError('');

    try {

      await onSave(chosen.map((x) => x.c));
      onClose();

    } catch (e) {

      setError((e as Error).message); setBusy(false);

    }

  };

  return (
    <Modal wide title="Update the status to “Landed”" onClose={onClose}>
      <div className="tool-body fix-all">
        <BranchNote branch={branch} />
        <p>These requests are in a released schema, but do not say so yet. What a longer status says now is kept behind the new one.</p>
        <div className="fix-table land-table">
          <table>
            <thead><tr>
              <th><input type="checkbox" aria-label="All requests" checked={!off.length} disabled={busy} onChange={(e) => setOff(e.target.checked ? [] : rows.map(({ c }) => markKey(c)))} /></th>
              <th>Request</th><th>In its file</th><th>In {INDEX_FILE}</th>
            </tr></thead>
            <tbody>
              {rows.map(({ c, file, index }) => {

                const key = markKey(c), on = !off.includes(key);
                return (
                  <tr key={key}>
                    <td><input type="checkbox" aria-label={c.id} checked={on} disabled={busy} onChange={() => setOff(on ? [...off, key] : off.filter((k) => k !== key))} /></td>
                    <th scope="row" title={c.title}><code>{c.id}</code></th>
                    <td><Change of={file} none={c.status ? 'Says so already' : 'Has no status'} /></td>
                    <td><Change of={index} none="No change" /></td>
                  </tr>
                );

              })}
            </tbody>
          </table>
        </div>
        {error && <div className="err-text" role="alert">{error}</div>}
        <div className="actions">
          <button disabled={busy} onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || !chosen.length} onClick={save}>{busy ? 'Saving…' : `Update ${count(chosen.length, 'request')}`}</button>
        </div>
      </div>
    </Modal>
  );

}
