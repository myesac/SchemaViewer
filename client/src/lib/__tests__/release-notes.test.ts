// ----------------------------------------------------------------------------------
//  Name:    release-notes.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the draft of the release notes that is made from the change requests of a version.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { parseCandidate } from '../candidates';
import { releaseNotes, type NotesFor } from '../release-notes';

// ── Tests ──────────────────────────────────────────────────
describe('the draft of the release notes', () => {

  const scr = (id: string, title: string, breaking: string, more: string) => parseCandidate(`# ${id} — ${title}\n\n- **Breaking?** ${breaking}\n\n## What\n\n${more}\n`, '3.1.0', `${id}-x.md`);
  const index = '## 3.1.0\n\n| ID | Change |\n|---|---|\n| [SCR-070](3.1.0/SCR-070-x.md) | A |\n| [SCR-071](3.1.0/SCR-071-x.md) | B |\n| [SCR-072](3.1.0/SCR-072-x.md) | C |\n';
  const base: NotesFor = { title: 'Venue', version: '3.1.0', previous: '3.0.0', released: '2027-01-01', breaking: false, url: '', path: 'rel/3.1.0/RELEASE-NOTES.md', catalog: 'reg/catalog.json', folder: 'cc', index, items: [scr('SCR-070', 'First', 'Non-breaking', 'It adds:\n\n- one, see [a](../closed/SCR-003-c.md)\n- two\n\nNot this.')] };

  it('has the requests, with links that work from where it is', () => {

    expect(releaseNotes(base)).toBe(`# Venue 3.1.0 — release notes

> Draft, made from the change requests. Complete it, and then remove this line.

- **Published:** 2027-01-01 (\`reg/catalog.json\`)
- **Previous version:** 3.0.0
- **Compatibility:** **non-breaking.**

## What consumers must do

<what every consumer has to do, and by when>

## What's new

- **First (SCR-070).** It adds:

  - one, see [a](../../cc/closed/SCR-003-c.md)
  - two

## 3.1.0

| ID | Change |
|---|---|
| [SCR-070](../../cc/3.1.0/SCR-070-x.md) | A |

## Where to find more

- Each change, with the reasoning: [\`cc/3.1.0\`](../../cc/3.1.0/)
`);

  });

  it('keeps lists and examples whole', () => {

    const text = releaseNotes({ ...base, index: '', items: [scr('SCR-070', 'List', '', '- a\n- b\n\nNot this.'), scr('SCR-071', 'Code', '', 'Like this:\n\n```json\n{\n\n  "a": 1\n}\n```\n\nNot this.'), scr('SCR-072', 'End', '', 'Only:')] });
    expect(text).toContain('- **List (SCR-070).**\n\n  - a\n  - b\n- **Code (SCR-071).** Like this:\n\n  ```json\n  {\n\n    "a": 1\n  }\n  ```\n- **End (SCR-072).** Only:\n');

  });

  it('puts breaking changes first, with how to upgrade, and leaves out words of the template', () => {

    const text = releaseNotes({ ...base, breaking: true, index: '', items: [...base.items, scr('SCR-071', 'Second', '**Breaking** (rename)', '<the change>\n\n## Upgrade / down-mapping\n\nRename it.'), scr('SCR-072', 'Third', 'Breaking', 'Gone.\n\n## Upgrade / down-mapping\n\n<the rule>')] });
    expect([...text.matchAll(/^#{2,3} .+$|^- \*\*(?:First|Second|Third).*$/gm)].map((m) => m[0])).toEqual([
      '## What consumers must do', '## What\'s new', '### Breaking changes', '- **Second (SCR-071).**', '- **Third (SCR-072).** Gone.', '### Other changes', '- **First (SCR-070).** It adds:',
      '## Updating your code (3.0.0 → 3.1.0)', '### Second (SCR-071)', '## Where to find more',
    ]);

  });

});
