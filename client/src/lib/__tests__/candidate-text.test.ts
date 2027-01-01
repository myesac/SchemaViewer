// ----------------------------------------------------------------------------------
//  Name:    candidate-text.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the texts of change requests: statuses, decisions, new requests from a template,
//           and rows in the index.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { addRow, rowOf, setCells } from '../candidate-index';
import { decidedStatus, decisionLine, fileFor, isPending, newText, shortStatus, stateOf, statusAfter, templateIn, withDecision, type NewRequest } from '../candidate-text';
import { askedIn, parseCandidate, sectionOf } from '../candidates';

// ── Tests ──────────────────────────────────────────────────
describe('a status', () => {

  it('keeps what a longer one says', () => {

    expect([['', 'Approved'], ['Question', 'Approved'], ['approved with changes', 'Approved'], ['Raised; for 3.1.0', 'Held']].map(([was, next]) => statusAfter(was, next))).toEqual(['Approved', 'Approved', 'Approved', 'Held. Earlier: Raised; for 3.1.0']);

  });

});

describe('what a status means', () => {

  it('goes by its first words, not by what it said earlier', () => {

    expect(['Approved (x)', 'Landed (3.0.0). Earlier: Question', '**Approved** with changes', 'Approved; changes proposed', 'Approved. Earlier: Changes proposed', 'Deferred', 'Closed (no change)', 'Rejected', 'Raised (needs more)', ''].map(stateOf))
      .toEqual(['approved', 'approved', 'approved', 'changed', 'approved', 'deferred', 'closed', 'closed', 'open', 'open']);
    expect(['Landed (3.0.0). Earlier: x', 'Raised; for 3.1.0', ''].map(shortStatus)).toEqual(['Landed', 'Raised', '']);

  });

  it('stays Landed after a decision that is written down later', () => {

    expect([decidedStatus('Landed (3.0.0). Earlier: Question', 'Approved'), decidedStatus('Question', 'Approved')]).toEqual(['Landed (3.0.0). Earlier: Question', 'Approved']);

  });

});

describe('a decision in a file', () => {

  const line = '**Approved**, Mark, 2027-01-01.';

  it('says who, when and why', () => {

    const d = { outcome: 'Deferred' as const, who: ' Mark ', on: '2027-01-01' };
    expect(['', 'too big', 'too big!', 'after (x)'].map((reason) => decisionLine({ ...d, reason }))).toEqual(['**Deferred**, Mark, 2027-01-01.', '**Deferred**, Mark, 2027-01-01: too big.', '**Deferred**, Mark, 2027-01-01: too big!', '**Deferred**, Mark, 2027-01-01: after (x)']);

  });

  it('takes the place of Pending, and comes below earlier ones', () => {

    const file = (body: string) => `# A\n\n## Decision\n\n${body}\n\n---\n\n## More detail\n\n## x\n`;
    expect([isPending(file('Pending: review.')), isPending(file('**Approved**, x.'))]).toEqual([true, false]);
    expect(withDecision(file('Pending: review.'), line)).toBe(file(line));
    expect(withDecision(file('Pending: review,\nsoon.\n\n**Note:** x'), line)).toBe(file(`${line}\n\n**Note:** x`));
    expect(withDecision(file('**Deferred**, Ann.'), line)).toBe(file(`**Deferred**, Ann.\n\n${line}`));
    expect(withDecision(file('**Deferred**, Ann.\n\n---\n\nNot now.'), line)).toBe(file(`**Deferred**, Ann.\n\n---\n\nNot now.\n\n${line}`));

  });

  it('makes the part when there is none', () => {

    expect(withDecision('# A\n\n## What\n\nx\n\n---\n\n## More detail\n\ny\n', line)).toBe(`# A\n\n## What\n\nx\n\n## Decision\n\n${line}\n\n---\n\n## More detail\n\ny\n`);
    expect(withDecision('# A\n\nx\n', line)).toBe(`# A\n\nx\n\n## Decision\n\n${line}\n`);

  });

});

describe('a new request', () => {

  const r: NewRequest = { id: 'SCR-063', question: false, title: 'Costs $& more', folder: 'unassigned', who: 'Ann', on: '2027-01-01', breaking: 'Non-breaking', priority: 'High', what: 'A list: $1.', why: '', fallback: '', upgrade: '' };

  it('uses the template of the index', () => {

    const index = 'Text\n\n```markdown\n# SCR-nnn — <short title>\n\n- **Status:** Proposed\n- **Team:** <team>\n\n## What\n\n<the change>\n```\n\nMore\n';
    expect(newText(templateIn(index), r)).toBe('# SCR-063 — Costs $& more\n\n- **Status:** Proposed\n- **Team:** <team>\n\n## What\n\nA list: $1.\n');
    expect(templateIn('no template')).toContain('# SCR-nnn');

  });

  it('can be read back, and says what is still to write', () => {

    const c = parseCandidate(newText(templateIn(''), r), 'unassigned', fileFor(r));
    expect(c).toMatchObject({ id: 'SCR-063', title: 'Costs $& more', status: 'Proposed', priority: 'High', breaking: 'Non-breaking' });
    expect([askedIn(c.text), sectionOf(c.text, 'why').startsWith('<what breaks'), sectionOf(c.text, 'upgrade / down-mapping'), isPending(c.text)]).toEqual(['A list: $1.', true, '', true]);
    expect(sectionOf(newText(templateIn(''), { ...r, breaking: 'Breaking', upgrade: 'Rename it.' }), 'upgrade / down-mapping')).toBe('Rename it.');

  });

  it('has other headings when it is a question', () => {

    const text = newText(templateIn(''), { ...r, question: true, breaking: 'TBD', why: 'Because.' });
    expect([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual(['Question', 'Why it matters', 'PDS until answered', 'Decision', 'More detail']);
    expect(text).toContain('- **Status:** Question\n');

  });

  it('has a short file name', () => {

    expect([fileFor(r), fileFor({ id: 'SCR-001', title: '—' }), fileFor({ id: 'SCR-002', title: 'one two three four five six seven eight nine ten eleven twelve' })]).toEqual(['SCR-063-costs-more.md', 'SCR-001-new.md', 'SCR-002-one-two-three-four-five-six-seven-eight-nine-ten.md']);

  });

});

describe('the index', () => {

  const index = '| A | B |\n|---|---|\n| x | y |\n\n## 3.0.0\n\n| ID | Change | Status |\n|---|---|---|\n| [SCR-002](3.0.0/a.md) | A \\| b | Approved |\n| [SCR-004](3.0.0/b.md) | too | many | cells |\n\n## Closed\n';

  it('finds the cells by the names of the columns', () => {

    expect([rowOf(index, '3.0.0/a.md'), rowOf(index, '3.0.0/b.md'), rowOf(index, 'x.md')]).toEqual([{ id: '[SCR-002](3.0.0/a.md)', change: 'A \\| b', status: 'Approved' }, null, null]);
    expect(setCells(index, '3.0.0/a.md', { status: 'Held', approved: 'x' })).toBe(index.replace('| Approved |', '| Held |'));
    expect(setCells(index, '3.0.0/b.md', { status: 'Held' })).toBe(index);

  });

  it('gets a row in the order of the numbers, in a new table if needed', () => {

    const add = (folder: string, id: string) => addRow(index, folder, { id, change: 'N', status: 'S' });
    expect(add('3.0.0', 'SCR-003')).toEqual({ row: 'moves', text: index.replace('| [SCR-004]', '| SCR-003 | N | S |\n| [SCR-004]') });
    expect(add('3.1.0', 'SCR-005')).toEqual({ row: 'new table', text: index.replace('## Closed', '## 3.1.0\n\n| ID | Change | Status |\n|---|---|---|\n| SCR-005 | N | S |\n\n## Closed') });
    expect(add('closed', 'SCR-005').text).toBe(`${index}\n| ID | Change | Status |\n|---|---|---|\n| SCR-005 | N | S |\n`);
    expect(addRow('| A | B |\n|---|---|\n', 'x', {}).row).toBe('none');

  });

});
