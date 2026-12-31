// ----------------------------------------------------------------------------------
//  Name:    fix-all.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests correcting one cause of errors everywhere.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { applyFixes, fixFor, readInput } from '../fix-all';
import { groupProblems } from '../problem-groups';
import { findSampleLists } from '../sample-lists';
import { validateAll } from '../validator';

// ── Fixtures ───────────────────────────────────────────────
const schema = {
  type: 'object', required: ['region', 'home', 'live'], additionalProperties: false,
  properties: {
    region: { enum: ['EU', 'US'] }, live: { type: 'boolean' }, home: { $ref: '#/$defs/home' }, name: { type: 'string', minLength: 3 }, seats: { type: 'integer' }, gone: { type: 'null' },
    log: { type: 'array', items: { type: 'object', required: ['by'], properties: { by: { type: 'string' } } } },
  },
  $defs: { home: { type: 'object', required: ['icao'], properties: { icao: { type: 'string' } } } },
};
const data = { airlines: {
  AAL: { home: {}, live: true, name: 'A', old: 1, seats: 1.5, gone: {}, log: [{ x: 1 }, {}] },
  'A/C': { region: 'EU', home: { icao: 'CYUL' }, live: false, name: 'B', old: { a: 1 }, seats: 'x', gone: 5 },
  BAW: { old: 2 },
} };
const text = JSON.stringify(data, null, 2);
const list = findSampleLists(data).find((l) => l.label.endsWith('airlines'))!.id;
const check = (t: string) => validateAll(JSON.stringify(schema), t, '2020-12', undefined, undefined, list);
const groups = groupProblems(check(text).dataProblems);
const fix = (part: string, where = '') => fixFor(groups.find((g) => g.message.includes(part) && g.where === where)!, schema, data);

// ── Tests ──────────────────────────────────────────────────
describe('fixFor', () => {

  it('knows what can be entered from the schema', () => {

    expect(fix('"region"')).toMatchObject({ remove: false, what: 'region', input: { kind: 'choice', options: ['EU', 'US'] }, suggest: '', rows: [{ name: 'AAL', place: '/airlines/AAL/region' }, { name: 'BAW' }] });
    expect(fix('"live"')).toMatchObject({ input: { kind: 'choice', options: [true, false] } });
    expect(fix('"home"')).toMatchObject({ input: { kind: 'json' } });
    expect(JSON.parse(fix('"home"')!.suggest)).toHaveProperty('icao');
    expect(fix('Too short', 'name')).toMatchObject({ what: 'name', input: { kind: 'text' }, rows: [{ now: 'A' }, { name: 'A/C', now: 'B' }] });
    expect(fix('Expected null, but got object', 'gone')).toMatchObject({ suggest: 'null' });

  });

  it('names each place when an entry has several', () => {

    expect(fix('"by"', 'log[]')!.rows.map((r) => r.name)).toEqual(['AAL › log[0]', 'AAL › log[1]']);

  });

  it('removes what is not allowed, and leaves other causes alone', () => {

    expect(fix('"old"')).toMatchObject({ remove: true, rows: [{ now: 1 }, { now: { a: 1 } }, { now: 2 }] });
    const [g] = groupProblems(validateAll('{"minItems":2}', '[1]', '2020-12').dataProblems);
    expect(fixFor(g, { minItems: 2 }, [1])).toBeNull();
    const [root] = groupProblems(validateAll('{"type":"object"}', '[1]', '2020-12').dataProblems);
    expect(fixFor(root, { type: 'object' }, [1])).toBeNull();

  });

});

describe('readInput', () => {

  it('reads numbers, text and JSON, and says what is wrong', () => {

    expect(readInput(' ', { kind: 'text' })).toBeNull();
    expect(readInput('12', { kind: 'text' })).toEqual({ value: '12' });
    expect(readInput('12', { kind: 'number', integer: true })).toEqual({ value: 12 });
    expect(readInput('1.5', { kind: 'number', integer: true })).toHaveProperty('error');
    expect(readInput('{"a":', { kind: 'json' })).toHaveProperty('error');
    expect([readInput('plain', { kind: 'json' }), readInput('null', { kind: 'json' })]).toEqual([{ value: 'plain' }, { value: null }]);

  });

});

describe('applyFixes', () => {

  const change = (t: string, part: string, where: string, value?: unknown) => {

    const g = groupProblems(check(t).dataProblems).find((x) => x.message.includes(part) && x.where === where)!;
    return applyFixes(t, fixFor(g, schema, JSON.parse(t))!.rows.map(({ place }) => (value === undefined ? { place } : { place, value })));

  };

  it('makes every entry valid, and changes nothing else', () => {

    let t = text;
    t = change(t, '"region"', '', 'US');
    t = change(t, '"live"', '', true);
    t = change(t, '"home"', '', { icao: 'EGLL' });
    t = change(t, '"icao"', 'home', 'KDFW');
    t = change(t, 'Too short', 'name', 'Name');
    t = change(t, '"old"', '');
    t = change(t, 'got number', 'seats', 5);
    t = change(t, 'got string', 'seats', 6);
    t = change(t, 'got object', 'gone', null);
    t = change(t, 'got integer', 'gone', null);
    t = change(t, '"by"', 'log[]', 'me');
    expect(check(t).dataProblems).toEqual([]);
    expect(JSON.parse(t).airlines).toEqual({
      AAL: { home: { icao: 'KDFW' }, live: true, name: 'Name', seats: 5, gone: null, log: [{ x: 1, by: 'me' }, { by: 'me' }], region: 'US' },
      'A/C': { region: 'EU', home: { icao: 'CYUL' }, live: false, name: 'Name', seats: 6, gone: null },
      BAW: { region: 'US', live: true, home: { icao: 'EGLL' } },
    });

  });

  it('keeps the layout, on one line or many', () => {

    expect(applyFixes('{\n  "a": {\n    "b": 1\n  },\n  "c": { "b": 1 }\n}', [{ place: '/a/n', value: { x: 1 } }, { place: '/c/n', value: { x: 1 } }]))
      .toBe('{\n  "a": {\n    "b": 1,\n    "n": {\n      "x": 1\n    }\n  },\n  "c": { "b": 1, "n": {"x":1} }\n}');
    expect(applyFixes('{"a":{"x":1,"y":2,"z":3},"b":{"x":1,"y":2},"c":{"y":2}}', ['a', 'b', 'c'].map((k) => ({ place: `/${k}/y` })))).toBe('{"a":{"x":1,"z":3},"b":{"x":1},"c":{}}');
    expect(applyFixes('{"a":1}', [{ place: '/no/where', value: 1 }])).toBe('{"a":1}');

  });

});
