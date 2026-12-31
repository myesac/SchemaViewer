// ----------------------------------------------------------------------------------
//  Name:    last-files.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests remembering which files were checked together.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLast, saveLast, tickedAgain } from '../last-files';

// ── Fixtures ───────────────────────────────────────────────
beforeEach(() => {

  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });

});

afterEach(() => vi.unstubAllGlobals());

// ── Tests ──────────────────────────────────────────────────
describe('last files', () => {

  it('ticks the same files, and what is new in a folder that was ticked completely', () => {

    saveLast('main', ['a/1.json', 'a/2.json', 'b/1.json', 'top.json'], ['a/1.json', 'a/2.json', 'b/1.json', 'b/2.json', 'top.json', 'other.json'], 's.json');
    const last = loadLast('main')!;
    expect(last).toMatchObject({ folders: ['a'], schema: 's.json' });
    expect(tickedAgain(last, ['a/2.json', 'a/3.json', 'a/sub/1.json', 'b/1.json', 'b/3.json', 'top.json', 'new.json'])).toEqual(['a/2.json', 'a/3.json', 'b/1.json', 'top.json']);

  });

  it('keeps folders apart, and copes with nothing or nonsense', () => {

    saveLast('main', ['x.json'], ['x.json'], 's');
    saveLast('other', ['y.json'], ['y.json'], 't');
    expect([loadLast('main')!.files, loadLast('other')!.files, loadLast('gone')]).toEqual([['x.json'], ['y.json'], null]);
    localStorage.setItem('schema-explorer.check-files.v1', '[1');
    expect(loadLast('main')).toBeNull();

  });

});
