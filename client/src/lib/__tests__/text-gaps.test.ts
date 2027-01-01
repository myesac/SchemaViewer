// ----------------------------------------------------------------------------------
//  Name:    text-gaps.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests what is found as still to write in a text from a template.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { newText, templateIn } from '../candidate-text';
import { gapParts, gapsIn, isWritten } from '../text-gaps';

// ── Tests ──────────────────────────────────────────────────
describe('what is still to write', () => {

  it('is the words in <…>, but not code, links or line breaks', () => {

    const text = '# A\n\n> Draft, made from it.\n\n- **Who:** <who>\n\n## What (x)\n\n`def_<rest>` <https://x.y> a<br>b <key_id> 1 < 2 > 1\n\n```\n<not this>\n```\n\n<write this>';
    expect(gapsIn(text).map((g) => [text.slice(g.at, g.end), g.part])).toEqual([['> Draft, made from it.', ''], ['<who>', ''], ['<write this>', 'What']]);
    expect(gapParts(text)).toEqual(['the lines at the top', 'What']);
    expect([isWritten(''), isWritten('<the rule>'), isWritten('a <b>')]).toEqual([false, false, true]);

  });

  it('names the parts of a new request that were left empty', () => {

    const r = { id: 'SCR-001', question: false, title: 'A', folder: 'x', who: 'Ann', on: '2027-01-01', breaking: 'Breaking', priority: 'Low', what: 'It.', why: '', fallback: '', upgrade: 'So.' };
    expect(gapParts(newText(templateIn(''), r))).toEqual(['Why', 'If not accepted', 'More detail']);

  });

});
