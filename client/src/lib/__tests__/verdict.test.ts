// ----------------------------------------------------------------------------------
//  Name:    verdict.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the one-sentence result of checking the data.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { validateAll } from '../validator';
import { verdictOf } from '../verdict';

const schema = JSON.stringify({ type: 'object', required: ['region'] });
const check = (data: string, list?: string, s = schema) => verdictOf(validateAll(s, data, '2020-12', undefined, undefined, list), list && 'airlines');

describe('verdictOf', () => {

  it('counts the entries that match', () => {

    expect(check('[{"region":"x"},{},{},{}]', '[0]')).toEqual({ kind: 'bad', share: 0.25, text: '1 of 4 entries in “airlines” match the schema' });
    expect(check('[{"region":"x"}]', '[0]')).toMatchObject({ kind: 'ok', share: 1 });

  });

  it('speaks of the whole file when there are no entries', () => {

    expect(check('{"region":"x"}')).toEqual({ kind: 'ok', text: 'The data matches the schema' });
    expect(check('{}')).toEqual({ kind: 'bad', text: 'The data does not match the schema: 1 error' });

  });

  it('does not call broken JSON or an unusable schema a mismatch', () => {

    expect(check('{"region":')).toEqual({ kind: 'bad', text: 'The data is not valid JSON' });
    expect(check('{}', undefined, '{"type":')).toMatchObject({ kind: 'none' });

  });

  it('gives no answer from an earlier check', () => {

    expect(verdictOf(validateAll(schema, '{"region":"x"}', '2020-12'), undefined, true)).toEqual({ kind: 'none', text: 'Checking the data…' });

  });

  it('finds a mismatch with a schema that allows nothing', () => {

    expect(check('{}', undefined, 'false')).toMatchObject({ kind: 'bad', text: 'The data does not match the schema: 1 error' });

  });

});
