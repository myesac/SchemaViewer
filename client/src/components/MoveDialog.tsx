// ----------------------------------------------------------------------------------
//  Name:    MoveDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Assigns a change request to a schema version, or takes it out of one. Shows what that
//           changes before anything is moved.
//
//  Exported API:
//   • MoveDialog()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useState } from 'react';
import type { Candidates } from '../hooks/use-candidates';
import type { EditPlan } from '../lib/candidate-files';
import { INDEX_FILE, type RowChange } from '../lib/candidate-index';
import { OPEN_STATUSES } from '../lib/candidate-text';
import type { Candidate } from '../lib/candidates';
import { isVersion } from '../lib/registry';
import { BranchNote, VersionNote } from './CandidateNotes';
import { Modal } from './Dialogs';

// ── Constants ──────────────────────────────────────────────
const OTHER = 'other';
const ROW: Record<RowChange, (to: string) => string> = {
  'moves':     (to) => `Its row in ${INDEX_FILE} moves to the table of ${to}.`,
  'new table': (to) => `${INDEX_FILE} gets a table for ${to}, with its row.`,
  'none':      () => `${INDEX_FILE} has no row for it, so you may want to add one.`,
};

const short = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text);

// ── Dialog ─────────────────────────────────────────────────
export function MoveDialog({ c, cand, onClose }: { c: Candidate; cand: Candidates; onClose(): void }) {

  const [targets] = useState(() => cand.targets(c));
  const [chosen, setChosen] = useState(targets[0].folder);
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState('');                         // '' = as it is
  const [plan, setPlan] = useState<EditPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const to = chosen === OTHER ? typed.trim() : chosen, usable = to !== c.folder && (chosen !== OTHER || isVersion(to));
  const { planEdit } = cand;
  const [plans] = useState(() => (folder: string, next: string) => planEdit(c, { to: folder, ...(next && { status: next }) }));

  useEffect(() => {

    let live = true;
    setPlan(null); setError('');

    if (usable) {

      plans(to, status).then((p) => live && setPlan(p), (e: Error) => live && setError(e.message));

    }

    return () => {

      live = false;

    };

  }, [to, status, usable, plans]);

  const save = async () => {

    if (!plan) {

      return;

    }

    setBusy(true); setError('');

    try {

      await cand.edit(plan);
      onClose();

    } catch (e) {

      setError((e as Error).message); setBusy(false);

    }

  };

  const links = plan?.changes.filter((x) => !x.path.endsWith(`/${INDEX_FILE}`)).map((x) => x.path) ?? [];

  return (
    <Modal title={`Assign ${c.id} to a version`} onClose={onClose}>
      <form className="tool-body" onSubmit={(e) => {

        e.preventDefault(); save();

      }}>
        <BranchNote branch={cand.otherBranch} />
        <p className="move-title">{c.title.replace(/[`*]/g, '')}</p>
        <div className="reg-fields">
          <label className={chosen === OTHER ? '' : 'full'}>Version
            <select value={chosen} disabled={busy} onChange={(e) => setChosen(e.target.value)}>
              {targets.map((t) => <option key={t.folder} value={t.folder}>{t.kind === 'open' ? `Unassigned, ${t.note}` : `${t.folder}, ${t.note}`}</option>)}
              <option value={OTHER}>Another version…</option>
            </select>
          </label>
          {chosen === OTHER && <label>Number<input autoFocus value={typed} disabled={busy} placeholder="e.g. 3.1.0" aria-invalid={!!typed && !usable || undefined} onChange={(e) => setTyped(e.target.value)} /></label>}
          <label className="full">Status
            <select value={status} disabled={busy} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{c.status ? `Keep “${short(c.status)}”` : 'None'}</option>
              {OPEN_STATUSES.filter((s) => s !== c.status).map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        </div>
        {chosen === OTHER && typed && !usable && <p className="hint">{to === c.folder ? `It is in ${to} already.` : 'Use three numbers, such as 3.1.0.'}</p>}
        {usable && <VersionNote to={to} breaking={c.breaking} targets={targets} />}
        {plan && (
          <ul className="move-plan">
            <li><code>{c.file}</code> moves from <code>{c.folder}</code> to <code>{to}</code>.</li>
            <li>{ROW[plan.row](to)}</li>
            {links.length > 0 && <li>Links to it are corrected in {links.map((p, i) => <span key={p}>{i > 0 && ', '}<code>{p}</code></span>)}.</li>}
            {plan.status ? <li>Its status becomes “{plan.status.after}”.</li> : c.status && <li>Its status stays “{c.status}”.</li>}
          </ul>
        )}
        <p className="hint">To approve or reject it, use “Record a decision…” in the open request.</p>
        {error && <div className="err-text" role="alert">{error}</div>}
        <div className="actions">
          <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || !plan}>{busy ? 'Moving…' : 'Move it'}</button>
        </div>
      </form>
    </Modal>
  );

}
