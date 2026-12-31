// ----------------------------------------------------------------------------------
//  Name:    candidates.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests reading change requests, finding them in a schema, and remembering the ticks.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkCandidate, mentionsIn, namesIn, readSchemaSet, type CheckWith, type Finding } from '../candidate-check';
import { byHand, checked, loadMarks, reviewText, saveMarks, toCheck } from '../candidate-marks';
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
    }).root);
    const set = await readSchemaSet(ws, 'rel', '3.0.0');
    expect(set).toMatchObject({ file: 'rel/3.0.0/v-schema.json', with: { notes: 'SCR-002' } });
    expect('with' in set && [[...set.with.mentions.keys()], [...set.with.before!]]).toEqual([['SCR-001'], ['mid_name']]);
    expect(await readSchemaSet(ws, 'rel', '3.1.0')).toEqual({ problem: 'There is no schema 3.1.0 in “rel” yet, so these cannot be checked.' });
    expect(await readSchemaSet(ws, 'rel', '4.0.0')).toMatchObject({ problem: expect.stringContaining('rel/4.0.0/v-schema.json cannot be read') });

  });

});

describe('the ticks', () => {

  const found = (verdict: Finding['verdict']): Finding => ({ verdict, why: ['Because.'], places: [] });

  it('leaves completed requests alone until a full review', () => {

    const done = checked(undefined, found('applied'), 1), not = checked(undefined, found('unsure'), 1), hand = byHand(not, false, 2);
    expect([undefined, done, not, hand].map((m) => toCheck(m, false))).toEqual([true, false, true, false]);
    expect([undefined, done, not, hand].map((m) => toCheck(m, true))).toEqual([true, true, true, true]);

  });

  it('keeps what the user decided, with what was found beside it', () => {

    const mark = checked(byHand(undefined, true, 5), found('missing'), 9);
    expect(mark).toEqual({ done: true, by: 'hand', at: 5, verdict: 'missing', why: ['Because.'], places: [] });

  });

  it('are remembered for each folder, without those that have to be checked again', () => {

    saveMarks('repo', { a: checked(undefined, found('applied'), 1), b: checked(undefined, found('missing'), 1), c: byHand(undefined, false, 1) });
    saveMarks('other', {});
    expect([Object.keys(loadMarks('repo')), loadMarks('other'), loadMarks('constructor')]).toEqual([['a', 'c'], {}, {}]);

    for (const bad of ['{', '[1]', '{"repo":3}', '{"repo":{"a":{"done":"yes"}}}']) {

      store.set('schema-explorer.candidates.v1', bad);
      expect(loadMarks('repo')).toEqual({});

    }

  });

  it('says what a full review changed', () => {

    const done = checked(undefined, found('applied'), 1), not = checked(undefined, found('missing'), 1), hand = checked(byHand(undefined, true, 1), found('missing'), 1);
    const ids = new Map([['a', 'SCR-001'], ['b', 'SCR-002'], ['c', 'SCR-003'], ['d', 'SCR-004']]);
    expect(reviewText(ids, { a: not, b: done, c: hand, d: done }, { a: done, b: not, c: hand, d: done })).toBe('Full review: 4 requests checked. Now applied: SCR-001. No longer named in the schema: SCR-002. Your own tick differs from what was found: SCR-003.');
    expect(reviewText(new Map([['a', 'SCR-001']]), { a: done }, { a: done })).toBe('Full review: 1 request checked. Nothing has changed.');

  });

});
