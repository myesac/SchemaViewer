// ----------------------------------------------------------------------------------
//  Name:    candidate-files.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the changes to the files of change requests: the status "Landed", moving one to
//           another version, the decision on one, its text, and a new one.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { approvalAfter, approvalGap, cellsAfter, nextId, planEdit, planEdits, planLanded, saveEdit, saveEdits, saveLanded, saveNew, saveText, targetsFor, textProblem } from '../candidate-files';
import { landedStatus, type Decision, type NewRequest } from '../candidate-text';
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
    const plan = await planEdit(ws, 'cc', 'rel', await read('unassigned', 'SCR-007-q.md'), { to: '3.1.0' });
    expect([plan.row, plan.changes.map((x) => x.path)]).toEqual(['new table', ['cc/README.md', 'cc/2.1.0/SCR-001-a.md', 'cc/2.1.0/review.md', 'rel/2.1.0/RELEASE-NOTES.md']]);
    expect(all()).toEqual(before);

    await saveEdit(ws, plan);
    expect(f.text('cc/unassigned/SCR-007-q.md')).toBeUndefined();
    expect(f.text('cc/3.1.0/SCR-007-q.md')).toBe(win('# SCR-007 — Q\n\n- **Status:** Question\n\n[one](../2.1.0/SCR-001-a.md) [nine](../unassigned/SCR-009-r.md#x) [me](SCR-007-q.md) [up](../README.md) [top](#what) [folder](../closed/)\n'));
    expect(f.text('cc/2.1.0/review.md')).toBe('See [SCR-007](../3.1.0/SCR-007-q.md) and [the web](https://x.y/SCR-007-q.md).\n');
    expect(f.text('cc/2.1.0/SCR-001-a.md')).toContain('(../3.1.0/SCR-007-q.md#why)');
    expect(f.text('rel/2.1.0/RELEASE-NOTES.md')).toBe('From [SCR-007](../../cc/3.1.0/SCR-007-q.md).\n');
    expect(f.text('cc/README.md')).toBe(INDEX.replace('| [SCR-007](unassigned/SCR-007-q.md) | Q | Question | |\r\n', '').replace('## Unassigned', win(`## 3.1.0\n\n${HEAD}| [SCR-007](3.1.0/SCR-007-q.md) | Q | Question | |\n\n## Unassigned`)));

    const back = await planEdit(ws, 'cc', 'rel', await read('3.1.0', 'SCR-007-q.md'), { to: 'unassigned' });
    expect(back.row).toBe('moves');
    await saveEdit(ws, back);
    expect({ ...all(), 'cc/README.md': '' }).toEqual({ ...before, 'cc/README.md': '' });
    expect(f.text('cc/README.md')).toBe(INDEX.replace('## Unassigned', win(`## 3.1.0\n\n${HEAD}\n## Unassigned`)));

  });

  it('works without an index, and never replaces a file', async () => {

    const { f, ws, all, read } = open({ 'cc/README.md': '', 'cc/2.1.0/SCR-009-r.md': 'there' }), before = all();
    expect((await planEdit(ws, 'cc', 'rel', await read('unassigned', 'SCR-007-q.md'), { to: '2.1.0' })).row).toBe('none');
    await expect(saveEdit(ws, await planEdit(ws, 'cc', 'rel', await read('unassigned', 'SCR-009-r.md'), { to: '2.1.0' }))).rejects.toThrow('is there already');
    expect([all(), f.text('cc/2.1.0/SCR-009-r.md')]).toEqual([before, 'there']);

  });

  it('puts everything back when a file cannot be written or removed', async () => {

    for (const broken of ['write', 'remove'] as const) {

      const { ws, all, read } = open(), before = all();
      const plan = await planEdit(ws, 'cc', 'rel', await read('unassigned', 'SCR-007-q.md'), { to: '2.1.0' });
      const real = (path: string, text: string) => (broken === 'write' ? Workspace.prototype.write.call(ws, path, text) : Workspace.prototype.remove.call(ws, path));
      let failed = false;

      ws[broken] = (path: string, text?: string) => {

        if (!failed && path === (broken === 'write' ? 'rel/2.1.0/RELEASE-NOTES.md' : 'cc/unassigned/SCR-007-q.md')) {

          failed = true;
          return Promise.reject(new Error('locked'));

        }

        return real(path, text ?? '');

      };

      await expect(saveEdit(ws, plan)).rejects.toThrow('locked');
      expect(all()).toEqual(before);

    }

  });

});

describe('a decision', () => {

  const ok: Decision = { outcome: 'Approved', who: 'Mark', on: '2027-01-01', reason: '' };

  it('is in the file and the index, and nothing else changes', async () => {

    const { f, ws, all, read } = open({ 'cc/unassigned/SCR-009-r.md': win('# SCR-009 — R\n\n- **Status:** Question\n\n## Decision\n\nPending: review.\n\n---\n\n## More detail\n\nText\n') }), before = all();
    const plan = await planEdit(ws, 'cc', 'rel', await read('unassigned', 'SCR-009-r.md'), { decision: ok });
    expect([plan.status, plan.from === plan.path]).toEqual([{ was: 'Question', after: 'Approved' }, true]);
    expect(await saveEdit(ws, plan)).toEqual(['cc/unassigned/SCR-009-r.md', 'cc/README.md']);
    expect(all()).toEqual({
      ...before,
      'cc/unassigned/SCR-009-r.md': before['cc/unassigned/SCR-009-r.md']!.replace('Question', 'Approved').replace('Pending: review.', '**Approved**, Mark, 2027-01-01.'),
      'cc/README.md': INDEX.replace('| R | Question | |', '| R | Approved | Mark 2027-01-01 |'),
    });
    expect(f.text('cc/README.md')).not.toBe(INDEX);

  });

  it('can move the request at the same time', async () => {

    const { f, ws, read } = open();
    await saveEdit(ws, await planEdit(ws, 'cc', 'rel', await read('unassigned', 'SCR-007-q.md'), { to: 'closed', decision: { ...ok, outcome: 'Rejected', reason: 'too big' } }));
    expect(f.text('cc/closed/SCR-007-q.md')).toContain(win('- **Status:** Rejected\n'));
    expect(f.text('cc/closed/SCR-007-q.md')).toContain('**Rejected**, Mark, 2027-01-01: too big.');
    expect(f.text('cc/README.md')).toContain(win('| [SCR-003](closed/SCR-003-c.md) | C | Closed | |\n| [SCR-007](closed/SCR-007-q.md) | Q | Rejected | |\n'));

  });

  it('is dated in the Approved column only for an approval, behind earlier ones', () => {

    expect([approvalAfter('', ok), approvalAfter('🟥', ok), approvalAfter('Ann 2026-01-01', ok), approvalAfter('Ann 2026-01-01', { ...ok, outcome: 'Deferred' })]).toEqual(['Mark 2027-01-01', 'Mark 2027-01-01', 'Ann 2026-01-01; Mark 2027-01-01', 'Ann 2026-01-01']);

  });

  it('is not saved over a file that changed', async () => {

    const { f, ws, read } = open(), c = await read('unassigned', 'SCR-007-q.md');
    f.files.set('cc/unassigned/SCR-007-q.md', { data: new TextEncoder().encode('new'), mtime: 1 });
    await expect(planEdit(ws, 'cc', 'rel', c, { decision: ok })).rejects.toThrow('was changed by something else');

  });

});

describe('several decisions together', () => {

  const on = (outcome: Decision['outcome'], reason = ''): Decision => ({ outcome, who: 'Mark', on: '2027-01-01', reason });

  // SCR-007 and SCR-009 link to each other, and SCR-001 links to SCR-007.
  const start = async () => {

    const o = open({ 'cc/unassigned/SCR-009-r.md': win('# SCR-009 — R\n\n- **Status:** Question\n\nAs [7](SCR-007-q.md) says.\n') });
    return { ...o, before: o.all(), edits: [
      { c: await o.read('unassigned', 'SCR-007-q.md'), edit: { to: '3.1.0', decision: on('Approved') } },
      { c: await o.read('2.1.0', 'SCR-001-a.md'), edit: { to: 'unassigned', decision: on('Deferred', 'no time') } },
      { c: await o.read('unassigned', 'SCR-009-r.md'), edit: { to: 'closed', decision: on('Rejected', 'too big') } },
      { c: await o.read('2.1.0', 'SCR-002-b.md'), edit: { to: '2.1.0', decision: on('Approved', 'afterwards') } },
    ] };

  };

  it('give the same files as one after the other', async () => {

    const a = await start(), b = await start();

    for (const { c, edit } of a.edits) {

      await saveEdit(a.ws, await planEdit(a.ws, 'cc', 'rel', await a.read(c.folder, c.file), edit));

    }

    const plan = await planEdits(b.ws, 'cc', 'rel', b.edits);
    expect(b.all()).toEqual(b.before);
    const paths = await saveEdits(b.ws, plan);
    expect(b.all()).toEqual(a.all());
    expect(b.f.text('cc/3.1.0/SCR-007-q.md')).toContain('[one](../unassigned/SCR-001-a.md) [nine](../closed/SCR-009-r.md#x)');
    expect(new Set(paths)).toEqual(new Set([...new Set([...Object.keys(b.before), ...Object.keys(b.all())])].filter((p) => b.before[p] !== b.all()[p])));
    expect(paths.length).toBe(new Set(paths).size);

  });

  it('are all undone when one file cannot be written or removed', async () => {

    for (const [broken, at] of [['write', 'cc/README.md'], ['write', 'cc/closed/SCR-009-r.md'], ['remove', 'cc/unassigned/SCR-007-q.md'], ['remove', 'cc/unassigned/SCR-009-r.md']] as const) {

      const { ws, all, before, edits } = await start(), plan = await planEdits(ws, 'cc', 'rel', edits), real = Workspace.prototype[broken];
      let failed = false;

      ws[broken] = (path: string, text?: string) => {

        if (!failed && path === at) {

          failed = true;
          return Promise.reject(new Error('locked'));

        }

        return real.call(ws, path, text!);

      };

      await expect(saveEdits(ws, plan)).rejects.toThrow('locked');
      expect(all()).toEqual(before);

    }

  });

  it('are not saved when one of the files changed in the meantime', async () => {

    const { ws, edits } = await start();
    const plan = await planEdits(ws, 'cc', 'rel', edits);
    await ws.write('cc/unassigned/SCR-009-r.md', '# SCR-009 — Other\n');
    await expect(planEdits(ws, 'cc', 'rel', edits)).rejects.toThrow('SCR-009-r.md was changed');
    await expect(saveEdits(ws, plan)).rejects.toThrow('SCR-009-r.md was changed');
    expect(await ws.has('cc/3.1.0/SCR-007-q.md')).toBe(false);

  });

});

describe('a decision on a request that has landed', () => {

  it('leaves its status as it is, in the file and the index', async () => {

    const text = win('# SCR-002 — B\n\n- **Status:** Landed (2.1.0)\n'), { f, ws, read } = open({ 'cc/2.1.0/SCR-002-b.md': text });
    await saveEdit(ws, await planEdit(ws, 'cc', 'rel', await read('2.1.0', 'SCR-002-b.md'), { decision: { outcome: 'Approved', who: 'Mark', on: '2027-01-01', reason: '' } }));
    expect(f.text('cc/2.1.0/SCR-002-b.md')).toBe(text + win('\n## Decision\n\n**Approved**, Mark, 2027-01-01.\n'));
    expect(f.text('cc/README.md')).toBe(INDEX.replace('| Landed (2.1.0) | |', '| Landed (2.1.0) | Mark 2027-01-01 |'));

  });

});

describe('what is not approved', () => {

  const why = (status: string, cells?: string) => approvalGap(parseCandidate(`# SCR-001\n\n- **Status:** ${status}\n`, '2.1.0', 'SCR-001-a.md'), cells ? `${HEAD}| [SCR-001](2.1.0/SCR-001-a.md) | A | ${cells} |\n` : '');

  it('goes by the status, and by the table of the index', () => {

    expect([why('Approved', 'Approved | Mark 2026-12-01'), why('Landed (2.1.0)'), why('Approved with changes (x)')]).toEqual(['', '', '']);
    expect([why('Raised; for 3.1.0', 'Approved | Mark'), why('', ''), why('Approved', 'Question | Mark')]).toEqual(['Raised', 'it has no status', 'approved in its file, but “Question” in README.md']);
    expect([why('Approved', 'Approved | '), why('Approved', 'Approved | 🟥')]).toEqual(Array(2).fill('approved, but README.md does not say by whom'));
    expect([why('Approved; changes proposed'), why('Approved', 'Approved | Mark; **Needs Mark**')]).toEqual(Array(2).fill('changed after it was approved'));

  });

});

describe('the text of a request', () => {

  it('is saved with what it changes in the index, and nothing else', async () => {

    const { f, ws, all, read } = open(), c = await read('2.1.0', 'SCR-001-a.md'), before = all();
    const text = c.text.replace('— A', '— A | c').replace('Approved (Mark 2026-12-01).\n  Earlier: Question', 'Raised').replace('things', 'parts');
    expect(cellsAfter(c, text, await ws.read('cc/README.md'))).toEqual({ status: 'Raised' });          // the index has another title
    expect(await saveText(ws, 'cc', c, `${text}\n\n`)).toEqual(['cc/2.1.0/SCR-001-a.md', 'cc/README.md']);
    expect(all()).toEqual({ ...before, 'cc/2.1.0/SCR-001-a.md': win(text), 'cc/README.md': INDEX.replace('b | Approved |', 'b | Raised |') });
    expect(f.text('cc/README.md')).not.toBe(INDEX);

  });

  it('takes the title along when the index has the same one', async () => {

    const { ws, read } = open(), c = await read('unassigned', 'SCR-007-q.md');
    expect(cellsAfter(c, c.text.replace('— Q', '— Q | r'), await ws.read('cc/README.md'))).toEqual({ change: 'Q | r' });
    await saveText(ws, 'cc', c, c.text.replace('— Q', '— Q | r'));
    expect(await ws.read('cc/README.md')).toContain('| [SCR-007](unassigned/SCR-007-q.md) | Q \\| r | Question | |');

  });

  it('is not saved over a change of someone else, or without its number', async () => {

    const { f, ws, all, read } = open(), c = await read('2.1.0', 'SCR-002-b.md');
    expect([textProblem(c, c.text), textProblem(c, 'x\n# SCR-0022 — B'), textProblem(c, '')]).toEqual(['', ...Array(2).fill('The title has to start with “# SCR-002”.')]);
    f.files.set('cc/2.1.0/SCR-002-b.md', { data: new TextEncoder().encode('new'), mtime: 1 });
    const before = all();
    await expect(saveText(ws, 'cc', c, `${c.text}more`)).rejects.toThrow('was changed by something else');
    expect(all()).toEqual(before);

  });

});

describe('a new request', () => {

  const r: NewRequest = { id: 'SCR-010', question: false, title: 'Links | more', folder: 'unassigned', who: 'Ann', on: '2027-01-01', breaking: 'Non-breaking', priority: 'Low', what: 'A list.', why: '', fallback: '', upgrade: '' };

  it('gets the next number, also after one that only the index has', () => {

    expect([nextId(['SCR-002', 'SCR-009'], 'x SCR-041 y'), nextId(['SCR-099'], ''), nextId([], '')]).toEqual(['SCR-042', 'SCR-100', 'SCR-001']);

  });

  it('is a file and a row in the index', async () => {

    const { f, ws, all } = open(), before = all();
    expect(await saveNew(ws, 'cc', r)).toEqual(['cc/unassigned/SCR-010-links-more.md', 'cc/README.md']);
    expect(all()).toEqual({
      ...before,
      'cc/unassigned/SCR-010-links-more.md': expect.stringContaining('# SCR-010 — Links | more\n\n- **Identified:** 2027-01-01, Ann\n'),
      'cc/README.md': INDEX.replace('| R | Question | |\r\n', '| R | Question | |\r\n| [SCR-010](unassigned/SCR-010-links-more.md) | Links \\| more | Proposed |  |\r\n'),
    });
    expect(f.text('cc/README.md')).not.toBe(INDEX);

  });

  it('leaves nothing behind when it cannot be made', async () => {

    const { ws, all } = open(), before = all();
    await expect(saveNew(ws, 'cc', { ...r, id: 'SCR-003' })).rejects.toThrow('SCR-003 is taken in the meantime, by SCR-003-c.md');
    const real = ws.write.bind(ws);
    let failed = false;

    ws.write = (path, text) => {

      if (path === 'cc/README.md' && !failed) {

        failed = true;
        return Promise.reject(new Error('locked'));

      }

      return real(path, text);

    };

    await expect(saveNew(ws, 'cc', r)).rejects.toThrow('locked');
    expect(all()).toEqual(before);

  });

});
