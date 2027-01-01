// ----------------------------------------------------------------------------------
//  Name:    plain-markdown.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests how a piece of Markdown is read, and that it is safe in a page to print.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { blocksOf, markdownHtml } from '../plain-markdown';

// ── Tests ──────────────────────────────────────────────────
describe('Markdown for reading', () => {

  it('has paragraphs, lists, tables, headings and code', () => {

    expect(blocksOf('## Head\n\nOne:\n- a\n  b\n2. c\n\n| A | B |\n|---|:-:|\n| x \\| y | z |\n\n| no table\n\n```json\n{\n\n}\n```\nEnd')).toEqual([
      { kind: 'heading', text: 'Head' },
      { kind: 'text', before: 'One:', items: ['a\n  b', 'c'] },
      { kind: 'table', rows: [['A', 'B'], ['x | y', 'z']] },
      { kind: 'code', text: '| no table' },
      { kind: 'code', text: '{\n\n}' },
      { kind: 'text', before: 'End', items: [] },
    ]);

  });

  it('cannot put anything else in a page', () => {

    expect(markdownHtml('*a `b`* 2 * 3 * 4 x*y*z **c**')).toBe('<p><em>a <code>b</code></em> 2 * 3 * 4 x*y*z <strong>c</strong></p>');
    expect(markdownHtml('<img src=x> **b `<i>`** [link](javascript:x)\n\n| <b> |\n|---|\n| `&` |\n\n```\n<script>\n```')).toBe(
      '<p>&#60;img src=x&#62; <strong>b <code>&#60;i&#62;</code></strong> link</p><table><thead><tr><th>&#60;b&#62;</th></tr></thead><tbody><tr><td><code>&#38;</code></td></tr></tbody></table><pre>&#60;script&#62;</pre>');

  });

});
