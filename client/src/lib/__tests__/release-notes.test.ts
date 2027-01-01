// ----------------------------------------------------------------------------------
//  Name:    release-notes.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the draft of the release notes that is made from the change requests of a version.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { parseCandidate } from '../candidates';
import type { Catalog } from '../registry';
import { releasedAs, releaseNotes, type NotesFor } from '../release-notes';
import { gapsIn } from '../text-gaps';

// ── Tests ──────────────────────────────────────────────────
describe('the draft of the release notes', () => {

  const scr = (id: string, title: string, breaking: string, more: string) => parseCandidate(`# ${id} — ${title}\n\n- **Breaking?** ${breaking}\n\n## What\n\n${more}\n`, '3.1.0', `${id}-x.md`);
  const base: NotesFor = { title: 'Venue', version: '3.1.0', previous: '3.0.0', released: '2027-01-01', breaking: false, url: '', path: 'rel/3.1.0/RELEASE-NOTES.md', catalog: 'reg/catalog.json', folder: 'cc', items: [scr('SCR-070', 'First `x`', 'Non-breaking', 'It adds this.')] };

  it('has the requests, with links that work from where it is', () => {

    expect(releaseNotes(base)).toBe(`# Venue 3.1.0 — release notes

> Draft, made from the change requests. Complete it, and then remove this line.

- **Published:** 2027-01-01 (\`reg/catalog.json\`)
- **Previous version:** 3.0.0
- **Compatibility:** **non-breaking.**

## What consumers must do

<what every consumer has to do, and by when>

## What's new

- **First \`x\`** ([SCR-070](../../cc/3.1.0/SCR-070-x.md))

## Where to find more

- Each change, with the reasoning: [\`cc/3.1.0\`](../../cc/3.1.0/)
`);

  });

  it('puts breaking changes first, and says where the conversion is, if there is one', () => {

    const text = releaseNotes({ ...base, breaking: true, items: [...base.items, scr('SCR-071', 'Second', '**Breaking** (rename)', 'It.\n\n## Upgrade / down-mapping\n\nRename it.'), scr('SCR-072', 'Third', 'Breaking', 'Gone.\n\n## Upgrade / down-mapping\n\n<the rule>')] });
    expect(text.split('\n').filter((l) => /^#{2,3} |SCR-07/.test(l))).toEqual([
      '## What consumers must do', '## What\'s new', '### Breaking changes', '- **Second** ([SCR-071](../../cc/3.1.0/SCR-071-x.md))', '- **Third** ([SCR-072](../../cc/3.1.0/SCR-072-x.md))', '### Other changes', '- **First `x`** ([SCR-070](../../cc/3.1.0/SCR-070-x.md))',
      '## Updating your code (3.0.0 → 3.1.0)', '## Where to find more',
    ]);

  });

  it('can be made after the release, from what the catalog says', () => {

    const v = (version: string, more = {}) => ({ version, source_path: `rel/${version}/s.json`, ...more });
    const catalog: Catalog = { schemas: [
      { id: 'o', title: 'Other', subscribers: [], versions: [{ version: '3.0.0', source_path: 'other/3.0.0/o.json' }] },
      { id: 'v', title: 'Venue', subscribers: [], versions: [v('3.1.0', { released: '2027-01-01', url: 'https://x.y', breaking: false }), v('3.0.0', { breaking: true }), v('2.1.0')] },
    ] };
    expect(releasedAs(catalog, 'rel', '3.1.0', [])).toEqual({ title: 'Venue', version: '3.1.0', previous: '3.0.0', released: '2027-01-01', breaking: false, url: 'https://x.y' });
    expect(releasedAs(catalog, 'rel', '2.1.0', [])).toMatchObject({ title: 'Venue', previous: '', breaking: false });

    // Not in the catalog: the date is still to write.
    const unknown = releasedAs(catalog, 'rel', '4.0.0', ['3.1.0', '4.0.0', '3.0.0']);
    expect(unknown).toMatchObject({ title: 'Schema', previous: '3.1.0', breaking: true });
    expect(gapsIn(releaseNotes({ ...base, ...unknown })).length).toBe(gapsIn(releaseNotes(base)).length + 1);

  });

});
