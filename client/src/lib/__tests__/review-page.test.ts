// ----------------------------------------------------------------------------------
//  Name:    review-page.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests which change requests go to the Steering Review, and the page with them.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { parseCandidate, type CandidateGroup } from '../candidates';
import { reviewGroups, reviewHtml, reviewName, toWrite } from '../review-page';

// ── Fixtures ───────────────────────────────────────────────
const scr = (folder: string, id: number, status: string, priority: string, rest = '') => parseCandidate(`# SCR-00${id} — Title <${id}>\n\n- **Breaking?** ${id % 2 ? 'Breaking (x)' : 'Non-breaking'}\n- **Priority:** ${priority}\n- **Status:** ${status}\n\n${rest}`, folder, `SCR-00${id}-x.md`);

const GROUPS: CandidateGroup[] = [
  { folder: '3.1.0', kind: 'version', items: [scr('3.1.0', 1, 'Approved', 'Low'), scr('3.1.0', 2, 'Proposed', 'Low'), scr('3.1.0', 3, 'Raised', '**High**'), scr('3.1.0', 4, 'Approved', 'Low')] },
  { folder: '3.0.0', kind: 'version', items: [scr('3.0.0', 5, 'Landed (3.0.0)', 'Low')] },
  { folder: 'unassigned', kind: 'open', items: [scr('unassigned', 6, 'Question', ''), scr('unassigned', 7, 'Deferred', 'Low'), scr('unassigned', 8, 'Approved', 'Low')] },
  { folder: 'closed', kind: 'closed', items: [scr('closed', 9, 'Question', 'Low')] },
];

const INDEX = '| ID | Change | Status | Approved |\n|---|---|---|---|\n| [SCR-001](3.1.0/SCR-001-x.md) | A | Approved | Mark |\n| [SCR-004](3.1.0/SCR-004-x.md) | A | Approved | |\n';
const at = new Date(2027, 0, 1, 9).getTime();

// ── Tests ──────────────────────────────────────────────────
describe('the Steering Review', () => {

  it('has what is not decided yet, the important ones first', () => {

    expect(reviewGroups(GROUPS, INDEX).map((g) => [g.folder, g.open.map((c) => c.id), g.deferred.map((c) => c.id)])).toEqual([
      ['3.1.0', ['SCR-003', 'SCR-002', 'SCR-004'], []],
      ['unassigned', ['SCR-006'], ['SCR-007']],
    ]);

  });

  it('shows what is asked, why, and what happens without it', () => {

    const c = scr('3.1.0', 3, 'Raised', 'High', '## What\n\nAdd <b>.\n\n## Why\n\n<what breaks>\n\n## If not accepted\n\nNothing.\n\n## Decision\n\nPending: review.\n');
    const html = reviewHtml([{ folder: '3.1.0', version: true, open: [c] }], at);
    expect(toWrite(c)).toEqual(['Why']);
    expect(html).toContain('<title>Steering Review 3.1.0 2027-01-01</title>');
    expect(html).toContain('<h1>Steering Review: schema 3.1.0</h1>');
    expect(html).toContain('1 change request to decide, 1 of them breaking');
    expect(html).toContain('<h2>SCR-003 Title &#60;3&#62;</h2><p class="sub">Breaking (x) · priority High · Raised</p><h3>What is asked</h3><p>Add &#60;b&#62;.</p><h3>If it is not accepted</h3><p>Nothing.</p><h3>Not written yet: Why</h3><div class="decide"><span>☐ Approved</span>');
    expect(html).not.toMatch(/Pending|<b>|class="about"/);

  });

  it('has the other parts of a request that lacks one of these', () => {

    const more = '## Problem (a)\n\nSo.\n\n## Considerations\n\nMany.\n\n## Upgrade / down-mapping\n\nNone.\n\n## Decision\n\nPending.\n\n## More detail\n\nLong.\n';
    const heads = (c: string) => [...reviewHtml([{ folder: '3.1.0', version: true, open: [scr('3.1.0', 2, '', '', c)] }], at).matchAll(/<h3>([^<]+)/g)].map((m) => m[1]);
    expect(heads(`## What\n\nIt.\n\n${more}`)).toEqual(['What is asked', 'Why', 'Considerations', 'Not written yet: If it is not accepted']);
    expect(heads(`## What\n\nIt.\n\n## If not accepted\n\nNo.\n\n${more}`)).toEqual(['What is asked', 'Why', 'If it is not accepted']);

  });

  it('has the headings of questions, and what was decided before', () => {

    const q = scr('unassigned', 6, 'Question', 'Low', '## Question\n\nOr?\n\n## Why it matters\n\nSo.\n\n## PDS until answered\n\nWaits.\n\n## Decision\n\n**Deferred**, Ann.\n');
    const html = reviewHtml([{ folder: '3.1.0', version: true, open: [scr('3.1.0', 2, '', '')] }, { folder: 'unassigned', version: false, open: [q] }], at);
    expect([...html.matchAll(/<h[23][^>]*>([^<]+)/g)].map((m) => m[1])).toEqual(['Schema 3.1.0', 'SCR-002 Title &#60;2&#62;', 'Not written yet: What is asked, Why, If it is not accepted', 'Without a version', 'SCR-006 Title &#60;6&#62;', 'The question', 'Why it matters', 'PDS until it is answered', 'Decision so far']);
    expect(html).toContain('☐ Answered');
    expect(html).toContain('<td>SCR-006</td><td>Title &#60;6&#62;</td><td>Non-breaking</td><td>Low</td><td>Question</td>');
    expect(reviewName('unassigned', at)).toBe('Steering Review unassigned 2027-01-01');

  });

});
