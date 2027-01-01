// ----------------------------------------------------------------------------------
//  Name:    impact-compare.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests reading a saved impact report, and what the comparison of two of them says.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { printOf } from '../fingerprint';
import type { Checked, Impact, ImpactCause } from '../impact';
import { readReport, reportNames, withChanges } from '../impact-compare';
import { impactReport } from '../impact-report';

// ── Fixtures ───────────────────────────────────────────────
const def = (name: string, before: number, after: number, fresh = after): Checked => ({ name, airline: name.slice(0, 3), file: 'x.json', says: '2.0.0', with: '2.0.0', before, after, fresh });
const cause = (name: string, errors: number): ImpactCause => ({ message: `Missing required property "${name}"`, where: `sections.${name}`, names: ['ACA-Main'], errors });

const report = (checked: Checked[], causes: ImpactCause[], day = 1, print = 'aa') => {

  const impact: Impact = { checked, causes, releases: 0, skipped: 0, unread: [] };
  return impactReport({ impact, title: 'Venue', version: '3.0.0', draft: true, at: new Date(2027, 0, day, 12).getTime(), print, data: 'Commair', skip: '', folder: 'cc/3.0.0', requests: 'cc', items: [] });

};

const then = report([def('ACA-Main', 0, 3), def('FBU-Main', 1, 1200), def('FWI-Main', 2, 2, 0)], [cause('a_b', 1200), cause('c_d', 3), cause('e_f', 1)]);
const now = report([def('ACA-Main', 0, 0), def('FBU-Main', 1, 900), def('FWI-Main', 2, 2, 0)], [cause('a_b', 900), cause('e_f', 1), cause('g_h', 2)], 5, 'bb');

// ── Tests ──────────────────────────────────────────────────
describe('saved impact reports', () => {

  it('are listed with the newest first', () => {

    expect(reportNames(['SCR-001-a.md', 'impact-report.md', 'impact-report-2026-12-31.md', 'impact-report-2027-01-01.md', 'impact-report-2027-01-01-10.md', 'impact-report-2027-01-01-2.md', 'impact-report.json']))
      .toEqual(['impact-report-2027-01-01-10.md', 'impact-report-2027-01-01-2.md', 'impact-report-2027-01-01.md', 'impact-report-2026-12-31.md', 'impact-report.md']);

  });

  it('are read back as they were made, also with Windows line endings', () => {

    const r = readReport(then.replace(/\n/g, '\r\n'))!;
    expect(r).toMatchObject({ date: '2027-01-01', print: 'aa', cut: false });
    expect(r.causes).toEqual([{ message: 'Missing required property `a_b`', where: '`sections.a_b`', errors: 1200 }, expect.anything(), expect.anything()]);
    expect(r.each.map((d) => [d.name, d.after, d.result])).toEqual([['ACA-Main', 3, 'Stops being valid'], ['FBU-Main', 1200, 'Gets new errors'], ['FWI-Main', 2, 'No new errors']]);
    expect(readReport(report([def('ACA-Main', 0, 0)], []))).toMatchObject({ causes: [] });

  });

  it('are not recognised when a person wrote them', () => {

    expect(readReport('# ADF schema 3.0.0 — impact on consumers\n\n| SCR | 2.1.0 | 3.0.0 |\n|---|---|---|\n| 001 | a | b |\n')).toBeNull();
    expect(() => withChanges(now, '# By hand', 'impact-report.md')).toThrow('impact-report.md was not made by the app');
    expect(() => withChanges('# By hand', then, 'x.md')).toThrow('This report was not made by the app');

  });

});

describe('comparing two reports', () => {

  const changed = withChanges(now, then, 'impact-report.md');

  it('says what is solved and what is new, above the report itself', () => {

    expect(changed).toContain('## What changed since impact-report.md\n\n1,205 errors on 2027-01-01, and 902 now. Of the causes of new errors, 1 is solved, 1 is new, 1 has fewer errors and 0 have more.\n');
    expect(changed).toContain(['| What is wrong | Where | Errors then | Errors now | Change |', '| --- | --- | --- | --- | --- |', '| Missing required property `g_h` | `sections.g_h` | 0 | 2 | New |',
      '| Missing required property `a_b` | `sections.a_b` | 1,200 | 900 | Fewer |', '| Missing required property `c_d` | `sections.c_d` | 3 | 0 | Solved |', ''].join('\n'));
    expect(changed).toContain('| ACA-Main | 3 | 0 | Stops being valid | Stays valid |\n| FBU-Main | 1,200 | 900 | Gets new errors | Gets new errors |\n\n## What causes the new errors');
    expect(changed.indexOf('## What changed')).toBeGreaterThan(changed.indexOf('**In short:**'));

  });

  it('can be read and compared again, and then has one comparison', () => {

    expect(readReport(changed)).toEqual(readReport(now));
    expect(withChanges(changed, then, 'impact-report.md')).toBe(changed);
    expect(withChanges(changed, then, 'other.md').match(/## What changed since .*/g)).toEqual(['## What changed since other.md']);

  });

  it('says when the data changed, and not only the schema', () => {

    const text = withChanges(report([def('ACA-Main', 4, 3), def('NEW|x', 0, 1)], [cause('c_d', 4)]), then, 'a.md');
    expect(text).toContain('The schema is the same in both, so the difference comes from the data.');
    expect(text).toContain('Only in the earlier report: FBU-Main, FWI-Main. Only in this one: NEW\\|x. The data of 1 definition changed as well: ACA-Main.');

  });

  it('says so when nothing changed', () => {

    expect(withChanges(then, then, 'a.md')).toContain('## What changed since a.md\n\n1,205 errors on 2027-01-01, and 1,205 now. The causes of new errors are the same. The schema is the same in both.\n\n## What causes');

  });

  it('warns when a report does not list every cause', () => {

    const many = report([def('ACA-Main', 0, 90)], Array.from({ length: 70 }, (_, i) => cause(`p_${i}`, 1)));
    expect(readReport(many)?.cut).toBe(true);
    expect(withChanges(many, then, 'a.md')).toContain('A report does not list every cause, so some can be missing here.');
    expect(withChanges(many, then, 'a.md')).toContain('And 3 more causes.');

  });

});

describe('the print of a schema', () => {

  it('is the same however the JSON is laid out', async () => {

    expect(await printOf('{"a": 1}')).toBe(await printOf('{\r\n  "a": 1\r\n}\r\n'));
    expect(await printOf('{"a": 1}')).not.toBe(await printOf('{"a": 2}'));
    expect(await printOf('{"a": 1}')).toMatch(/^[0-9a-f]{16}$/);

  });

});
