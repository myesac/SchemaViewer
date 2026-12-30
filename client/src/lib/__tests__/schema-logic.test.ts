// ----------------------------------------------------------------------------------
//  Name:    schema-logic.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests sample generation, draft migration, design edits, data validation,
//           schema inference and JSON diffing.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { validateAll } from '../validator';
import { buildTree, indexTree, nodeForPath, type Seg } from '../schema-model';
import { deleteNode, findRefs, renameKey } from '../schema-edits';
import { TEMPLATES } from '../templates';
import { generateSample } from '../sample';
import { migrate } from '../migrate';
import { inferSchema } from '../infer';
import { findSampleLists } from '../sample-lists';
import { diffJson } from '../json-diff';
import { DRAFTS } from '../drafts';

// ── Tests ──────────────────────────────────────────────────
describe.each(TEMPLATES.map((t) => [t.id, t] as const))('template %s', (_id, t) => {

  it.each(DRAFTS.map((d) => d.id))('generates a valid sample in %s', (d) => {

    const s = t.build(d);
    expect(validateAll(JSON.stringify(s), JSON.stringify(generateSample(s, s)), d).dataValid).toBe(true);

  });

  it.each(DRAFTS.map((d) => d.id))('survives a migration round trip from %s', (d) => {

    const s = t.build(d);
    const other = d === '2020-12' ? 'draft-07' : '2020-12';
    const back = migrate(migrate(s, d, other).schema, other, d).schema;
    expect(validateAll(JSON.stringify(back), JSON.stringify(generateSample(s, s)), d).dataValid).toBe(true);

  });

});

describe('design edits', () => {

  const start = () => {

    let text = JSON.stringify(TEMPLATES[2].build('2020-12'), null, 2);
    const value = () => JSON.parse(text);
    const node = (p: Seg[]) => nodeForPath(indexTree(buildTree(value(), '2020-12')), p)!;
    return { get text() {

      return text;

    }, set text(t) {

      text = t;

    }, value, node };

  };

  it('renaming a definition updates its $refs', () => {

    const d = start();
    d.text = (renameKey(d.text, d.value(), d.node(['$defs', 'address']), 'addr') as { text: string }).text;
    expect(findRefs(d.value()).every((r) => r.ref === '#/$defs/addr')).toBe(true);

  });

  it('renaming a property updates the $refs to it and inside it', () => {

    const value = { properties: { 'a/b': { properties: { c: { type: 'string' } } }, d: { $ref: '#/properties/a~1b' }, e: { $ref: '#/properties/a~1b/properties/c' }, f: { $ref: '#/properties/a~1bc' } } };
    const n = nodeForPath(indexTree(buildTree(value, '2020-12')), ['properties', 'a/b'])!;
    const next = JSON.parse((renameKey(JSON.stringify(value), value, n, 'z') as { text: string }).text);
    expect(findRefs(next).map((r) => r.ref)).toEqual(['#/properties/z', '#/properties/z/properties/c', '#/properties/a~1bc']);

  });

  it('deleting a property removes it from required', () => {

    const d = start();
    d.text = deleteNode(d.text, d.value(), d.node(['properties', 'billing'])).text;
    expect(d.value().required).not.toContain('billing');

  });

});

describe('validation', () => {

  it('reports each data error', () => {

    const r = validateAll('{"type":"object","properties":{"a":{"type":"string"}},"additionalProperties":false}', '{"a":1,"b":2}', '2020-12');
    expect(r.dataProblems).toHaveLength(2);

  });

  it('reuses the compiled schema for data edits without mixing up results', () => {

    const schema = '{"type":"object","properties":{"n":{"type":"integer"}}}';
    expect(validateAll(schema, '{"n":1}', '2020-12').dataValid).toBe(true);
    expect(validateAll(schema, '{"n":"x"}', '2020-12').dataProblems).toHaveLength(1);
    expect(validateAll(schema, '{"n":2}', '2020-12').dataProblems).toHaveLength(0);
    expect(validateAll(schema, '{"n":"x"}', 'draft-07').dataValid).toBe(false);
    expect(validateAll(schema.replace('integer', 'string'), '{"n":"x"}', '2020-12').dataValid).toBe(true);

  });

  it('recompiles when the external schemas change', () => {

    const schema = '{"$ref":"https://e.com/a"}';
    const a = { 'https://e.com/a': { status: 'ok' as const, schema: { type: 'string' } } };
    const b = { 'https://e.com/a': { status: 'ok' as const, schema: { type: 'number' } } };
    expect(validateAll(schema, '"x"', '2020-12', a).dataValid).toBe(true);
    expect(validateAll(schema, '"x"', '2020-12', b).dataValid).toBe(false);

  });

  it('says why an external schema cannot be used', () => {

    const twice = { $defs: { p: { $id: 'https://e.com/dup', type: 'string' }, q: { $id: 'https://e.com/dup', type: 'number' } } };
    const r = validateAll('{"$ref":"https://e.com/a"}', '1', '2020-12', { 'https://e.com/a': { status: 'ok', schema: twice, path: 'a.json' } });
    expect(r.schemaProblems[0]).toMatchObject({ path: '/$ref' });
    expect(r.schemaProblems[0].message).toContain('Cannot use the schema a.json');

  });

  it('accepts an external schema that another one already contains', () => {

    const inner = { $id: 'https://e.com/b', type: 'string' };
    const r = validateAll('{"$ref":"https://e.com/a"}', '1', '2020-12', {
      'https://e.com/a': { status: 'ok', schema: { $id: 'https://e.com/a', $ref: 'https://e.com/b', $defs: { b: inner } } },
      'https://e.com/b': { status: 'ok', schema: inner },
    });
    expect(r).toMatchObject({ schemaProblems: [], dataValid: false });

  });

  it('reports JSON syntax errors in the schema', () => {

    expect(validateAll('{"type": ', '', '2020-12').schemaUsable).toBe(false);

  });

});

describe('lists of samples', () => {

  const labels = (v: unknown) => findSampleLists(v).map((l) => [l.label, l.samples]);

  it('finds the top-level array and the arrays inside its items', () => {

    expect(labels([{ v: [1, 2] }, { v: [3] }, { v: [] }])).toEqual([
      ['Top-level array', [{ v: [1, 2] }, { v: [3] }, { v: [] }]],
      ['Inner array: each item › v', [1, 2, 3]],
    ]);
    expect(labels([[1], [2, 3]])[1]).toEqual(['Inner array: each item', [1, 2, 3]]);

  });

  it('finds arrays inside a top-level object, skipping empty ones', () => {

    expect(labels({ name: 'x', a: [1], none: [], data: { items: [2] } })).toEqual([['Inner array: a', [1]], ['Inner array: data › items', [2]]]);
    expect(labels('text')).toEqual([]);
    expect(labels({ a: { b: { c: { d: [1] } } } })).toEqual([['Inner array: a › b › c › d', [1]]]);

  });

});

describe('keyed lists of samples', () => {

  const airline = (n: number) => ({ prospect: true, risks: [n], ...(n % 2 ? { region: 'EU' } : {}) });
  const codes = Object.fromEntries(['AAL', 'AAR', 'ACA', 'AEE', 'ANA', 'ANZ'].map((c, i) => [c, airline(i)]));

  it('offers the entries of an object keyed by code, and combines the arrays inside them', () => {

    const lists = findSampleLists({ lastRun: 'x', airlines: codes });
    expect(lists.map((l) => [l.label, l.samples.length])).toEqual([['Each entry in: airlines', 6], ['Inner array: airlines › each entry › risks', 6]]);
    const s = inferSchema(lists[0].samples, '2020-12', { required: 'present', formats: true, closed: false, enums: false });
    expect(s).toMatchObject({ type: 'object', required: ['prospect', 'risks'] });

  });

  it('does not mistake an ordinary object for a list', () => {

    expect(findSampleLists({ home: { title: 'a', hero: 1 }, legal: { url: 'b', terms: 2 } })).toEqual([]);

  });

});

describe('inference and diff', () => {

  it('infers properties and formats', () => {

    const s = inferSchema([{ a: 'x@y.co' }], '2020-12', { required: 'present', formats: true, closed: false, enums: false }) as { properties: Record<string, { format?: string }> };
    expect(s.properties.a.format).toBe('email');

  });

  it.each([
    ['a date-time without a time zone', ['2024-05-01T12:30:00']],
    ['a date-time without seconds', ['2024-05-01T12:30Z']],
    ['a time without a time zone', ['12:30']],
    ['a date that does not exist', ['2024-13-45']],
    ['an IP address out of range', ['999.1.1.1']],
    ['an email with accents', ['jos\u00e9@example.com']],
    ['repeated values with nulls', ['a', 'a', 'b', 'b', null]],
    ['numbers with nulls', [1, 2.5, null]],
    ['mixed kinds', [1, 'a', { b: [1, 'x'] }, [null]]],
    ['real formats', ['2024-05-01T12:30:00Z', '2024-05-01 12:30:00+02:00']],
  ])('infers a schema that accepts its own samples: %s', (_name, samples) => {

    for (const enums of [true, false]) {

      const s = JSON.stringify(inferSchema(samples, '2020-12', { required: 'present', formats: true, closed: true, enums }));

      for (const sample of samples) {

        expect(validateAll(s, JSON.stringify(sample), '2020-12')).toMatchObject({ schemaProblems: [], dataValid: true });

      }

    }

  });

  it('infers from a long list quickly', () => {

    const start = performance.now();
    inferSchema([Array.from({ length: 100_000 }, (_, i) => i)], '2020-12', { required: 'present', formats: true, closed: false, enums: false });
    expect(performance.now() - start).toBeLessThan(2000);

  });

  it('lists changes between two documents', () => {

    expect(diffJson({ a: 1 }, { a: 2, b: 1 })).toHaveLength(2);

  });

});

describe('schemas of older drafts', () => {

  const problems = (uri: string) => validateAll(JSON.stringify({ $schema: uri, type: 'object' }), '', 'draft-07').schemaProblems;

  it.each(['draft-04', 'draft-06'])('warns that %s is checked as Draft-07', (d) => {

    const [p, ...rest] = problems(`http://json-schema.org/${d}/schema#`);
    expect(p).toMatchObject({ severity: 'warning', path: '/$schema' });
    expect(p.message).toContain(d);
    expect(rest).toEqual([]);

  });

  it('says nothing about a supported draft', () => {

    expect(problems('http://json-schema.org/draft-07/schema#')).toEqual([]);

  });

});

describe('sample of an anchor reference', () => {

  it('follows $anchor', () => {

    const s = { type: 'object', properties: { a: { $ref: '#code' } }, $defs: { x: { $anchor: 'code', const: 'AAL' } } };
    expect(generateSample(s, s)).toEqual({ a: 'AAL' });

  });

});

describe('names used as keys', () => {

  const samples = ['ACA', 'AHY', 'ALK', 'AMX'].map((x) => ({ Definitions: { [`${x}-Main`]: { id: x, version: '1.0' } } }));
  const o = { required: 'present', formats: true, closed: false, enums: false } as const;

  it('get one schema that fits any name', () => {

    const s = inferSchema(samples, '2020-12', { ...o, names: true });
    expect(s).toMatchObject({ properties: { Definitions: { additionalProperties: { required: ['id', 'version'] } } } });
    const valid = (v: unknown) => validateAll(JSON.stringify(s), JSON.stringify(v), '2020-12').dataValid;
    expect(samples.every(valid)).toBe(true);
    expect([valid({ Definitions: { 'BAW-Main': { id: 'BAW', version: '2' } } }), valid({ Definitions: { 'BAW-Main': {} } })]).toEqual([true, false]);

  });

  it('can have properties beside them', () => {

    const s = inferSchema(samples.map((x, i) => (i ? x.Definitions : { ...x.Definitions, tails: ['N1'] })), '2020-12', { ...o, names: true });
    expect(s).toMatchObject({ properties: { tails: { type: 'array' } }, additionalProperties: { type: 'object' } });

  });

  it('leaves ordinary optional properties alone', () => {

    const people = [{ name: 'a', home: { city: 'x' } }, { name: 'b', work: { city: 'y' } }, { name: 'c' }];
    expect(inferSchema(people, '2020-12', { ...o, names: true })).toEqual(inferSchema(people, '2020-12', o));

  });

});
