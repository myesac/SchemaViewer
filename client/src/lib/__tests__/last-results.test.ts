// ----------------------------------------------------------------------------------
//  Name:    last-results.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests what has changed since the last check of several files.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { checkDataFiles } from '../check-files';
import { changesSince, withResults, type ErrorRow } from '../last-results';

// ── Fixtures ───────────────────────────────────────────────
const row = (entry: string, place = 'region'): ErrorRow => [entry, place, 'Missing'];
const all = () => true;
const names = (rows: { file?: string; entry: string }[]) => rows.map((r) => `${r.file} ${r.entry}`);

// ── Tests ──────────────────────────────────────────────────
describe('changesSince', () => {

  const last = withResults(null, { 'a.json': [row('AAL'), row('BAW')], 'b.json': [row('AAL')] }, 'schema', 1000, all);

  it('keeps the same entry in different files apart', () => {

    const s = changesSince(last, { 'a.json': [row('BAW'), row('KLM')], 'b.json': [row('AAL')], 'new.json': [row('X')] }, 'schema')!;
    expect(s).toMatchObject({ from: 1000, together: true, files: 2, without: ['new.json'], schemaChanged: false });
    expect([names(s.parts.fresh), names(s.parts.same), names(s.parts.fixed)]).toEqual([['a.json KLM'], ['a.json BAW', 'b.json AAL'], ['a.json AAL']]);

  });

  it('compares only the files that were checked both times', () => {

    expect(changesSince(last, { 'b.json': [] }, 'schema')!.parts).toMatchObject({ fixed: [{ file: 'b.json' }], fresh: [], same: [] });
    expect(changesSince(last, { 'c.json': [] }, 'schema')).toBeNull();
    expect(changesSince(null, { 'a.json': [] }, 'schema')).toBeNull();

  });

  it('keeps the earlier results of other files, and sees another schema', () => {

    const next = withResults(last, { 'b.json': [] }, 'schemb', 2000, (p) => p !== 'gone.json');
    expect(changesSince(next, { 'a.json': [row('AAL')], 'b.json': [] }, 'schemb')).toMatchObject({ from: 1000, together: false, files: 2, schemaChanged: true });
    expect(withResults(last, {}, 'schema', 2000, (p) => p === 'a.json').files).not.toHaveProperty('b.json');

  });

  it('keeps no values from the data, and nothing of a file that cannot be read', async () => {

    const { errors, exported } = await checkDataFiles({ schema: { text: '{"properties":{"seats":{"type":"integer"}}}', draft: '2020-12' }, files: [{ path: 'a.json', text: '{"seats":"SECRET"}' }, { path: 'b.json', text: '{"seats"' }, { path: 'c.json', text: '' }] });
    expect(JSON.stringify(exported)).toContain('SECRET');
    expect(errors).toEqual({ 'a.json': [['', 'seats', 'Expected integer, but got string']] });

  });

});
