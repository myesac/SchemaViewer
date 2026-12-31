// ----------------------------------------------------------------------------------
//  Name:    summary-page.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the summary of a check.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { checkDataFiles } from '../check-files';
import { changesSince, withResults } from '../last-results';
import { summaryHtml, summaryName } from '../summary-page';

// ── Fixtures ───────────────────────────────────────────────
const text = JSON.stringify({ required: ['region'], properties: { region: { type: 'string' }, seats: { type: 'integer' } } });
const at = new Date(2026, 11, 31, 9, 5).getTime();

const page = async (files: Record<string, string>, earlier = false) => {

  const { errors, ...r } = await checkDataFiles({ files: Object.entries(files).map(([path, t]) => ({ path, text: t })), schema: { text, draft: '2020-12' } });
  const since = earlier ? changesSince(withResults(null, { 'a.json': [['', 'gone', 'x']] }, text, at, () => true), errors, text) : null;
  return summaryHtml({ folder: 'main', schema: 's.json', at, files: r.files, causes: r.causes, since });

};

// ── Tests ──────────────────────────────────────────────────
describe('summaryHtml', () => {

  it('gives the numbers, the causes and the files, without values', async () => {

    const html = await page({ 'a.json': '{"region":7654321}', 'x/b.json': '{"airlines":{"AAL":{"region":"EU","seats":1},"BAW":{"seats":2},"KLM":{"seats":3}}}', 'ok.json': '{"region":"EU"}', 'y/b.json': '' }, true);
    expect(html).toContain('3 of 4 files need correcting');
    expect(html).toContain('<strong>1 of 3</strong>entries are correct');
    expect(html).toContain('1 fixed, 1 new and 0 still there, in the 1 file checked both times.');
    expect(html).toContain('Expected string, but got integer <span class="place">in region</span>');
    expect(html).toContain('“region” is missing');
    expect(html).toContain('x/b.json');
    expect(html).toContain('y/b.json <span class="place">The file is empty</span>');
    expect(html).not.toContain('7654321');

  });

  it('says so when all is well', async () => {

    const html = await page({ 'a.json': '{"region":"EU"}' });
    expect(html).toContain('The file is correct');
    expect(html).not.toContain('Main causes');

  });

  it('stays short, and never runs what is in a name', async () => {

    const html = await page(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`<img src=x onerror=alert(${i})>.json`, '{}'])));
    expect(html).not.toContain('<img');
    expect(html).toContain('and 20 more files');

  });

});

describe('summaryName', () => {

  it('has the folder and the date', () => {

    expect(summaryName({ folder: 'main', at })).toBe('Data check main 2026-12-31');

  });

});
