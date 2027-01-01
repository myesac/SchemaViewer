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

const me: GitSettings = { token: '', name: 'Tester', email: 'tester@example.com', root: 'https://github.com/tester/', repo: 'adf-schemas.git' };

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

  it('commits only the lines that changed in a file with Windows line endings', async () => {

    const { r, f } = await repo({ 'a.md': 'one\ntwo\n' });
    await r.commit(await r.changes(), 'First', me);
    const config = f.text('.git/config');
    const write = (text: string) => f.files.set('a.md', { data: new TextEncoder().encode(text), mtime: Date.now() });

    write('one\r\ntwo\r\n');
    expect(await r.changes()).toEqual([]);

    write('one\r\n2\r\n');
    expect(await r.changes()).toEqual([{ path: 'a.md', status: 'modified' }]);
    expect(await r.readAt(await r.commit(await r.changes(['a.md']), 'Second', me), 'a.md')).toBe('one\n2\n');
    expect([f.text('a.md'), f.text('.git/config')]).toEqual(['one\r\n2\r\n', config]);

  });

  it('leaves the line endings alone when the repository says so', async () => {

    const { r, f } = await repo({ 'a.md': 'one\n' });
    await git.setConfig({ fs: r.fs, dir: '/', path: 'core.autocrlf', value: false });
    await r.commit(await r.changes(), 'First', me);
    f.files.set('a.md', { data: new TextEncoder().encode('one\r\n'), mtime: Date.now() });
    expect(await r.changes()).toEqual([{ path: 'a.md', status: 'modified' }]);

  });

  it('knows whether a commit from GitHub is here already', async () => {

    const { r, f } = await repo({ 'a.json': '1' });

    const save = async (text: string) => {

      f.files.set('a.json', { data: new TextEncoder().encode(text), mtime: Date.now() });
      return r.commit([{ path: 'a.json', status: 'modified' }], text, me);

    };

    const first = await save('1'), second = await save('22');
    expect([await r.has(second), await r.has(first), await r.has(undefined)]).toEqual([true, true, true]);
    expect(await r.has('0123456789012345678901234567890123456789')).toBe(false);
    await git.checkout({ fs: r.fs, dir: '/', ref: first });
    expect(await r.has(second)).toBe(false);

  });

  it('knows whether a file is on GitHub as it is here', async () => {

    const { r } = await repo({ 'a.json': '1', 'b.json': '1' });
    const first = await r.commit(await r.changes(), 'First', me);
    expect(await r.isSent('a.json')).toBeUndefined();

    await git.writeRef({ fs: r.fs, dir: '/', ref: 'refs/remotes/origin/main', value: first });
    expect([await r.isSent('a.json'), await r.isSent('new.json')]).toEqual([true, false]);

    // Changed, then committed, but not pushed. The other file stays as it is there.
    await r.fs.promises.writeFile('/a.json', '22');
    expect(await r.isSent('a.json')).toBe(false);
    await r.commit(await r.changes(), 'Second', me);
    expect([await r.isSent('a.json'), await r.isSent('b.json')]).toEqual([false, true]);

  });

  it('needs an author to commit', async () => {

    const { r } = await repo({ 'a.json': '1' });
    await expect(r.commit(await r.changes(), 'x', { ...me, name: '' })).rejects.toThrow(/name and email/);

  });

});
