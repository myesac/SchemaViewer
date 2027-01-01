// ----------------------------------------------------------------------------------
//  Name:    DecideDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Records the decision on a change request, in its file and in the index. Shows what will
//           be written before it is saved.
//
//  Exported API:
//   • DecideDialog()               → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import type { Candidates } from '../hooks/use-candidates';
import { approvalAfter } from '../lib/candidate-files';
import { INDEX_FILE, rowOf } from '../lib/candidate-index';
import { decidedStatus, decisionLine, isPending, OUTCOMES, type Decision, type Outcome } from '../lib/candidate-text';
import { sectionOf, type Candidate } from '../lib/candidates';
import { today } from '../lib/registry';
import { BranchNote } from './CandidateNotes';
import { Modal } from './Dialogs';
import { PlainMarkdown } from './PlainMarkdown';

// ── Constants ──────────────────────────────────────────────
// What has to be explained, and how.
const REASONS: Record<Outcome, { label: string; needed: boolean }> = {
  'Approved':              { label: 'Reason or remark (optional)', needed: false },
  'Approved with changes': { label: 'The changes', needed: true },
  'Deferred':              { label: 'Why not now', needed: true },
  'Rejected':              { label: 'Why not', needed: true },
  'Answered':              { label: 'The answer', needed: true },
};

// What is in a released schema can only be decided in hindsight.
const AFTERWARDS: Outcome[] = ['Approved', 'Approved with changes', 'Answered'];

// ── Dialog ─────────────────────────────────────────────────
export function DecideDialog({ c, cand, onClose }: { c: Candidate; cand: Candidates; onClose(): void }) {

  const [outcome, setOutcome] = useState<Outcome>('Approved');
  const [who, setWho] = useState(cand.decider);
  const [on, setOn] = useState(today);
  const [reason, setReason] = useState('');
  const [stays, setStays] = useState<boolean | null>(null);          // null = as is usual for the outcome
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // A release has only approved requests, so the others leave it, unless it is released already.
  const released = cand.isReleased(c);
  const goes = released ? c.folder : outcome === 'Deferred' ? cand.openFolder : outcome === 'Rejected' || outcome === 'Answered' ? cand.closedFolder : c.folder;
  const moves = goes !== c.folder && !(stays ?? outcome === 'Answered');
  const { label, needed } = REASONS[outcome];
  const decision: Decision = { outcome, who, on, reason };
  const ready = !!who.trim() && !!on && (!needed || !!reason.trim());
  const row = rowOf(cand.index, `${c.folder}/${c.file}`), approved = row && approvalAfter(row.approved ?? '', decision);

  const save = async () => {

    setBusy(true); setError('');

    try {

      await cand.edit(await cand.planEdit(c, { decision, ...(moves && { to: goes }) }), decision);
      onClose();

    } catch (e) {

      setError((e as Error).message); setBusy(false);

    }

  };

  return (
    <Modal title={`Record the decision on ${c.id}`} onClose={onClose}>
      <form className="tool-body" onSubmit={(e) => {

        e.preventDefault(); save();

      }}>
        <BranchNote branch={cand.otherBranch} />
        <p className="move-title">{c.title.replace(/[`*]/g, '')}</p>
        {released && <p className="hint">It is in schema {c.folder} already, so it stays there.</p>}
        <div className="reg-fields">
          <label className="full">Decision
            <select value={outcome} disabled={busy} onChange={(e) => {

              setOutcome(e.target.value as Outcome); setStays(null);

            }}>{(released ? AFTERWARDS : OUTCOMES).map((o) => <option key={o}>{o}</option>)}</select>
          </label>
          <label>Decided by<input value={who} required disabled={busy} placeholder="e.g. Mark" onChange={(e) => setWho(e.target.value)} /></label>
          <label>Date<input type="date" value={on} required disabled={busy} onChange={(e) => setOn(e.target.value)} /></label>
          <label className="full">{label}<textarea rows={3} value={reason} required={needed} disabled={busy} onChange={(e) => setReason(e.target.value)} /></label>
          {goes !== c.folder && <label className="check full"><input type="checkbox" checked={moves} disabled={busy} onChange={(e) => setStays(!e.target.checked)} />Also move it from {c.folder} to {goes}</label>}
        </div>
        {ready && (
          <div className="decide-plan">
            <h3>This is written in the file{isPending(c.text) ? ', in place of “Pending”' : sectionOf(c.text, 'decision') && ', below earlier decisions'}</h3>
            <PlainMarkdown text={decisionLine(decision)} />
            <p className="hint">Its status {decidedStatus(c.status, outcome) === c.status.trim() ? 'stays' : 'becomes'} “{decidedStatus(c.status, outcome)}”.{row ? row.approved !== undefined && approved !== row.approved && ` In ${INDEX_FILE}, the column Approved says “${approved}”.` : ` ${INDEX_FILE} has no row for it.`}</p>
          </div>
        )}
        {error && <div className="err-text" role="alert">{error}</div>}
        <div className="actions">
          <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || !ready}>{busy ? 'Saving…' : 'Record it'}</button>
        </div>
      </form>
    </Modal>
  );

}
