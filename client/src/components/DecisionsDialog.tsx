// ----------------------------------------------------------------------------------
//  Name:    DecisionsDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Records the decisions of a Steering Review together: every change request that is open in
//           one list, saved in one go. Shows under each one what will be written.
//
//  Exported API:
//   • DecisionsDialog()            → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import type { Candidates, Entered } from '../hooks/use-candidates';
import { INDEX_FILE } from '../lib/candidate-index';
import { markKey } from '../lib/candidate-marks';
import { decidedStatus, decisionLine, shortStatus, type Decision, type Outcome } from '../lib/candidate-text';
import type { Candidate } from '../lib/candidates';
import { goesTo, outcomesFor, reasonFor } from '../lib/decisions';
import { today } from '../lib/registry';
import { breakingText, groupName, reviewGroups } from '../lib/review-page';
import { count } from '../lib/text';
import { BranchNote, VersionNote } from './CandidateNotes';
import { Modal } from './Dialogs';
import { PlainMarkdown } from './PlainMarkdown';

// ── Types ──────────────────────────────────────────────────
type Row = Entered['rows'][string];

// ── Dialog ─────────────────────────────────────────────────
export function DecisionsDialog({ cand, onClose }: { cand: Candidates; onClose(): void }) {

  const [all] = useState(() => reviewGroups(cand.groups ?? [], cand.index));
  const [withDeferred, setWithDeferred] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Kept when the window is closed, as a review can take a while.
  const entered: Entered = cand.entered ?? { who: cand.decider, on: today(), rows: {} };
  const change = (to: Partial<Entered>) => cand.setEntered({ ...entered, ...to });
  const setRow = (c: Candidate, row: Row | undefined) => change({ rows: Object.fromEntries([...Object.entries(entered.rows).filter(([k]) => k !== markKey(c)), ...(row ? [[markKey(c), row] as const] : [])]) });

  const rowFor = (c: Candidate): Row | undefined => entered.rows[markKey(c)];
  const deferred = all.reduce((n, g) => n + g.deferred.length, 0);
  // One that has a decision already is never hidden, as it would be saved too.
  const groups = all.map((g) => ({ ...g, items: [...g.open, ...g.deferred.filter((c) => withDeferred || rowFor(c))] })).filter((g) => g.items.length);
  const decided = groups.flatMap((g) => g.items).flatMap((c) => {

    const row = rowFor(c);
    return row ? [{ c, decision: { outcome: row.outcome, reason: row.reason, who: entered.who, on: entered.on }, to: row.to }] : [];

  });

  const save = async () => {

    setBusy(true); setError('');

    try {

      await cand.decideAll(decided);
      onClose();

    } catch (e) {

      setError((e as Error).message); setBusy(false);

    }

  };

  if (!all.length) {

    return (
      <Modal title="Enter the decisions" onClose={onClose}>
        <div className="tool-body"><p>There is nothing to decide: every change request is approved or closed.</p><div className="actions"><button onClick={onClose}>Close</button></div></div>
      </Modal>
    );

  }

  return (
    <Modal full title="Enter the decisions" onClose={() => busy || onClose()}>
      <form className="tool-body decisions" onSubmit={(e) => {

        e.preventDefault(); save();

      }}>
        <BranchNote branch={cand.otherBranch} />
        <div className="decisions-top">
          <label>Decided by<input value={entered.who} required disabled={busy} placeholder="e.g. Mark" onChange={(e) => change({ who: e.target.value })} /></label>
          <label>Date<input type="date" value={entered.on} required disabled={busy} onChange={(e) => change({ on: e.target.value })} /></label>
          {deferred > 0 && <label className="check"><input type="checkbox" checked={withDeferred} disabled={busy} onChange={(e) => setWithDeferred(e.target.checked)} />Also show the {deferred === 1 ? 'deferred one' : `${deferred} deferred ones`}</label>}
        </div>
        <div className="decisions-list" role="region" aria-label="Change requests" tabIndex={0}>
          {groups.map((g) => (
            <section key={g.folder} aria-label={groupName(g)}>
              <h3>{groupName(g)}</h3>
              {g.items.map((c) => <Line key={markKey(c)} c={c} row={rowFor(c)} who={entered.who} on={entered.on} busy={busy} cand={cand} onChange={(row) => setRow(c, row)} />)}
            </section>
          ))}
        </div>
        {error && <div className="err-text" role="alert">{error}</div>}
        <div className="actions">
          <span className="hint" role="status">{decided.length ? `This changes the files of ${count(decided.length, 'request')}${cand.index && ` and ${INDEX_FILE}`}: all of them, or none if something goes wrong.` : 'Choose a decision for each request that was discussed. The others stay as they are.'}</span>
          {decided.length > 0 && <button type="button" disabled={busy} onClick={() => cand.setEntered(null)}>Clear</button>}
          <button type="button" disabled={busy} title="What you filled in is kept until you close the app" onClick={onClose}>Close</button>
          <button className="primary" disabled={busy || !decided.length}>{busy ? 'Saving…' : decided.length ? `Record ${count(decided.length, 'decision')}` : 'Record'}</button>
        </div>
      </form>
    </Modal>
  );

}

// One request: what was decided, and when it is, the reason and what is written.
function Line({ c, row, who, on, busy, cand, onChange }: { c: Candidate; row?: Row; who: string; on: string; busy: boolean; cand: Candidates; onChange(row: Row | undefined): void }) {

  const released = cand.isReleased(c), { folders } = cand;

  // An answer often leads to a proposal, so an answered question stays, as it does for one decision.
  const choose = (outcome: Outcome | '') => onChange(outcome ? { outcome, reason: row?.reason ?? '', to: outcome === 'Answered' ? c.folder : goesTo(c, outcome, released, folders) } : undefined);

  const places = () => {

    const usual = goesTo(c, row!.outcome, released, folders), targets = cand.targets(c);
    const more = /^approved/i.test(row!.outcome) && !released ? targets.filter((t) => t.kind === 'next' || t.kind === 'new').map((t) => ({ folder: t.folder, text: `For ${t.folder}, ${t.note}` })) : [];
    const name = (folder: string) => (folder === folders.open ? 'without a version' : folder === folders.closed ? 'closed' : `in ${folder}`);
    return [{ folder: c.folder, text: `Stays ${name(c.folder)}` }, ...(usual === c.folder ? [] : [{ folder: usual, text: usual === folders.closed ? 'Moves to the closed ones' : 'Goes back to the ones without a version' }]), ...more];

  };

  const decision: Decision | null = row ? { outcome: row.outcome, reason: row.reason, who, on } : null, reason = row && reasonFor(row.outcome);
  const options = row ? places() : [], ready = decision && !!who.trim() && !!on && (!reason!.needed || !!row!.reason.trim());

  return (
    <div className={`decision ${row ? 'on' : ''}`} role="group" aria-label={c.id}>
      <div className="decision-row">
        <code>{c.id}</code>
        <span className="decision-name">{c.title.replace(/[`*]/g, '')} <span className="hint">{[breakingText(c) === 'Not known yet' ? '' : breakingText(c), c.priority && `priority ${shortStatus(c.priority)}`, shortStatus(c.status)].filter(Boolean).join(' · ')}</span></span>
        <select aria-label={`Decision on ${c.id}`} value={row?.outcome ?? ''} disabled={busy} onChange={(e) => choose(e.target.value as Outcome | '')}>
          <option value="">Not decided</option>
          {outcomesFor(released).map((o) => <option key={o}>{o}</option>)}
        </select>
        {row && <select aria-label={`Where ${c.id} goes`} value={row.to} disabled={busy || options.length < 2} onChange={(e) => onChange({ ...row, to: e.target.value })}>{options.map((o) => <option key={o.folder} value={o.folder}>{o.text}</option>)}</select>}
      </div>
      {row && (
        <>
          <label className="decision-reason">{reason!.label}<textarea rows={2} value={row.reason} required={reason!.needed} disabled={busy} onChange={(e) => onChange({ ...row, reason: e.target.value })} /></label>
          {ready && <div className="decision-text"><PlainMarkdown text={decisionLine(decision)} /><p className="hint">Status: “{decidedStatus(c.status, row.outcome)}”</p></div>}
          {row.to !== c.folder && <VersionNote to={row.to} breaking={c.breaking} targets={cand.targets(c)} />}
        </>
      )}
    </div>
  );

}
