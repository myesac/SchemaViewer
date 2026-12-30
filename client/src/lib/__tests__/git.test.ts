// ----------------------------------------------------------------------------------
//  Name:    git.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests git on a folder handle: the fs adapter, commits, changes, history
//           and reading old versions (network operations are not tested here).
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import * as git from 'isomorphic-git';
import { GitRepo, isRepoRoot, repoUrl, type GitSettings } from '../git/git';
import { fakeFolder } from './fake-folder';

const me: GitSettings = { token: '', name: 'Tester', email: 'tester@example.com', root: 'https://github.com/tester/' };

async function repo(files: Record<string, string>) {

  const f = fakeFolder(files);
  const r = new GitRepo(f.root, 'http://unused');
  await git.init({ fs: r.fs, dir: '/', defaultBranch: 'main' });
  return { r, f };

}

// ── Tests ──────────────────────────────────────────────────
describe('folder fs adapter', () => {

  it('reports missing files with ENOENT and lists folders', async () => {

    const { r } = await repo({ 'a/b.json': '{}' });
    await expect(r.fs.promises.stat('/nope')).rejects.toMatchObject({ code: 'ENOENT' });
    expect((await r.fs.promises.readdir('/')).sort()).toEqual(['.git', 'a']);
    expect((await r.fs.promises.stat('/a')).isDirectory()).toBe(true);
    expect(await r.fs.promises.readFile('/a/b.json', 'utf8')).toBe('{}');

  });

});

describe('repository root', () => {

  it('joins the root and a repository name, and keeps full URLs', () => {

    expect(repoUrl('https://github.com/a/', 'adf-schemas.git')).toBe('https://github.com/a/adf-schemas.git');
    expect(repoUrl('https://github.com/a', ' /adf-schemas ')).toBe('https://github.com/a/adf-schemas');
    expect(repoUrl('https://github.com/a/', 'https://github.com/b/c')).toBe('https://github.com/b/c');

  });

  it('accepts only a GitHub address with an owner', () => {

    expect(isRepoRoot('https://github.com/a')).toBe(true);
    expect(['', 'https://github.com/', 'https://example.com/a/', 'https://github.com/a/repo.git'].some(isRepoRoot)).toBe(false);

  });

});

describe('GitRepo', () => {

  it('recognises a repository and its branch', async () => {

    const { r } = await repo({ 'x.json': '1' });
    expect(await r.isRepo()).toBe(true);
    expect(await r.branch()).toBe('main');

  });

  it('lists changes, commits them and tracks history', async () => {

    const { r } = await repo({ 'a.schema.json': '{"type":"string"}', 'b.json': '"x"' });
    expect((await r.changes()).map((c) => c.status)).toEqual(['added', 'added']);

    const first = await r.commit(await r.changes(), 'First', me);
    expect(await r.changes()).toEqual([]);

    await r.fs.promises.writeFile('/a.schema.json', '{"type":"number"}');
    await r.fs.promises.unlink('/b.json');
    expect(await r.changes()).toEqual([{ path: 'a.schema.json', status: 'modified' }, { path: 'b.json', status: 'deleted' }]);

    await r.commit(await r.changes(), 'Second', me);
    const log = await r.history('a.schema.json');
    expect(log.map((c) => c.message)).toEqual(['Second', 'First']);
    expect(await r.readAt(first, 'a.schema.json')).toBe('{"type":"string"}');
    expect(await r.readAt(log[0].oid, 'a.schema.json')).toBe('{"type":"number"}');

  });

  it('needs an author to commit', async () => {

    const { r } = await repo({ 'a.json': '1' });
    await expect(r.commit(await r.changes(), 'x', { ...me, name: '' })).rejects.toThrow(/name and email/);

  });

});
