// ----------------------------------------------------------------------------------
//  Name:    ReleaseRequests.tsx
//  Author:  Mark Casey
//
//  Purpose: In the Promote window: the change requests for the version that are not in the schema,
//           those that are not approved, and whether there is an impact report, which can be made from
//           here. It only warns; the release can go on.
//
//  Exported API:
//   • ReleaseRequests()            → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { AlertTriangle, CircleCheck, FileSearch } from 'lucide-react';
import type { LastReport, ReleaseRequests as Requests } from '../hooks/use-release-requests';
import type { Candidate } from '../lib/candidates';
import { count } from '../lib/text';

// ── Component ──────────────────────────────────────────────
const plain = (c: Candidate) => <><code>{c.id}</code> {c.title.replace(/[`*]/g, '')}</>;

//
// @param onImpact - makes an impact report; undefined = the schema cannot be used yet
//
export function ReleaseRequests({ of: { items, left, open, report }, version, onImpact }: { of: Requests; version: string; onImpact?(): void }) {

  const all = items.length === 1 ? `The change request for ${version} is` : `All ${items.length} change requests for ${version} are`;
  const some = (n: number) => `${n} of ${count(items.length, 'change request')} for ${version} ${n === 1 ? 'is' : 'are'}`;

  return (
    <>
      {left.length ? (
        <>
          <span className="warn"><AlertTriangle size={14} /> {some(left.length)} not in this schema yet</span>
          <ul className="promote-left">{left.map(({ c, partly }) => <li key={c.id}>{plain(c)}{partly && ' (only in part)'}</li>)}</ul>
        </>
      ) : <span className="ok"><CircleCheck size={14} /> {all} in it</span>}
      {open.length ? (
        <>
          <span className="warn"><AlertTriangle size={14} /> {some(open.length)} not approved</span>
          <ul className="promote-left">{open.map(({ c, why }) => <li key={c.id}>{plain(c)} <span className="hint" title={c.status}>· {why}</span></li>)}</ul>
          <p className="hint">On the Change requests page, record the decision or move {open.length === 1 ? 'it' : 'them'} to another version.</p>
        </>
      ) : <span className="ok"><CircleCheck size={14} /> {all} approved</span>}
      {report !== undefined && <ImpactNote report={report} version={version} onImpact={onImpact} />}
    </>
  );

}

function ImpactNote({ report, version, onImpact }: { report: LastReport | null; version: string; onImpact?(): void }) {

  if (report?.about) {

    return <span className="ok"><CircleCheck size={14} /> The impact report of {report.date} is about this schema</span>;

  }

  const byHand = report && !report.date;

  return (
    <>
      <span className={byHand ? 'ok' : 'warn'}>{byHand ? <CircleCheck size={14} /> : <AlertTriangle size={14} />} {byHand ? `There is an impact report, ${report.name}. It was not made by the app, so check that it is about this schema`
        : report ? `The schema is not the one in the impact report of ${report.date} (${report.name})` : `There is no impact report for ${version} yet`}</span>
      <div className="promote-impact"><button type="button" className="small" disabled={!onImpact} onClick={onImpact}><FileSearch size={13} /> {byHand ? 'Make one with the app…' : 'Make the impact report…'}</button><span className="hint">It shows which definitions get new errors with this schema.</span></div>
    </>
  );

}
