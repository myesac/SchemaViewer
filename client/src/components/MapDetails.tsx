// ----------------------------------------------------------------------------------
//  Name:    MapDetails.tsx
//  Author:  Mark Casey
//
//  Purpose: The panel beside the map: what the chosen schema, version or change request is, how far it
//           is, and what can be done next.
//
//  Exported API:
//   • MapActions                   → interface
//   • MapDetails()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { AlertTriangle, ArrowRight, Bell, CircleCheck, Circle, CircleDot, FolderOpen, ListTree, Minus, PencilLine, Plus, Users } from 'lucide-react';
import { markKey } from '../lib/candidate-marks';
import { shortStatus } from '../lib/candidate-text';
import { askedIn } from '../lib/candidates';
import type { CatalogSchema, CatalogTab, CatalogVersion } from '../lib/registry';
import { TONE_TEXT, type MapNode, type Step } from '../lib/schema-map';
import { count } from '../lib/text';
import { PlainMarkdown } from './PlainMarkdown';

// ── Types ──────────────────────────────────────────────────
export interface MapActions {
  openVersion(s: CatalogSchema, v: CatalogVersion): void;
  openList(schema: string, tab: CatalogTab): void;
  openRequests(type: string, key?: string): void;            // the Change requests page, at one of them
  notify(schema: string): void;
  cannotNotify: string;                                      // why not; '' = it can
  addSchema(): void;
}

// ── Constants ──────────────────────────────────────────────
// What to do at the step a version is at.
const NEXT: Record<string, string> = {
  'Requested': 'Write down what should change: make the first change request.',
  'Approved': 'Decide on the open requests, in a Steering Review or one by one.',
  'In the schema': 'Add the approved changes to the schema, and name each SCR in its first $comment or in a description.',
  'Released': 'Open the schema in the Workspace and choose Promote. That copies it to the Registry as this version.',
  'On GitHub': 'The version is only on your computer. Commit and push it, so that others can use it.',
  'Subscribers told': 'Tell the subscribers what changed.',
};

const STEP_ICON = { done: CircleCheck, now: CircleDot, todo: Circle, none: Minus };
const STEP_TEXT = { done: 'done', now: 'next', todo: 'later', none: 'does not apply' };

// ── Steps ──────────────────────────────────────────────────
function Steps({ steps }: { steps: Step[] }) {

  const now = steps.find((s) => s.state === 'now');

  return (
    <>
      <ol className="map-steps" aria-label="Progress of this version">
        {steps.map((s) => {

          const Icon = STEP_ICON[s.state];
          return <li key={s.name} className={s.state}><Icon size={15} aria-hidden="true" /><span>{s.name}<span className="sr-only">: {STEP_TEXT[s.state]}</span></span>{s.note && <span className="hint">{s.note}</span>}</li>;

        })}
      </ol>
      {now ? <p className="map-next"><strong>Next:</strong> {NEXT[now.name]}</p> : <p className="done-line"><CircleCheck size={15} /> Nothing is left to do for this version.</p>}
    </>
  );

}

// ── Panel ──────────────────────────────────────────────────
export function MapDetails({ node, root, steps, isOpen, actions: on, onToggle, onChoose }: {
  node: MapNode; root: MapNode; steps: Step[]; isOpen: boolean; actions: MapActions; onToggle(): void; onChoose(n: MapNode): void;
}) {

  const schema = node.of?.schema, type = node.of?.type.id ?? '', next = steps.find((s) => s.state === 'now')?.name;
  const requests = (label: string, main = false) => <button className={main ? 'primary' : ''} onClick={() => on.openRequests(type, node.c && markKey(node.c))}><PencilLine size={14} /> {label}</button>;
  const tell = schema && <button className={next === 'Subscribers told' ? 'primary' : ''} disabled={!!on.cannotNotify || !schema.subscribers.length} title={on.cannotNotify || (schema.subscribers.length ? undefined : 'Add subscribers first')} onClick={() => on.notify(schema.id)}><Bell size={14} /> Notify subscribers…</button>;

  return (
    <aside className="map-side" aria-label="About what is chosen">
      {node.kind === 'registry' && (
        <>
          <h1>The Registry</h1>
          <p>All schemas your team shares. Each hexagon around it is a schema, and around that are its versions. The number in a schema is how many versions it has, the small one on a version how many change requests (SCRs).</p>
          <ul className="map-list">{root.children.map((t) => <li key={t.id}><button className="link" onClick={() => onChoose(t)}>{t.label}</button><span className="hint">{t.of?.schema?.latest_version ?? 'no version yet'}</span></li>)}</ul>
          <div className="btn-row"><button onClick={on.addSchema}><Plus size={14} /> New schema</button></div>
        </>
      )}

      {node.kind === 'type' && (
        <>
          <p className="map-kind">Schema</p>
          <h1>{node.label}</h1>
          {schema?.description && <p>{schema.description}</p>}
          <dl className="map-facts">
            <dt>Latest version</dt><dd>{schema?.latest_version ?? 'None yet'}</dd>
            <dt>Subscribers</dt><dd>{schema?.subscribers.length ?? 0}</dd>
            <dt>Change requests</dt><dd>{node.requests}</dd>
            {schema?.owner && <><dt>Owner</dt><dd>{schema.owner}</dd></>}
          </dl>
          {schema && !schema.versions.length && <p className="map-next"><strong>Next:</strong> This schema is a draft. Open your schema file in the Workspace and choose Promote to release its first version.</p>}
          {node.children.length > 0 && <p className="hint">Choose a version on the map to see how far it is, and its change requests.</p>}
          <div className="btn-row">
            {schema && <button onClick={() => on.openList(schema.id, 'subscribers')}><Users size={14} /> Subscribers…</button>}
            {schema && <button onClick={() => on.openList(schema.id, 'versions')}><ListTree size={14} /> Edit versions…</button>}
            {requests(node.requests ? 'Change requests' : 'Make a change request')}
            {schema && schema.versions.length > 0 && tell}
          </div>
        </>
      )}

      {node.kind === 'version' && (
        <>
          <p className="map-kind">{node.of!.type.title}</p>
          <h1>Version {node.label}</h1>
          <div className="map-badges"><span className={`badge ${node.tone === 'done' ? 'yes' : 'old'}`}>{node.note}</span>{node.entry?.breaking && <span className="badge breaking">breaking</span>}</div>
          {node.warn && <div className="reg-issue warning"><AlertTriangle size={14} /> Its schema file is not in the folder.</div>}
          <Steps steps={steps} />
          <div className="btn-row">
            {schema && node.entry && <button className={next ? '' : 'primary'} disabled={node.warn || !node.entry.source_path} onClick={() => on.openVersion(schema, node.entry!)}><FolderOpen size={14} /> Open the schema</button>}
            {node.requests > 0 && <button aria-expanded={isOpen} onClick={onToggle}>{isOpen ? 'Hide the SCRs' : `Show ${count(node.requests, 'SCR')}`}</button>}
            {node.requests > 0 && requests('Open in Change requests', next === 'Approved' || next === 'In the schema')}
            {node.entry && tell}
          </div>
        </>
      )}

      {node.kind === 'group' && (
        <>
          <p className="map-kind">{node.of!.type.title}</p>
          <h1>{node.tone === 'old' ? 'Closed requests' : 'Requests without a version'}</h1>
          <p>{node.tone === 'old' ? 'They were answered or are no longer needed. They are kept for the record.' : 'Ideas and questions that are not planned for a version yet. Assign one to a version when it is clear that it should be made.'}</p>
          <div className="btn-row"><button aria-expanded={isOpen} onClick={onToggle}>{isOpen ? 'Hide them' : `Show ${count(node.requests, 'SCR')}`}</button>{requests('Open in Change requests')}</div>
        </>
      )}

      {node.kind === 'request' && (
        <>
          <p className="map-kind">{node.of!.type.title} · {node.version}</p>
          <h1>{node.label}</h1>
          <p><strong>{node.note}</strong></p>
          <div className="map-badges"><span className={`badge ${node.tone === 'done' ? 'yes' : 'old'}`}>{TONE_TEXT[node.tone]}</span>{node.c!.status && <span className="badge old" title={node.c!.status}>{shortStatus(node.c!.status)}</span>}{node.c!.priority === 'High' && <span className="badge breaking">High</span>}</div>
          {askedIn(node.c!.text) && <div className="map-asked"><h2>What is asked</h2><PlainMarkdown text={askedIn(node.c!.text)} /></div>}
          <p className="map-next"><strong>Next:</strong> {node.tone === 'done' ? 'Nothing. The schema has this change.' : node.tone === 'old' ? 'Nothing. It is closed.' : node.tone === 'ready' ? NEXT['In the schema'] : 'Decide whether this change should be made.'}</p>
          <div className="btn-row">{requests(node.tone === 'open' ? 'Decide in Change requests' : 'Open in Change requests', node.tone === 'open')}{node.of!.groups.length > 0 && <button className="ghost" onClick={() => onChoose(root.children.flatMap((t) => t.children).find((v) => v.children.includes(node))!)}>Back to {node.version} <ArrowRight size={14} /></button>}</div>
        </>
      )}
    </aside>
  );

}
