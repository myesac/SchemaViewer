// ----------------------------------------------------------------------------------
//  Name:    candidates.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests reading change requests, finding them in a schema, and remembering the ticks.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkCandidate, findSchema, mentionsIn, namesIn, notIn, readCheckWith, type CheckWith, type Finding } from '../candidate-check';
import { browserMarks, byHand, changeTicks, checked, forgetBrowserMarks, readTicks, reviewText, toCheck, type Mark } from '../candidate-marks';
import { askedIn, parseCandidate, readCandidates, sectionOf } from '../candidates';
import { Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

// ── Fixtures ───────────────────────────────────────────────
const store = new Map<string, string>();

beforeEach(() => {

  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });

});

afterEach(() => vi.unstubAllGlobals());

const scr = (id: string, title: string, what = 'Something.', heading = 'What') => `# ${id} — ${title}\r\n\r\n- **Identified:** 2026-10-07, Murat\r\n- **Breaking?** Non-breaking\r\n- **Priority:** **High**\r\n- **Status:** Approved with changes, and\r\n  more on the next line\r\n\r\n## ${heading}\r\n\r\n${what}\r\n\r\n## Decision\r\n\r\n**Approved**, Mark.\r\n\r\n---\r\n\r\n## More detail\r\n\r\nText\r\n`;
const parse = (id: string, what?: string) => parseCandidate(scr(id, 'A field', what), '3.0.0', `${id}-a-field.md`);
const withSchema = (schema: object, more: Partial<CheckWith> = {}): CheckWith => ({ mentions: mentionsIn(schema), notes: '', names: namesIn(schema), before: null, ...more });

// ── Tests ──────────────────────────────────────────────────
describe('a change request', () => {

  it('is read from its file', () => {

    const c = parseCandidate(scr('SCR-034', 'Jira `links`'), '2.1.0', 'SCR-034-jira-links.md');
    expect(c).toMatchObject({ id: 'SCR-034', folder: '2.1.0', title: 'Jira `links`', status: 'Approved with changes, and more on the next line', priority: 'High', breaking: 'Non-breaking' });
    expect([askedIn(c.text), sectionOf(c.text, 'decision'), sectionOf(c.text, 'gone')]).toEqual(['Something.', '**Approved**, Mark.', '']);

  });

  it('can miss its parts, and can have another heading', () => {

    expect(parseCandidate('nothing here', 'x', 'SCR-007-is-it-safe.md')).toMatchObject({ title: 'is it safe', status: '', priority: '' });
    expect(askedIn(scr('SCR-055', 'Address', 'An address.', 'Proposal (Finian, to agree)').replace(/\r/g, ''))).toBe('An address.');

  });

  it('is listed by version, newest first, then open and closed ones', async () => {

    const file = scr('SCR-001', 'x');
    const ws = new Workspace(fakeFolder({
      'cc/README.md': '', 'cc/2.1.0/SCR-010-b.md': file, 'cc/2.1.0/SCR-009-a.md': file, 'cc/2.1.0/impact-report.md': '', 'cc/10.0.0/SCR-070-a.md': file, 'cc/3.0.0/SCR-001-a.md': file,
      'cc/closed/SCR-017-a.md': file, 'cc/unassigned/SCR-007-a.md': file, 'cc/empty/notes.md': '',
    }).root);
    expect((await readCandidates(ws, 'cc'))!.map((g) => [g.folder, g.kind, g.items.map((c) => c.id)])).toEqual([
      ['10.0.0', 'version', ['SCR-070']], ['3.0.0', 'version', ['SCR-001']], ['2.1.0', 'version', ['SCR-009', 'SCR-010']], ['unassigned', 'open', ['SCR-007']], ['closed', 'closed', ['SCR-017']],
    ]);
    expect(await readCandidates(ws, 'gone')).toBeNull();

  });

});

describe('what a schema names', () => {

  it('includes the numbers that stand alone in a list, and tells parts from the whole', () => {

    const m = mentionsIn({ $comment: 'v2.1.0: additions to 2.0.0 (SCR-004, 005 and 038; parts of 039 and 044). See change-candidates/2.1.0/.' });
    expect([...m].map(([id, x]) => [id, x.listed, x.partly])).toEqual([['SCR-004', true, false], ['SCR-005', true, false], ['SCR-038', true, false], ['SCR-039', true, true], ['SCR-044', true, true]]);

  });

  it('does not take other numbers for requests', () => {

    expect([...mentionsIn({ description: 'At most 100 characters, 200 in all. SCR-060, 255 characters; SCR-013 / 061. From 2026.' }).keys()]).toEqual(['SCR-060', 'SCR-013', 'SCR-061']);

  });

  it('has the places', () => {

    const m = mentionsIn({ properties: { a: { description: 'New. SCR-034.' }, b: { allOf: [{ $comment: 'SCR-034: rule' }] } } });
    expect(m.get('SCR-034')).toEqual({ listed: false, partly: false, places: [['properties', 'a'], ['properties', 'b', 'allOf', 0]] });

  });

});

describe('checking a request', () => {

  it('says it is applied only when the schema names it', () => {

    const schema = { $comment: 'SCR-001, 002; parts of 003', properties: { x: { description: 'SCR-004' }, branched_from: {} } };
    const verdict = (id: string, more?: Partial<CheckWith>, what?: string) => checkCandidate(parse(id, what), withSchema(schema, more)).verdict;

    expect([verdict('SCR-001'), verdict('SCR-002'), verdict('SCR-003'), verdict('SCR-004'), verdict('SCR-005')]).toEqual(['applied', 'applied', 'partly', 'applied', 'missing']);
    expect(verdict('SCR-005', { notes: '- Names (SCR-004, 005)' })).toBe('unsure');

  });

  it('points to names that are new or gone since the version before', () => {

    const before = namesIn({ properties: { branched_from_version: {}, change_log: {} } });
    const f = checkCandidate(parse('SCR-001', '`branched_from_version` becomes `branched_from`, beside `change_log` and `not_there`.'), withSchema({ properties: { branched_from: {}, change_log: {} } }, { before }));
    expect(f).toEqual({ verdict: 'unsure', places: [], why: ['The schema does not name it.', 'New in this version, and in the request: branched_from.', 'No longer in this version, and in the request: branched_from_version.'] });

  });

  it('reads the schema of the version, the one before, and the release notes', async () => {

    const ws = new Workspace(fakeFolder({
      'rel/2.0.0/v-schema.json': '{"old_name":1}', 'rel/2.1.0/v-schema.json': '{"mid_name":1}', 'rel/3.0.0/v-schema.json': '{"$comment":"SCR-001","new_name":1}', 'rel/3.0.0/a.json': '[]', 'rel/3.0.0/RELEASE-NOTES.md': 'SCR-002', 'rel/4.0.0/v-schema.json': '{',
      'cc/3.0.0/schema/v-schema.json': '{}', 'cc/3.1.0/schema/v-schema.json': '{"$comment":"SCR-070"}',
    }).root);
    const find = (v: string) => findSchema(ws, 'rel', 'cc', v);
    expect([await find('3.0.0'), await find('3.1.0'), await find('3.2.0')]).toEqual([{ path: 'rel/3.0.0/v-schema.json', draft: false }, { path: 'cc/3.1.0/schema/v-schema.json', draft: true }, null]);

    const released = await readCheckWith(ws, 'rel', '3.0.0', (await find('3.0.0'))!), draft = await readCheckWith(ws, 'rel', '3.1.0', (await find('3.1.0'))!);
    expect([[...released.mentions.keys()], released.notes, [...released.before!]]).toEqual([['SCR-001'], 'SCR-002', ['mid_name']]);
    expect([[...draft.mentions.keys()], draft.notes, draft.before!.has('new_name')]).toEqual([['SCR-070'], '', true]);
    await expect(readCheckWith(ws, 'rel', '4.0.0', (await find('4.0.0'))!)).rejects.toThrow('rel/4.0.0/v-schema.json cannot be read');

  });

  it('lists what is not in a schema before its release', () => {

    const items = ['SCR-001', 'SCR-002', 'SCR-003', 'SCR-004', 'SCR-005'].map((id) => parse(id)), by: Record<string, boolean> = { 'SCR-004': true, 'SCR-005': false };
    const left = notIn(items, { $comment: 'SCR-001, 005; parts of 002' }, (c) => by[c.id]);
    expect(left.map((x) => [x.c.id, x.partly])).toEqual([['SCR-002', true], ['SCR-003', false], ['SCR-005', false]]);
    expect(notIn(items, null, () => undefined)).toHaveLength(5);

  });

});

describe('the ticks', () => {

  const found = (verdict: Finding['verdict']): Finding => ({ verdict, why: ['Because.'], places: [] });
  const applied = found('applied'), missing = found('missing'), done: Mark = { done: true }, hand: Mark = { done: true, by: 'Ann', on: '2026-12-01' };

  it('leaves completed requests alone until a full review', () => {

    const marks = [undefined, done, hand, { ...hand, done: false }];
    expect(marks.map((m) => toCheck(m, false))).toEqual([true, false, false, false]);
    expect(marks.map((m) => toCheck(m, true))).toEqual([true, true, true, true]);

  });

  it('come from the check, but not for a draft, and keep what a person decided', () => {

    expect([checked(undefined, applied, false), checked(done, missing, false), checked(undefined, applied, true), checked(hand, missing, false)]).toEqual([done, undefined, undefined, hand]);

  });

  it('has a name when a person decides, until that is what the check says', () => {

    expect(byHand(true, ' Ann ', '2026-12-01', missing, false)).toEqual(hand);
    expect(byHand(true, '', '2026-12-01', undefined, false)).toEqual({ done: true, by: 'hand', on: '2026-12-01' });
    expect([byHand(false, 'Ann', 'x', missing, false), byHand(true, 'Ann', 'x', applied, false), byHand(false, 'Ann', 'x', applied, true)]).toEqual([undefined, done, undefined]);

  });

  it('are in a file with one line for each, which two people write the same', async () => {

    const f = fakeFolder({}), ws = new Workspace(f.root);
    expect(await readTicks(ws, 'cc/applied.json')).toBeNull();
    expect(await changeTicks(ws, 'cc/applied.json', () => ({ 'a/SCR-002': undefined }))).toEqual({ marks: {}, written: false });
    expect(f.text('cc/applied.json')).toBeUndefined();

    await changeTicks(ws, 'cc/applied.json', () => ({ '10.0.0/SCR-001': done, '2.1.0/SCR-010': { ...hand, by: 'Case,true "x"' }, '2.1.0/SCR-009': done, 'x/SCR-003': { done: false } }));
    expect(f.text('cc/applied.json')).toBe(`{
  "format": "viasat-schema-hub/candidates",
  "version": 1,
  "applied": {
    "2.1.0/SCR-009": { "done": true },
    "2.1.0/SCR-010": { "done": true, "by": "Case,true \\"x\\"", "on": "2026-12-01" },
    "10.0.0/SCR-001": { "done": true }
  }
}
`);
    expect(Object.keys((await readTicks(ws, 'cc/applied.json'))!)).toHaveLength(3);
    expect((await changeTicks(ws, 'cc/applied.json', (now) => ({ ...now }))).written).toBe(false);
    await ws.scan();
    expect(ws.files).toEqual([]);

  });

  it('keeps both of two quick changes', async () => {

    const ws = new Workspace(fakeFolder({}).root);
    await Promise.all(['a', 'b', 'c'].map((k) => changeTicks(ws, 't.json', (now) => ({ ...now, [k]: done }))));
    expect(await readTicks(ws, 't.json')).toEqual({ a: done, b: done, c: done });

  });

  it('does not replace a file it cannot read', async () => {

    const conflict = '{\n<<<<<<< HEAD\n}', f = fakeFolder({ 't.json': conflict, 'other.json': '{"a":1}' }), ws = new Workspace(f.root);
    await expect(changeTicks(ws, 't.json', () => ({ a: done }))).rejects.toThrow('cannot be read, so they are not changed');
    await expect(changeTicks(ws, 'other.json', () => ({ a: done }))).rejects.toThrow('is not a file with ticks');
    expect([f.text('t.json'), f.text('other.json')]).toEqual([conflict, '{"a":1}']);

  });

  it('takes over the ticks that were in the browser, once', () => {

    const old = { verdict: 'applied', why: [], places: [] };
    store.set('schema-explorer.candidates.v1', JSON.stringify({ repo: { a: { ...old, done: true, by: 'check', at: 1 }, b: { ...old, done: true, by: 'hand', at: 1 }, c: { ...old, done: false, by: 'check' } }, other: {} }));
    expect([browserMarks('repo'), browserMarks('constructor')]).toEqual([{ a: done, b: { done: true, by: 'hand' } }, {}]);
    forgetBrowserMarks('repo');
    expect([browserMarks('repo'), store.get('schema-explorer.candidates.v1')]).toEqual([{}, '{"other":{}}']);

    for (const bad of ['{', '[1]', '{"repo":3}', '{"repo":{"a":{"done":"yes"}}}']) {

      store.set('schema-explorer.candidates.v1', bad);
      expect(browserMarks('repo')).toEqual({});

    }

  });

  it('says what a full review changed', () => {

    const ids = new Map([['a', 'SCR-001'], ['b', 'SCR-002'], ['c', 'SCR-003'], ['d', 'SCR-004']]);
    expect(reviewText(ids, { b: done, c: hand, d: done }, { a: done, c: hand, d: done }, { a: applied, b: missing, c: missing, d: applied }))
      .toBe('Full review: 4 requests checked. Now applied: SCR-001. No longer named in the schema: SCR-002. A tick by hand differs from what was found: SCR-003.');
    expect(reviewText(new Map([['a', 'SCR-001']]), { a: done }, { a: done }, { a: applied })).toBe('Full review: 1 request checked. Nothing has changed.');

  });

});
