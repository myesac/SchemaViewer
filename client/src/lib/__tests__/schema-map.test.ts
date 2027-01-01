// ----------------------------------------------------------------------------------
//  Name:    schema-map.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the map of the registry, the steps of a version, and the table of subscribers.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import type { Candidate } from '../candidates';
import { follow, peopleOf } from '../people-table';
import type { Catalog, CatalogSchema } from '../registry';
import { buildMap, layoutMap, versionKey, versionSteps, type TypeRequests } from '../schema-map';

// ── Fixtures ───────────────────────────────────────────────
const request = (n: number, folder: string, status: string): Candidate => ({ id: `SCR-${String(n).padStart(3, '0')}`, folder, file: `SCR-${n}.md`, title: `\`change\` ${n}`, status, priority: '', breaking: '', text: '' });
const ada = { name: 'Ada', email: 'Ada@example.com' }, bob = { name: 'Bob', email: 'bob@example.com' };
const venue: CatalogSchema = { id: 'venue', title: 'Venue', latest_version: '2.1.0', subscribers: [ada, bob], versions: [{ version: '2.1.0', released: '2026-10-20', source_path: 'v/2.1.0/a.json' }, { version: '1.0.0', deprecated: true }] };
const tam: CatalogSchema = { id: 'tam', title: 'TAM', subscribers: [{ name: '', email: 'ada@example.com' }], versions: [] };

const typeOf = (schema: CatalogSchema, more: Partial<TypeRequests> = {}): TypeRequests => ({ type: { id: schema.id, title: schema.title, candidates: 'cc', released: 'v', main: true }, schema, groups: [], marks: {}, index: '', ...more });
const types = [typeOf(venue, {
  marks: { '2.1.0/SCR-001': { done: true } },
  groups: [
    { folder: '3.0.0', kind: 'version', items: [request(2, '3.0.0', 'Approved'), request(3, '3.0.0', 'Proposed'), request(4, '3.0.0', 'Rejected')] },
    { folder: '2.1.0', kind: 'version', items: [request(1, '2.1.0', 'Landed (2.1.0)')] },
    { folder: 'unassigned', kind: 'open', items: [request(5, 'unassigned', 'Question')] },
  ],
}), typeOf(tam)];
const mapOf = (open = '') => buildMap(types, open, new Set(['v/2.1.0/a.json']), { venue: 1 });

// ── Tests ──────────────────────────────────────────────────
describe('the map', () => {

  it('shows released and planned versions, the newest first, and what they are', () => {

    const [first, second] = mapOf().children;
    expect(first.children.map((v) => [v.label, v.note, v.tone, v.requests, v.moving])).toEqual([
      ['3.0.0', 'not released yet', 'open', 3, true], ['2.1.0', 'latest', 'done', 1, false], ['1.0.0', 'deprecated', 'old', 0, false], ['Ideas', '', 'open', 1, false],
    ]);
    expect(first.children[1].warn).toBe(true);
    expect([second.note, second.tone, second.children]).toEqual(['draft', 'open', []]);

  });

  it('opens one version, with the state of each request', () => {

    const open = mapOf(versionKey('venue', '3.0.0')).children[0].children;
    expect(open.map((v) => v.children.length)).toEqual([3, 0, 0, 0]);
    expect(open[0].children.map((r) => [r.label, r.note, r.tone])).toEqual([['SCR-002', 'change 2', 'ready'], ['SCR-003', 'change 3', 'open'], ['SCR-004', 'change 4', 'old']]);

  });

  it('says which step a version is at', () => {

    const [planned, latest, old] = mapOf().children[0].children;
    expect(versionSteps(planned, undefined, 0).map((s) => s.state)).toEqual(['done', 'now', 'todo', 'todo', 'todo', 'todo']);
    expect(versionSteps(latest, false, 1).map((s) => s.state)).toEqual(['done', 'done', 'done', 'done', 'now', 'todo']);
    expect(versionSteps(latest, true, 0).every((s) => s.state === 'done')).toBe(true);
    expect(versionSteps(old, undefined, 0).map((s) => s.state)).toEqual(['none', 'none', 'none', 'done', 'none', 'done']);

  });

  it('leaves room between the nodes, also with very many requests', () => {

    const many = [typeOf(venue, { groups: [{ folder: '3.0.0', kind: 'version', items: Array.from({ length: 160 }, (_, i) => request(i, '3.0.0', 'Proposed')) }] }), typeOf(tam)];

    for (const root of [mapOf(), mapOf(versionKey('venue', '3.0.0')), buildMap(many, versionKey('venue', '3.0.0'), new Set(), {})]) {

      const placed = layoutMap(root);

      placed.forEach((a, i) => placed.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.node.kind === 'request' && b.node.kind === 'request' ? 20 : 60)));

    }

    expect(layoutMap(buildMap([], '', new Set(), {}))).toHaveLength(1);

  });

});

describe('the table of subscribers', () => {

  const catalog: Catalog = { schemas: [venue, tam] };

  it('has one row for a person, whatever the capitals in the address', () => {

    expect(peopleOf(catalog).map((p) => [p.name, p.email, [...p.follows]])).toEqual([['Ada', 'Ada@example.com', [0, 1]], ['Bob', 'bob@example.com', [0]]]);

  });

  it('changes only the list of that schema', () => {

    const added = follow(catalog, bob, 1, true);
    expect(added.schemas[1].subscribers.map((s) => s.email)).toEqual(['ada@example.com', 'bob@example.com']);
    expect(added.schemas[0]).toBe(venue);
    expect(follow(added, bob, 1, true).schemas[1]).toBe(added.schemas[1]);
    expect(follow(catalog, ada, 1, false).schemas.map((s) => s.subscribers.length)).toEqual([2, 0]);

  });

});
