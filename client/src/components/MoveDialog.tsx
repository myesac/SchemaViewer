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
import { AlertTriangle } from 'lucide-react';
import type { Candidates } from '../hooks/use-candidates';
import { INDEX_FILE, isBreaking, type MovePlan } from '../lib/candidate-files';
import type { Candidate } from '../lib/candidates';
import { isVersion } from '../lib/registry';
import { Modal } from './Dialogs';

// ── Constants ──────────────────────────────────────────────
const OTHER = 'other';
const ROW: Record<MovePlan['row'], (to: string) => string> = {
  'moves':     (to) => `Its row in ${INDEX_FILE} moves to the table of ${to}.`,
  'new table': (to) => `${INDEX_FILE} gets a table for ${to}, with its row.`,
  'none':      () => `${INDEX_FILE} has no row for it, so you may want to add one.`,
};

// ── Dialog ─────────────────────────────────────────────────
export function MoveDialog({ c, cand, onClose }: { c: Candidate; cand: Candidates; onClose(): void }) {

  const [targets] = useState(() => cand.targets(c));
  const [chosen, setChosen] = useState(targets[0].folder);
  const [typed, setTyped] = useState('');
  const [plan, setPlan] = useState<MovePlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const to = chosen === OTHER ? typed.trim() : chosen, usable = to !== c.folder && (chosen !== OTHER || isVersion(to));
  const target = targets.find((t) => t.folder === to);
  const { planMove } = cand;
  const [plans] = useState(() => (folder: string) => planMove(c, folder));          // as the files are when the dialog opens

  useEffect(() => {

    let live = true;
    setPlan(null); setError('');

    if (usable) {

      plans(to).then((p) => live && setPlan(p), (e: Error) => live && setError(e.message));

    }

    return () => {

      live = false;

    };

  }, [to, usable, plans]);

  const save = async () => {

    if (!plan) {

      return;

    }

    setBusy(true); setError('');

    try {

      await cand.move(plan);
      onClose();

    } catch (e) {

      setError((e as Error).message); setBusy(false);

    }

  };

  const major = targets.find((t) => t.folder.endsWith('.0.0') && t.kind !== 'released')?.folder;
  const links = plan?.changes.filter((x) => !x.path.endsWith(`/${INDEX_FILE}`)).map((x) => x.path) ?? [];

  return (
    <Modal title={`Assign ${c.id} to a version`} onClose={onClose}>
      <form className="tool-body" onSubmit={(e) => {

        e.preventDefault(); save();

      }}>
        <p className="move-title">{c.title.replace(/[`*]/g, '')}</p>
        <div className="reg-fields">
          <label className={chosen === OTHER ? '' : 'full'}>Version
            <select value={chosen} disabled={busy} onChange={(e) => setChosen(e.target.value)}>
              {targets.map((t) => <option key={t.folder} value={t.folder}>{t.kind === 'open' ? `Unassigned, ${t.note}` : `${t.folder}, ${t.note}`}</option>)}
              <option value={OTHER}>Another version…</option>
            </select>
          </label>
          {chosen === OTHER && <label>Number<input autoFocus value={typed} disabled={busy} placeholder="e.g. 3.1.0" aria-invalid={!!typed && !usable || undefined} onChange={(e) => setTyped(e.target.value)} /></label>}
        </div>
        {chosen === OTHER && typed && !usable && <p className="hint">{to === c.folder ? `It is in ${to} already.` : 'Use three numbers, such as 3.1.0.'}</p>}
        {target?.kind === 'released' && <div className="reg-issue warning"><AlertTriangle size={14} /> Schema {to} is released already. A change to it needs a new version.</div>}
        {usable && isVersion(to) && isBreaking(c) && !to.endsWith('.0.0') && <div className="reg-issue warning"><AlertTriangle size={14} /> This is a breaking change, which belongs in a new major version{major && `, such as ${major}`}.</div>}
        {plan && (
          <ul className="move-plan">
            <li><code>{c.file}</code> moves from <code>{c.folder}</code> to <code>{to}</code>.</li>
            <li>{ROW[plan.row](to)}</li>
            {links.length > 0 && <li>Links to it are corrected in {links.map((p, i) => <span key={p}>{i > 0 && ', '}<code>{p}</code></span>)}.</li>}
            {c.status && <li>Its status stays “{c.status}”.</li>}
          </ul>
        )}
        {error && <div className="err-text" role="alert">{error}</div>}
        <div className="actions">
          <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || !plan}>{busy ? 'Moving…' : 'Move it'}</button>
        </div>
      </form>
    </Modal>
  );

}
