// ----------------------------------------------------------------------------------
//  Name:    app-version.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the version of the app, and when a newer one is offered.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { afterEach, describe, expect, it, vi } from 'vitest';
import lock from '../../../../package-lock.json';
import { BUILD, buildText, isOther, latestBuild, lostOnReload, readBuild, versionText, type BuildInfo } from '../app-version';

// ── Fixtures ───────────────────────────────────────────────
const build: BuildInfo = { version: '1.2.0', commit: 'abc1234', changed: false, built: '2027-01-01T18:40:12.000Z' };
const answer = (body: string, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

afterEach(() => vi.unstubAllGlobals());

// ── Tests ──────────────────────────────────────────────────
describe('the version', () => {

  it('is a version number, the same in both files of npm', () => {

    expect(BUILD.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect([lock.version, lock.packages[''].version]).toEqual([BUILD.version, BUILD.version]);

  });

  it('says when and from what it was built', () => {

    expect(buildText(build)).toMatch(/^Built .*2027.* from abc1234$/);
    expect(versionText(build)).toBe('Viasat Schema Hub 1.2.0 (built 2027-01-01 18:40 UTC from abc1234)');
    expect(versionText({ ...build, changed: true })).toContain('from abc1234 with changes)');
    expect(versionText({ ...build, commit: '' })).toBe('Viasat Schema Hub 1.2.0 (built 2027-01-01 18:40 UTC)');

  });

});

describe('another version', () => {

  it('is one with another number or commit, and not the same commit built again', () => {

    const later = '2027-01-02T00:00:00.000Z';
    expect(isOther(build, { ...build, built: later })).toBe(false);
    expect(isOther(build, { ...build, version: '1.3.0' })).toBe(true);
    expect(isOther(build, { ...build, commit: 'def5678' })).toBe(true);

  });

  it('goes by the time when the commit does not tell', () => {

    const later = '2027-01-02T00:00:00.000Z', bare = { ...build, commit: '' }, changed = { ...build, changed: true };
    expect([isOther(bare, bare), isOther(bare, { ...bare, built: later }), isOther(changed, { ...changed, built: later })]).toEqual([false, true, true]);

  });

  it('is read from the server, and nothing is said when that does not work', async () => {

    answer(JSON.stringify(build));
    expect(await latestBuild()).toEqual(build);
    answer('<!doctype html><title>the start page</title>');
    expect(await latestBuild()).toBeNull();
    answer('', 502);
    expect(await latestBuild()).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    expect(await latestBuild()).toBeNull();
    expect([readBuild(null), readBuild([]), readBuild({ version: 1 })]).toEqual([null, null, null]);

  });

});

describe('what a reload loses', () => {

  it('is nothing when the open files could be kept', () => {

    expect(lostOnReload({ saved: 'ok', dirty: { schema: true, data: true }, request: false, decisions: 0 })).toEqual([]);

  });

  it('is what is only in this tab', () => {

    const dirty = { schema: true, data: true };
    expect(lostOnReload({ saved: 'schema-only', dirty, request: true, decisions: 2 })).toEqual(['your changes to the data', 'the change request you started', 'the decisions you filled in for the review']);
    expect(lostOnReload({ saved: 'failed', dirty, request: false, decisions: 0 })).toHaveLength(2);

  });

});
