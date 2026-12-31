// ----------------------------------------------------------------------------------
//  Name:    optimiser.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the Schema Optimiser: its changes, its findings, and the test that both
//           versions of a schema give the same results.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import type { Draft } from '../drafts';
import { reviewSchema } from '../optimiser';
import { compareSchemas, makeCases } from '../optimiser-check';
import { DEFAULT_STEPS, optimise, runStep, sameWhenExpanded } from '../optimiser-steps';
import { TEMPLATES } from '../templates';
import { eachSchema } from '../schema-walk';

// ── Helpers ────────────────────────────────────────────────
const D: Draft = '2020-12';
const text = () => ({ type: 'object', properties: { values: { type: 'object', properties: { 'en-US': { type: 'string', minLength: 1 } }, required: ['en-US'] } }, required: ['values'] });
const compare = (a: unknown, b: unknown, draft: Draft = D, dataText = '') => compareSchemas(JSON.stringify(a), JSON.stringify(b), { draft, dataText, listId: '', externals: {} });
const findings = (schema: unknown, draft = D) => reviewSchema(schema, draft).findings.map((f) => f.id);

// ── Tests ──────────────────────────────────────────────────
describe('walking a schema', () => {

  it('visits schemas only, not names or values that look like them', () => {

    const seen: string[] = [];
    eachSchema({ properties: { items: { type: 'string' }, a: { items: { type: 'number' } } }, enum: [{ properties: { x: {} } }], 'x-note': { items: {} } }, D, (_, at) => seen.push(at.path.join('/')));
    expect(seen).toEqual(['', 'properties/items', 'properties/a', 'properties/a/items']);

  });

});

describe('sharing repeated parts', () => {

  it('makes one definition, named after what the uses have in common', () => {

    const r = runStep('share', { type: 'object', properties: { cna_title: text(), home_title: text(), other: { type: 'string' } } }, D);
    expect(r.made).toEqual(['title']);
    expect(r.value).toEqual({ type: 'object', properties: { cna_title: { $ref: '#/$defs/title' }, home_title: { $ref: '#/$defs/title' }, other: { type: 'string' } }, $defs: { title: text() } });

  });

  it('sees through the order of properties', () => {

    const { type, properties, required } = text();
    expect(runStep('share', { properties: { a: text(), b: { required, properties, type } } }, D).paths).toHaveLength(2);

  });

  it('uses a definition that is already there', () => {

    const r = runStep('share', { properties: { a: text() }, definitions: { label: text() } }, 'draft-07');
    expect(r.value).toEqual({ properties: { a: { $ref: '#/definitions/label' } }, definitions: { label: text() } });
    expect(r.made).toEqual([]);

  });

  it('does not share what is only repeated inside something shared', () => {

    const big = () => ({ type: 'object', properties: { inner: text(), n: { type: 'number' } } });
    expect(runStep('share', { properties: { a: big(), b: big() } }, D).made).toHaveLength(1);

  });

  it('leaves parts that a $ref points into, that have an id, or that are data', { timeout: 60_000 }, () => {

    const into = { properties: { a: text(), b: text(), c: { $ref: '#/properties/a/properties/values' } } };
    expect(runStep('share', into, D).value).toMatchObject({ properties: { a: { type: 'object' }, c: into.properties.c } });
    expect(compare(into, optimise(into, D, DEFAULT_STEPS))).toMatchObject({ status: 'done', same: true });
    const twins = { properties: { a: { $ref: '#/$defs/two/properties/values' } }, $defs: { one: text(), two: text() } };
    expect(compare(twins, optimise(twins, D, DEFAULT_STEPS))).toMatchObject({ status: 'done', same: true });
    const ids = { properties: { a: { ...text(), $anchor: 'x' }, b: { $id: 'https://example.com/b', properties: { c: text(), d: text() } } } };
    expect(runStep('share', ids, D).value).toEqual(ids);
    const data = { enum: [text(), { a: text() }], default: text() };
    expect(runStep('share', data, D).value).toEqual(data);

  });

  it('does not reuse the name of another definition', () => {

    const r = runStep('share', { properties: { a: { properties: { title: text() }, minProperties: 1 }, b: { properties: { title: text() } } }, $defs: { title: { type: 'string' } } }, D);
    expect(r.made).toEqual(['title_2']);

  });

});

describe('proving that nothing changed', () => {

  it('follows the new definitions, and sees a difference inside them', () => {

    const s = { properties: { a: text(), b: text() }, $defs: { tree: { items: { $ref: '#/$defs/tree' } } } };
    const shared = optimise(s, D, ['share']);
    expect(sameWhenExpanded(s, shared)).toBe(true);
    expect(sameWhenExpanded(s, JSON.parse(JSON.stringify(shared).replace('"minLength":1', '"minLength":2')))).toBe(false);
    expect(sameWhenExpanded(s, { ...shared as object, required: ['a'] })).toBe(false);

  });

});

describe('the other changes', () => {

  it('removes rules that do nothing, and no others', () => {

    const s = { properties: { a: { type: 'string', minLength: 0 }, b: { enum: ['x', 'y', 'x'] }, minLength: { type: 'array', uniqueItems: false, minItems: 1 } }, required: [] };
    expect(runStep('no-effect', s, D).value).toEqual({ properties: { a: { type: 'string' }, b: { enum: ['x', 'y'] }, minLength: { type: 'array', minItems: 1 } } });

  });

  it('unwraps a single choice only when nothing is beside it', () => {

    const s = { properties: { a: { allOf: [{ type: 'string' }] }, b: { anyOf: [{ type: 'string' }], title: 'B' }, c: { oneOf: [{}, {}] } } };
    expect(runStep('unwrap', s, D).value).toEqual({ properties: { ...s.properties, a: { type: 'string' } } });

  });

  it('finds unused definitions, also when they only use each other', () => {

    const s = { $ref: '#/$defs/a', $defs: { a: { items: { $ref: '#/$defs/b' } }, b: {}, c: { $ref: '#/$defs/d' }, d: { $ref: '#/$defs/c' }, e: { $anchor: 'e' } } };
    expect(runStep('unused', s, D).paths).toEqual([['$defs', 'c'], ['$defs', 'd']]);

  });

  it('corrects an unknown $schema only when asked', () => {

    const s = { $schema: 'https://json-schema.org/draft/2020-17/schema', type: 'object' };
    expect(optimise(s, D, DEFAULT_STEPS)).toEqual(s);
    expect(optimise(s, D, ['schema-uri'])).toEqual({ $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object' });
    expect(findings(s)).toContain('unknown-draft');
    expect(findings({ $schema: 'http://json-schema.org/draft-07/schema' })).not.toContain('unknown-draft');

  });

  it('does not change the schema it is given', () => {

    const s = { properties: { a: text(), b: text(), c: { allOf: [{ minLength: 0 }] } } }, before = JSON.stringify(s);
    optimise(s, D, DEFAULT_STEPS);
    expect(JSON.stringify(s)).toBe(before);

  });

});

describe('findings', () => {

  it.each([
    ['broken-ref', { $ref: '#/$defs/none' }],
    ['impossible-limits', { minLength: 5, maxLength: 2 }],
    ['misspelt', { type: 'array', min_items: 1 }],
    ['wrong-values', { type: 'string', enum: ['a', 1] }],
    ['wrong-type-rule', { type: 'integer', minLength: 1 }],
    ['no-if', { then: { required: ['a'] } }],
    ['loose-if', { if: { properties: { a: { const: 1 } } }, then: { required: ['b'] } }],
    ['undeclared-required', { properties: { name: {} }, required: ['nmae'] }],
    ['open-object', { properties: { a: {} } }],
    ['any-value', { properties: { a: { description: 'Anything' } } }],
    ['slow-pattern', { pattern: '^(a+)+$' }],
    ['no-id', {}],
  ])('reports %s', (id, schema) => expect(findings(schema)).toContain(id));

  it('does not report what is fine', () => {

    const s = { $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'https://example.com/a', type: 'object', additionalProperties: false, required: ['kind'],
      properties: { kind: { enum: ['a', 'b'] }, min_items: { type: 'integer', minimum: 0 } }, allOf: [{ if: { properties: { kind: { const: 'a' } } }, then: { required: ['min_items'] } }] };
    const r = reviewSchema(s, D);
    expect(r.findings).toEqual([]);
    expect(r).toMatchObject({ score: 10, changed: false });

  });

});

describe('testing the optimised schema', () => {

  // Many schemas are prepared here: more time than usual, so a busy computer does not fail it.
  it('gives the same results for every template and draft', { timeout: 60_000 }, () => {

    for (const draft of ['draft-07', '2019-09', '2020-12'] as const) {

      for (const t of TEMPLATES) {

        const s = t.build(draft);
        expect(compare(s, optimise(s, draft, DEFAULT_STEPS), draft), `${t.id} ${draft}`).toMatchObject({ status: 'done', same: true });

      }

    }

  });

  it('notices a schema that is stricter or looser', () => {

    const s = { type: 'object', properties: { a: { type: 'string', minLength: 1 } }, required: ['a'] };
    expect(compare(s, { ...s, additionalProperties: false })).toMatchObject({ status: 'done', same: false });
    expect(compare(s, { ...s, properties: { a: { type: 'string' } } })).toMatchObject({ status: 'done', same: false });

  });

  it('says why it cannot test a schema with errors', () => {

    expect(compare({ $ref: '#/none' }, {})).toMatchObject({ status: 'failed' });

  });

  it('tests what is inside maps, and puts mistakes into accepted data', () => {

    const s = { type: 'object', properties: { m: { type: 'object', additionalProperties: { type: 'object', properties: { a: { type: 'string', minLength: 2 } }, required: ['a'] } } }, required: ['m'] };
    const looser = JSON.parse(JSON.stringify(s).replace('"minLength":2', '"minLength":1'));
    expect(makeCases(s, undefined, '').some((c) => c.what === '/m/example/a is missing')).toBe(true);
    expect(makeCases(s, { wrong: 1 }, '', (v) => 'm' in (v as object)).some((c) => c.what.startsWith('/wrong'))).toBe(false);
    expect(compare(s, { ...looser, required: [] })).toMatchObject({ same: false });
    const tree = { type: 'object', additionalProperties: { $ref: '#' } };
    expect(compare(tree, tree)).toMatchObject({ status: 'done', same: true });

  });

  it('uses the open data, entry by entry, and does not change it', () => {

    const data = [{ a: 1 }, { a: 2 }], before = JSON.stringify(data);
    const cases = makeCases({ type: 'object', properties: { a: { type: 'integer' } } }, data, '[0]');
    expect(cases.filter((c) => c.kind === 'Your data')).toHaveLength(2);
    expect(JSON.stringify(data)).toBe(before);

  });

});
