// ----------------------------------------------------------------------------------
//  Name:    recent.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the list of files worked on last.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addRecent, loadRecent, saveRecent, type Recent } from '../recent';

const entry = (data: string, at: number, more: Partial<Recent> = {}): Recent => ({ folder: 'main', data, schema: { path: 's.json' }, at, ...more });

describe('addRecent', () => {

  it('puts the newest first and replaces the entry for the same files', () => {

    const list = [entry('a', 1), entry('b', 2)].reduce(addRecent, [] as Recent[]);
    expect(addRecent(list, entry('a', 3)).map((r) => [r.data, r.at])).toEqual([['a', 3], ['b', 2]]);

  });

  it('keeps the same data apart for another schema or folder', () => {

    const released = { released: { schema: 'venue', version: '1.0.0', path: 'v.json' } };
    const all = [entry('a', 1), entry('a', 2, { schema: released }), entry('a', 3, { folder: 'other' })];
    expect(all.reduce(addRecent, [] as Recent[])).toHaveLength(3);

  });

  it('keeps six', () => {

    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => entry(`${n}`, n)).reduce(addRecent, [] as Recent[]).map((r) => r.at)).toEqual([8, 7, 6, 5, 4, 3]);

  });

});

describe('loading and saving', () => {

  afterEach(() => vi.unstubAllGlobals());

  const store = (text: string | null) => {

    const s = { getItem: () => text, setItem: vi.fn(), removeItem: vi.fn() };
    vi.stubGlobal('localStorage', s);
    return s;

  };

  it('leaves out what it cannot use', () => {

    store(JSON.stringify([entry('a', 1), null, { folder: 'x', at: 1 }, 5]));
    expect(loadRecent()).toEqual([entry('a', 1)]);
    store('{broken');
    expect(loadRecent()).toEqual([]);

  });

  it('leaves nothing behind when the list is cleared', () => {

    const s = store(null);
    saveRecent([]);
    expect(s.removeItem).toHaveBeenCalledWith('schema-explorer.recent.v1');

  });

});
