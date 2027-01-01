// ----------------------------------------------------------------------------------
//  Name:    schema-map.ts
//  Author:  Mark Casey
//
//  Purpose: The map of the registry: the registry in the middle, around it the schemas, their versions,
//           and the change requests of the version that is open. Says what each of them means, which
//           steps a version has been through, and where everything is drawn.
//
//  Exported API:
//   • TypeRequests                 → interface
//   • Tone, MapNode                → types
//   • toneOf(), TONE_TEXT          → Tone, what it means for people
//   • versionKey()                 → string
//   • buildMap()                   → MapNode
//   • Step, versionSteps()         → interface, Step[]
//   • Placed, layoutMap()          → interface, Placed[]
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { approvalGap } from './candidate-files';
import { markKey, type Marks } from './candidate-marks';
import { stateOf } from './candidate-text';
import type { Candidate, CandidateGroup } from './candidates';
import { compareVersions, isVersion, type CatalogSchema, type CatalogVersion } from './registry';
import type { SchemaType } from './schema-types';
import { count } from './text';

// ── Types ──────────────────────────────────────────────────
// A schema with its change requests, as they are on disk.
export interface TypeRequests {
  type:    SchemaType;
  schema?: CatalogSchema;
  groups:  CandidateGroup[];
  marks:   Marks;
  index:   string;
}

// done: finished · ready: approved, still to do · open: not decided or not released · old: over
export type Tone = 'done' | 'released' | 'ready' | 'open' | 'old';

export interface MapNode {
  id:       string;
  kind:     'registry' | 'type' | 'version' | 'group' | 'request';
  label:    string;
  note:     string;                // under the label, and for screen readers
  tone:     Tone;
  moving:   boolean;               // something still has to happen here
  warn?:    boolean;
  requests: number;                // how many change requests it has
  of?:      TypeRequests;
  version?: string;                // or the folder of a group
  entry?:   CatalogVersion;        // of a version that is released
  c?:       Candidate;
  children: MapNode[];
}

// ── Requests ───────────────────────────────────────────────
export const TONE_TEXT: Record<Tone, string> = {
  done: 'In the schema', released: 'Released', ready: 'Approved, not in the schema yet', open: 'Not decided yet', old: 'Closed',
};

export function toneOf(c: Candidate, closed: boolean, { marks, index }: Pick<TypeRequests, 'marks' | 'index'>): Tone {

  return closed || stateOf(c.status) === 'closed' ? 'old' : marks[markKey(c)]?.done ? 'done' : approvalGap(c, index) ? 'open' : 'ready';

}

const plain = (title: string) => title.replace(/[`*]/g, '');

// ── The nodes ──────────────────────────────────────────────
export const versionKey = (type: string, folder: string) => `v:${type}/${folder}`;

function versionNode(of: TypeRequests, version: string, open: string, missing: Set<string>): MapNode {

  const entry = of.schema?.versions.find((v) => v.version === version), group = of.groups.find((g) => g.folder === version), id = versionKey(of.type.id, version);
  const kind = group && group.kind !== 'version' ? 'group' : 'version', latest = !!entry && of.schema?.latest_version === version, items = group?.items ?? [];
  const warn = !!entry?.source_path && missing.has(entry.source_path);
  const what = kind === 'group' ? '' : !entry ? 'not released yet' : latest ? 'latest' : entry.deprecated ? 'deprecated' : 'released';

  return {
    id, kind, version, entry, of, warn, requests: items.length, label: kind === 'version' ? version : group!.kind === 'closed' ? 'Closed' : 'Ideas',
    note: what, tone: group?.kind === 'closed' || entry?.deprecated ? 'old' : latest ? 'done' : entry ? 'released' : 'open', moving: kind === 'version' && !entry,
    children: id !== open ? [] : items.map((c): MapNode => {

      const tone = toneOf(c, group!.kind === 'closed', of);
      return { id: `r:${of.type.id}/${markKey(c)}`, kind: 'request', label: c.id, note: plain(c.title), tone, moving: tone === 'open' || tone === 'ready', requests: 0, of, version, c, children: [] };

    }),
  };

}

//
// @param open    - the ID of the version whose requests are shown; '' = none
// @param missing - the schema files that are not in the folder
// @param pending - how many changes the subscribers of a schema were not told, by its ID
//
export function buildMap(types: TypeRequests[], open: string, missing: Set<string>, pending: Record<string, number>): MapNode {

  const shown = types.filter((t) => t.schema || t.groups.length);

  return {
    id: 'registry', kind: 'registry', label: 'Registry', note: count(shown.length, 'schema'), tone: 'done', moving: false, requests: 0,
    children: shown.map((of): MapNode => {

      const versions = [...new Set([...of.schema?.versions.map((v) => v.version) ?? [], ...of.groups.filter((g) => g.kind === 'version').map((g) => g.folder)])].filter(isVersion).sort((a, b) => compareVersions(b, a));
      const groups = of.groups.filter((g) => g.kind !== 'version').map((g) => g.folder), people = of.schema?.subscribers.length ?? 0;
      return {
        id: `t:${of.type.id}`, kind: 'type', of, label: of.type.title, note: of.schema && !of.schema.versions.length ? 'draft' : count(people, 'subscriber'),
        tone: of.schema?.deprecated ? 'old' : of.schema?.versions.length ? 'done' : 'open', moving: !of.schema?.versions.length || (pending[of.type.id] ?? 0) > 0,
        requests: of.groups.reduce((n, g) => n + g.items.length, 0), children: [...versions, ...groups].map((v) => versionNode(of, v, open, missing)),
      };

    }),
  };

}

// ── The steps of a version ─────────────────────────────────
// now: the first one that is not finished · none: there is nothing to do for it
export interface Step { name: string; state: 'done' | 'now' | 'todo' | 'none'; note: string }

//
// @param sent - whether the version is on GitHub; undefined = not known, e.g. no git repository
// @param told - what the subscribers were not told about this version yet
//
export function versionSteps(node: MapNode, sent: boolean | undefined, told: number): Step[] {

  const { entry, of } = node, items = of?.groups.find((g) => g.folder === node.version)?.items ?? [], n = items.length, people = of?.schema?.subscribers.length ?? 0;
  const tones = items.map((c) => toneOf(c, false, of!)), applied = tones.filter((t) => t === 'done' || t === 'old').length, approved = tones.filter((t) => t !== 'open').length;
  const step = (name: string, done: boolean | null, note: string) => ({ name, done, note });

  const all = [
    step('Requested', n ? true : null, n ? count(n, 'change request') : 'No change requests'),
    step('Approved', n ? approved === n : null, n ? `${approved} of ${n}` : ''),
    step('In the schema', n ? applied === n : null, n ? `${applied} of ${n}` : ''),
    step('Released', !!entry, entry ? entry.released ?? '' : 'Not yet'),
    step('On GitHub', entry && sent === undefined ? null : !!entry && !!sent, !entry ? '' : sent === undefined ? 'Not known' : sent ? '' : 'Not sent yet'),
    step('Subscribers told', entry && !people ? null : !!entry && !told, !entry ? '' : !people ? 'No subscribers' : told ? 'Not yet' : ''),
  ];

  const now = all.findIndex((s) => s.done === false);
  return all.map(({ name, done, note }, i) => ({ name, note, state: done === null ? 'none' : done ? 'done' : i === now ? 'now' : 'todo' }));

}

// ── Where it is drawn ──────────────────────────────────────
export interface Placed { node: MapNode; x: number; y: number; angle: number; parent?: Placed }

const RING = [0, 165, 330, 495];                     // how far from the middle each level is
const ROOM = [0, 150, 92, 23];                       // the room along the ring that one node needs
const WIDEST = 2.7;                                  // radians; how far a few versions are spread around their schema

//
// Places the nodes in rings around the registry. When there are too many for a ring, all rings grow.
//
export function layoutMap(root: MapNode): Placed[] {

  const need = (node: MapNode, depth: number): number => Math.max(ROOM[depth] / RING[depth], node.children.reduce((sum, c) => sum + need(c, depth + 1), 0));
  const needs = root.children.map((c) => need(c, 1)), total = needs.reduce((a, b) => a + b, 0), full = 2 * Math.PI * 0.96;
  const grow = Math.max(1, total / full), spread = Math.max(1, Math.min(full / (total || 1), WIDEST / Math.max(...needs, 0.1))) / grow;
  const gap = root.children.length ? (2 * Math.PI - total * spread) / root.children.length : 0, out: Placed[] = [];

  const place = (node: MapNode, depth: number, from: number, width: number, parent?: Placed) => {

    const angle = from + width / 2, r = RING[depth] * grow, me: Placed = { node, angle, x: Math.cos(angle) * r, y: Math.sin(angle) * r, parent };
    out.push(me);
    const sizes = node.children.map((c) => need(c, depth + 1)), sum = sizes.reduce((a, b) => a + b, 0) || 1;
    let at = from;

    node.children.forEach((c, i) => {

      place(c, depth + 1, at, width * sizes[i] / sum, me); at += width * sizes[i] / sum;

    });

  };

  const core: Placed = { node: root, angle: 0, x: 0, y: 0 };
  out.push(core);
  let at = -(needs[0] ?? 0) * spread / 2;            // the first schema is on the right

  root.children.forEach((c, i) => {

    place(c, 1, at, needs[i] * spread, core); at += needs[i] * spread + gap;

  });

  return out;

}
