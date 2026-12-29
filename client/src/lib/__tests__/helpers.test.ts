// ----------------------------------------------------------------------------------
//  Name:    helpers.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests anchor lookup, typed paths and session storage.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findAnchorPath, typedPath } from '../schema-paths';
import { loadSession, saveSession, type Session } from '../session';

// ── In-memory localStorage ────────────────────────────────
function fakeStorage(limit = Infinity) {

  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {

      if (v.length > limit) {

        throw new Error('QuotaExceededError');

      }

      m.set(k, v);

    },
  };

}

afterEach(() => vi.unstubAllGlobals());

// ── Tests ──────────────────────────────────────────────────
describe('schema paths', () => {

  const schema = { $defs: { a: { $anchor: 'addr' }, b: { items: [{ $id: '#first' }] } }, enum: [{ $anchor: 'addr2' }] };

  it('finds anchors and #name ids', () => {

    expect(findAnchorPath(schema, 'addr')).toEqual(['$defs', 'a']);
    expect(findAnchorPath(schema, 'first')).toEqual(['$defs', 'b', 'items', 0]);

  });

  it('ignores enum and const values', () => {

    expect(findAnchorPath(schema, 'addr2')).toBeUndefined();

  });

  it('types array indices as numbers', () => {

    expect(typedPath(schema, ['$defs', 'b', 'items', '0'])).toEqual(['$defs', 'b', 'items', 0]);

  });

});

describe('session', () => {

  it('round-trips and upgrades old library sessions', () => {

    vi.stubGlobal('localStorage', fakeStorage());
    saveSession({ ...loadSession(), doc: { id: 7, name: 'Old' } as never });
    expect(loadSession().doc).toEqual({ name: 'Old', path: undefined });

  });

  it('drops the data when storage is full', () => {

    vi.stubGlobal('localStorage', fakeStorage(5_000));
    const s: Session = { ...loadSession(), dataText: 'x'.repeat(10_000) };
    expect(saveSession(s)).toBe('schema-only');
    expect(loadSession().dataText).toBe('');

  });

});
