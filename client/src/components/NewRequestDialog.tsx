// ----------------------------------------------------------------------------------
//  Name:    NewRequestDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Makes a new change request with the next free number, from the template in the index.
//
//  Exported API:
//   • NewRequestDialog()           → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import type { Candidates } from '../hooks/use-candidates';
import { INDEX_FILE } from '../lib/candidate-index';
import { fileFor, type NewRequest } from '../lib/candidate-text';
import { today } from '../lib/registry';
import { BranchNote, VersionNote } from './CandidateNotes';
import { Modal } from './Dialogs';

// ── Dialog ─────────────────────────────────────────────────
export function NewRequestDialog({ cand, onClose }: { cand: Candidates; onClose(): void }) {

  const [id] = useState(() => cand.nextId());
  const [r, setR] = useState<NewRequest>({ question: false, title: '', folder: cand.folders.open, who: cand.me, breaking: 'Non-breaking', priority: 'Medium', what: '', why: '', fallback: '', upgrade: '', ...cand.unfinished, id, on: today() });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (to: Partial<NewRequest>) => setR({ ...r, ...to });
  const targets = cand.targets({ folder: '', breaking: r.breaking }).filter((t) => t.kind !== 'released').sort((a, b) => Number(b.kind === 'open') - Number(a.kind === 'open'));
  const ready = !!r.title.trim() && !!r.who.trim() && !!r.what.trim();

  // A click beside the window does not lose the text. Cancel does.
  const close = () => {

    cand.setUnfinished([r.title, r.what, r.why, r.fallback, r.upgrade].some((x) => x.trim()) ? r : null);
    onClose();

  };

  const cancel = () => {

    cand.setUnfinished(null); onClose();

  };

  const save = async () => {

    setBusy(true); setError('');

    try {

      await cand.create(r);
      onClose();

    } catch (e) {

      setError((e as Error).message); setBusy(false);

    }

  };

  return (
    <Modal wide title={`New change request, ${id}`} onClose={close}>
      <form className="tool-body new-request" onSubmit={(e) => {

        e.preventDefault(); save();

      }}>
        <BranchNote branch={cand.otherBranch} />
        <div className="seg" role="radiogroup" aria-label="Kind of request">
          <button type="button" role="radio" aria-checked={!r.question} className={r.question ? '' : 'on'} onClick={() => change({ question: false })}>Proposal</button>
          <button type="button" role="radio" aria-checked={r.question} className={r.question ? 'on' : ''} onClick={() => change({ question: true })}>Question, to answer first</button>
        </div>
        <div className="reg-fields">
          <label className="full">Title<input autoFocus value={r.title} required disabled={busy} placeholder="e.g. Jira ticket links" onChange={(e) => change({ title: e.target.value })} /></label>
          <label>For version
            <select value={r.folder} disabled={busy} onChange={(e) => change({ folder: e.target.value })}>
              {targets.map((t) => <option key={t.folder} value={t.folder}>{t.kind === 'open' ? `Unassigned, ${t.note}` : `${t.folder}, ${t.note}`}</option>)}
            </select>
          </label>
          <label>Breaking?
            <select value={r.breaking} disabled={busy} onChange={(e) => change({ breaking: e.target.value })}>
              <option value="Non-breaking">Non-breaking, all data stays valid</option>
              <option value="Breaking">Breaking, existing data has to change</option>
              <option value="TBD">Not known yet (TBD)</option>
            </select>
          </label>
          <label>Priority
            <select value={r.priority} disabled={busy} onChange={(e) => change({ priority: e.target.value })}>
              <option value="High">High: something is wrong or blocked today</option>
              <option value="Medium">Medium: wanted, has a workaround</option>
              <option value="Low">Low: tidiness, no user impact</option>
            </select>
          </label>
          <label>Identified by<input value={r.who} required disabled={busy} placeholder="e.g. Mark" onChange={(e) => change({ who: e.target.value })} /></label>
          <label className="full">{r.question ? 'The question' : 'What has to change'}<textarea rows={3} required value={r.what} disabled={busy} onChange={(e) => change({ what: e.target.value })} /></label>
          <label className="full">{r.question ? 'Why it matters' : 'Why: what breaks or is blocked without it'}<textarea rows={2} value={r.why} disabled={busy} onChange={(e) => change({ why: e.target.value })} /></label>
          {!r.question && r.breaking !== 'Non-breaking' && <label className="full">How existing data is converted, and back<textarea rows={2} value={r.upgrade} disabled={busy} onChange={(e) => change({ upgrade: e.target.value })} /></label>}
          <label className="full">{r.question ? 'What PDS does until it is answered' : 'If it is not accepted: the fallback, and what is lost'}<textarea rows={2} value={r.fallback} disabled={busy} onChange={(e) => change({ fallback: e.target.value })} /></label>
        </div>
        <VersionNote to={r.folder} breaking={r.breaking} targets={targets} />
        <p className="hint">Makes <code>{cand.folder}/{r.folder}/{r.title.trim() ? fileFor(r) : `${id}-….md`}</code>{cand.index && <> and adds a row to <code>{INDEX_FILE}</code></>}. What you leave empty keeps the words of the template. Complete it later with “Edit the text…”.</p>
        {error && <div className="err-text" role="alert">{error}</div>}
        <div className="actions">
          <button type="button" disabled={busy} onClick={cancel}>Cancel</button>
          <button className="primary" disabled={busy || !ready}>{busy ? 'Saving…' : `Make ${id}`}</button>
        </div>
      </form>
    </Modal>
  );

}
