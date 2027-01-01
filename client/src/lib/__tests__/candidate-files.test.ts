// ----------------------------------------------------------------------------------
//  Name:    candidate-files.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the changes to the files of change requests: the status "Landed", and moving one
//           to another version.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { landedStatus, planLanded, planMove, saveLanded, saveMove, targetsFor } from '../candidate-files';
import { parseCandidate } from '../candidates';
import { Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

// ── Fixtures ───────────────────────────────────────────────
const win = (s: string) => s.replace(/\n/g, '\r\n');
const HEAD = '| ID | Change | Status | Approved |\n|---|---|---|---|\n';

const INDEX = win(`# Requests

## 2.1.0

Ships first.

${HEAD}| [SCR-001](2.1.0/SCR-001-a.md) | A \\| b | Approved | Mark |
| [SCR-002](2.1.0/SCR-002-b.md) | B | Landed (2.1.0) | |

## Unassigned (questions)

${HEAD}| [SCR-007](unassigned/SCR-007-q.md) | Q | Question | |
| [SCR-009](unassigned/SCR-009-r.md) | R | Question | |

## Closed

${HEAD}| [SCR-003](closed/SCR-003-c.md) | C | Closed | |
`);

const FILES = {
  'cc/README.md': INDEX,
  'cc/2.1.0/SCR-001-a.md': win('# SCR-001 — A\n\n- **Priority:** High\n- **Status:** Approved (Mark 2026-12-01).\n  Earlier: Question\n\n## What\n\nApproved things. See [7](../unassigned/SCR-007-q.md#why).\n'),
  'cc/2.1.0/SCR-002-b.md': win('# SCR-002 — B\n\n- **Status:** Approved\n'),
  'cc/2.1.0/review.md': 'See [SCR-007](../unassigned/SCR-007-q.md) and [the web](https://x.y/SCR-007-q.md).\n',
  'cc/unassigned/SCR-007-q.md': win('# SCR-007 — Q\n\n- **Status:** Question\n\n[one](../2.1.0/SCR-001-a.md) [nine](SCR-009-r.md#x) [me](SCR-007-q.md) [up](../README.md) [top](#what) [folder](../closed/)\n'),
  'cc/unassigned/SCR-009-r.md': '# SCR-009 — R\n',
  'cc/closed/SCR-003-c.md': '# SCR-003 — C\n',
  'rel/2.1.0/RELEASE-NOTES.md': 'From [SCR-007](../../cc/unassigned/SCR-007-q.md).\n',
};

const open = (more: Record<string, string> = {}) => {

  const f = fakeFolder({ ...FILES, ...more }), ws = new Workspace(f.root);
  return { f, ws, all: () => Object.fromEntries([...f.files.keys()].sort().map((p) => [p, f.text(p)])), read: async (folder: string, file: string) => parseCandidate(await ws.read(`cc/${folder}/${file}`), folder, file) };

};

// ── Tests ──────────────────────────────────────────────────
describe('the status of a request in a released schema', () => {

  it('keeps what was said before, and the version it names', () => {

    expect(['Approved', '', 'Approved with changes', 'Approved (already landed in 2.0.0)', 'Landed (2.1.0)', 'landed'].map((s) => landedStatus(s, '2.1.0')))
      .toEqual(['Landed (2.1.0)', 'Landed (2.1.0)', 'Landed (2.1.0). Earlier: Approved with changes', 'Landed (2.0.0). Earlier: Approved (already landed in 2.0.0)', null, null]);

  });

  it('is changed in the file and the index, and nothing else is', async () => {

    const { f, ws, all, read } = open(), items = [await read('2.1.0', 'SCR-001-a.md'), await read('2.1.0', 'SCR-002-b.md')], before = all();
    expect(planLanded(items, await ws.read('cc/README.md')).map((x) => [x.c.id, x.file, x.index])).toEqual([
      ['SCR-001', { was: 'Approved (Mark 2026-12-01). Earlier: Question', after: 'Landed (2.1.0). Earlier: Approved (Mark 2026-12-01). Earlier: Question' }, { was: 'Approved', after: 'Landed (2.1.0)' }],
      ['SCR-002', { was: 'Approved', after: 'Landed (2.1.0)' }, null],
    ]);

    expect(await saveLanded(ws, 'cc', items)).toEqual(['cc/2.1.0/SCR-001-a.md', 'cc/2.1.0/SCR-002-b.md', 'cc/README.md']);
    expect(all()).toEqual({
      ...before,
      'cc/README.md': INDEX.replace('| A \\| b | Approved |', '| A \\| b | Landed (2.1.0) |'),
      'cc/2.1.0/SCR-001-a.md': before['cc/2.1.0/SCR-001-a.md']!.replace('Approved (Mark', 'Landed (2.1.0). Earlier: Approved (Mark'),
      'cc/2.1.0/SCR-002-b.md': win('# SCR-002 — B\n\n- **Status:** Landed (2.1.0)\n'),
    });
    expect(planLanded([await read('2.1.0', 'SCR-001-a.md'), await read('2.1.0', 'SCR-002-b.md')], f.text('cc/README.md')!)).toEqual([]);

  });

  it('has the version of the file in the index too', () => {

    const c = parseCandidate('# SCR-001 — A\n- **Status:** Approved (already landed in 2.0.0)\n', '2.1.0', 'SCR-001-a.md');
    expect(planLanded([c], INDEX.replace(/\r/g, ''))[0].index!.after).toBe('Landed (2.0.0)');

  });

  it('is left alone when there is none, or the file has changed', async () => {

    const { f, ws, all, read } = open({ 'cc/2.1.0/SCR-004-d.md': '# SCR-004\n' }), c = await read('2.1.0', 'SCR-002-b.md');
    expect(planLanded([await read('2.1.0', 'SCR-004-d.md')], '')).toEqual([]);
    f.files.set('cc/2.1.0/SCR-002-b.md', { data: new TextEncoder().encode('new'), mtime: 1 });

    const before = all();
    await expect(saveLanded(ws, 'cc', [c])).rejects.toThrow('was changed by something else');
    expect(all()).toEqual(before);

  });

});

describe('the versions a request can go to', () => {

  const q = parseCandidate('# SCR-007 — Q\n- **Breaking?** Non-breaking\n', 'unassigned', 'SCR-007-q.md');
  const of = (c: typeof q, folders: string[], released: string[]) => targetsFor(c, folders, released).map((t) => `${t.folder} ${t.kind}`);

  it('starts with the next one', () => {

    expect(of(q, ['unassigned', '3.0.0'], ['2.1.0', '3.0.0'])).toEqual(['3.1.0 new', '3.0.1 new', '4.0.0 new', '3.0.0 released', '2.1.0 released']);
    expect(of(q, ['unassigned', '3.1.0'], ['3.0.0'])).toEqual(['3.1.0 next', '3.2.0 new', '3.1.1 new', '4.0.0 new', '3.0.0 released']);

  });

  it('offers a major one for a breaking change, and a way back', () => {

    expect(of({ ...q, breaking: '**Breaking**', folder: '3.1.0' }, ['unassigned', '3.1.0'], ['3.0.0'])).toEqual(['4.0.0 new', '3.2.0 new', '3.1.1 new', '3.0.0 released', 'unassigned open']);

  });

});

describe('moving a request', () => {

  it('takes its row and all links along, and can be taken back', async () => {

    const { f, ws, all, read } = open(), before = all();
    const plan = await planMove(ws, 'cc', 'rel', await read('unassigned', 'SCR-007-q.md'), '3.1.0');
    expect([plan.row, plan.changes.map((x) => x.path)]).toEqual(['new table', ['cc/README.md', 'cc/2.1.0/SCR-001-a.md', 'cc/2.1.0/review.md', 'rel/2.1.0/RELEASE-NOTES.md']]);
    expect(all()).toEqual(before);

    await saveMove(ws, plan);
    expect(f.text('cc/unassigned/SCR-007-q.md')).toBeUndefined();
    expect(f.text('cc/3.1.0/SCR-007-q.md')).toBe(win('# SCR-007 — Q\n\n- **Status:** Question\n\n[one](../2.1.0/SCR-001-a.md) [nine](../unassigned/SCR-009-r.md#x) [me](SCR-007-q.md) [up](../README.md) [top](#what) [folder](../closed/)\n'));
    expect(f.text('cc/2.1.0/review.md')).toBe('See [SCR-007](../3.1.0/SCR-007-q.md) and [the web](https://x.y/SCR-007-q.md).\n');
    expect(f.text('cc/2.1.0/SCR-001-a.md')).toContain('(../3.1.0/SCR-007-q.md#why)');
    expect(f.text('rel/2.1.0/RELEASE-NOTES.md')).toBe('From [SCR-007](../../cc/3.1.0/SCR-007-q.md).\n');
    expect(f.text('cc/README.md')).toBe(INDEX.replace('| [SCR-007](unassigned/SCR-007-q.md) | Q | Question | |\r\n', '').replace('## Unassigned', win(`## 3.1.0\n\n${HEAD}| [SCR-007](3.1.0/SCR-007-q.md) | Q | Question | |\n\n## Unassigned`)));

    const back = await planMove(ws, 'cc', 'rel', await read('3.1.0', 'SCR-007-q.md'), 'unassigned');
    expect(back.row).toBe('moves');
    await saveMove(ws, back);
    expect({ ...all(), 'cc/README.md': '' }).toEqual({ ...before, 'cc/README.md': '' });
    expect(f.text('cc/README.md')).toBe(INDEX.replace('## Unassigned', win(`## 3.1.0\n\n${HEAD}\n## Unassigned`)));

  });

  it('works without an index, and never replaces a file', async () => {

    const { f, ws, all, read } = open({ 'cc/README.md': '', 'cc/2.1.0/SCR-009-r.md': 'there' }), before = all();
    expect((await planMove(ws, 'cc', 'rel', await read('unassigned', 'SCR-007-q.md'), '2.1.0')).row).toBe('none');
    await expect(saveMove(ws, await planMove(ws, 'cc', 'rel', await read('unassigned', 'SCR-009-r.md'), '2.1.0'))).rejects.toThrow('is there already');
    expect([all(), f.text('cc/2.1.0/SCR-009-r.md')]).toEqual([before, 'there']);

  });

  it('puts everything back when a file cannot be written or removed', async () => {

    for (const broken of ['write', 'remove'] as const) {

      const { ws, all, read } = open(), before = all();
      const plan = await planMove(ws, 'cc', 'rel', await read('unassigned', 'SCR-007-q.md'), '2.1.0');
      const real = (path: string, text: string) => (broken === 'write' ? Workspace.prototype.write.call(ws, path, text) : Workspace.prototype.remove.call(ws, path));
      let failed = false;

      ws[broken] = (path: string, text?: string) => {

        if (!failed && path === (broken === 'write' ? 'rel/2.1.0/RELEASE-NOTES.md' : 'cc/unassigned/SCR-007-q.md')) {

          failed = true;
          return Promise.reject(new Error('locked'));

        }

        return real(path, text ?? '');

      };

      await expect(saveMove(ws, plan)).rejects.toThrow('locked');
      expect(all()).toEqual(before);

    }

  });

});
