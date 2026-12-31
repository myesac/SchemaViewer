// ----------------------------------------------------------------------------------
//  Name:    problem-groups.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests grouping data errors by cause.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { groupProblems } from '../problem-groups';
import { validateAll } from '../validator';

const schema = JSON.stringify({
  type: 'object', required: ['region'],
  properties: { region: { type: 'string' }, risks: { type: 'array', items: { type: 'object', properties: { level: { type: 'string' } } } } },
});
const groups = (data: unknown, list?: string) => groupProblems(validateAll(schema, JSON.stringify(data), '2020-12', undefined, undefined, list).dataProblems);

describe('groupProblems', () => {

  it('lists the same mistake in many entries once, most common first', () => {

    const g = groups([{ id: 'A', region: 'x', risks: [{ level: 1 }, { level: 2 }] }, { id: 'B' }, { id: 'C' }, { id: 'D' }], '[0]');
    expect(g.map((x) => [x.message, x.where, x.names, x.problems.length])).toEqual([
      ['Missing required property "region"', '', ['B', 'C', 'D'], 3],
      ['Expected string, but got integer', 'risks[].level', ['A'], 2],
    ]);

  });

  it('puts a cause in many entries before one that repeats in a single entry', () => {

    const g = groups([{ id: 'A', region: 'x', risks: [{ level: 1 }, { level: 2 }, { level: 3 }] }, { id: 'B' }, { id: 'C' }], '[0]');
    expect(g.map((x) => [x.names.length, x.problems.length])).toEqual([[2, 2], [1, 3]]);

  });

  it('groups array items when the whole document is checked', () => {

    const g = groups({ region: 'x', risks: [{ level: 1 }, { level: 'ok' }, { level: 2 }] });
    expect(g.map((x) => [x.where, x.problems.length, x.names])).toEqual([['risks[].level', 2, []]]);

  });

});
