// ----------------------------------------------------------------------------------
//  Name:    git.ts
//  Author:  Mark Casey
//
//  Purpose: Git for the open folder, in the browser (isomorphic-git). Clone, pull,
//           list changes, commit and push, and file history. Network requests go
//           through the server's /git-proxy relay; the library is loaded on first use.
//
//  Exported API:
//   • GitSettings                  → interface
//   • GitChange                    → interface
//   • GitCommit                    → interface
//   • loadGitSettings()            → GitSettings
//   • saveGitSettings()            → void
//   • isRepoRoot()                 → boolean
//   • repoUrl()                    → string
//   • splitRepoUrl()               → { root, repo } | null
//   • GitRepo                      → class
//   • otherBranch()                → Promise<string | null>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { folderFs, withLineEndings, type FolderFs } from './folder-fs';
import { DEFAULT_GIT_ROOT, DEFAULT_REPO, MAIN_BRANCH } from '../config';

// ── Types ──────────────────────────────────────────────────
export interface GitSettings {
  token: string;      // GitHub fine-grained personal access token
  name:  string;      // commit author
  email: string;
  root:  string;      // where the schema repositories live, e.g. https://github.com/owner/
  repo:  string;      // the one offered for cloning, e.g. adf-schemas.git
}

export interface GitChange {
  path:   string;
  status: 'added' | 'modified' | 'deleted';
}

export interface GitCommit {
  oid:     string;
  message: string;
  author:  string;
  date:    Date;
}

type Git = typeof import('isomorphic-git');
type Http = typeof import('isomorphic-git/http/web').default;

// ── Settings (remembered on this computer) ─────────────────
const SETTINGS_KEY = 'schema-explorer.git';
const DEFAULTS: GitSettings = { token: '', name: '', email: '', root: DEFAULT_GIT_ROOT, repo: DEFAULT_REPO };

export function loadGitSettings(): GitSettings {

  try {

    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };

  } catch {

    return { ...DEFAULTS };

  }

}

export function saveGitSettings(s: GitSettings | null): void {

  if (s) {

    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));

  } else {

    localStorage.removeItem(SETTINGS_KEY);

  }

}

// ── Repository addresses ───────────────────────────────────
// The relay only forwards to github.com, so the root must be there.
export function isRepoRoot(root: string): boolean {

  return /^https:\/\/github\.com\/[^/\s?#]+\/?$/.test(root.trim());

}

//
// The full address of a repository.
// @param root - the repository root from the settings
// @param repo - a name under the root ("adf-schemas.git"), or a full URL, which is used as it is
//
export function repoUrl(root: string, repo: string): string {

  const name = repo.trim();
  return /^https?:\/\//i.test(name) ? name : `${root.trim().replace(/\/+$/, '')}/${name.replace(/^\/+/, '')}`;

}

//
// The two parts of a repository's address; null if it is not one on github.com.
//
export function splitRepoUrl(url: string): Pick<GitSettings, 'root' | 'repo'> | null {

  const m = /^(https:\/\/github\.com\/[^/\s?#]+\/)([^/\s?#]+)\/?$/.exec(url.trim());
  return m && { root: m[1], repo: m[2] };

}

// ── Library loading ────────────────────────────────────────
let loaded: Promise<{ git: Git; http: Http }> | null = null;

// isomorphic-git expects Node's Buffer; the browser gets a polyfill first.
function lib(): Promise<{ git: Git; http: Http }> {

  loaded ??= (async () => {

    const { Buffer } = await import('buffer');
    (globalThis as { Buffer?: unknown }).Buffer ??= Buffer;
    const [git, http] = await Promise.all([import('isomorphic-git'), import('isomorphic-git/http/web')]);
    return { git, http: http.default };

  })();

  return loaded;

}

// Friendlier messages for the errors people actually hit.
function explain(e: unknown): Error {

  const err = e as Error & { code?: string; data?: { statusCode?: number } };
  const status = err.data?.statusCode;

  if (err.code === 'HttpError' && (status === 401 || status === 403)) {

    return new Error('GitHub refused the access token. Check it in Git settings: it needs Contents read and write access to this repository.');

  }

  if (err.code === 'HttpError' && status === 404) {

    return new Error('Repository not found. Check the URL, and that the token can access it.');

  }

  if (err.code === 'PushRejectedError') {

    return new Error('GitHub has commits you do not have yet. Pull first, then push again.');

  }

  if (err.code === 'FastForwardError' || err.code === 'MergeNotSupportedError' || err.code === 'MergeConflictError') {

    return new Error('Both GitHub and this folder have new commits, and they cannot be combined automatically here. Resolve it with git on your computer.');

  }

  if (err.code === 'CheckoutConflictError') {

    return new Error('Pulling would overwrite files you have changed. Commit or discard those changes first.');

  }

  return err instanceof Error ? err : new Error(String(e));

}

// ── Repository ─────────────────────────────────────────────
export class GitRepo {
  readonly fs: FolderFs;

  private readonly files: FolderFs;          // to compare and commit files

  private readonly corsProxy: string;

  //
  // @param root      - the open folder
  // @param corsProxy - relay URL; defaults to this server's /git-proxy
  //
  constructor(root: FileSystemDirectoryHandle, corsProxy = `${location.origin}/git-proxy`) {

    this.fs = folderFs(root);
    this.files = withLineEndings(this.fs);
    this.corsProxy = corsProxy;

  }

  private auth(s: GitSettings) {

    return () => (s.token ? { username: 'x-access-token', password: s.token } : { cancel: true });

  }

  private author(s: GitSettings) {

    if (!s.name.trim() || !s.email.trim()) {

      throw new Error('Set your name and email in Git settings before committing.');

    }

    return { name: s.name.trim(), email: s.email.trim() };

  }

  async isRepo(): Promise<boolean> {

    try {

      await this.fs.promises.stat('/.git/HEAD');
      return true;

    } catch {

      return false;

    }

  }

  async isEmpty(): Promise<boolean> {

    return (await this.fs.promises.readdir('/')).length === 0;

  }

  async branch(): Promise<string | undefined> {

    const { git } = await lib();
    return (await git.currentBranch({ fs: this.fs, dir: '/' })) ?? undefined;

  }

  async remoteUrl(): Promise<string | undefined> {

    const { git } = await lib();
    return (await git.listRemotes({ fs: this.fs, dir: '/' })).find((r) => r.remote === 'origin')?.url;

  }

  //
  // Clones a GitHub repository into the (empty) folder.
  //
  async clone(url: string, s: GitSettings, onProgress?: (text: string) => void): Promise<void> {

    const { git, http } = await lib();

    if (!/^https:\/\/github\.com\/[^/]+\/[^/]+?(\.git)?\/?$/.test(url.trim())) {

      throw new Error('Use an HTTPS GitHub URL, e.g. https://github.com/owner/repo');

    }

    if (!await this.isEmpty()) {

      throw new Error('The folder is not empty. Open an empty folder to clone into.');

    }

    try {

      await git.clone({ fs: this.fs, http, dir: '/', url: url.trim().replace(/\/$/, ''), corsProxy: this.corsProxy, singleBranch: true,
        onAuth: this.auth(s), onProgress: (p) => onProgress?.(`${p.phase}${p.total ? ` ${Math.round((p.loaded / p.total) * 100)}%` : ''}`) });

    } catch (e) {

      throw explain(e);

    }

  }

  //
  // Fetches from GitHub and fast-forwards the current branch.
  //
  async pull(s: GitSettings, onProgress?: (text: string) => void): Promise<void> {

    const { git, http } = await lib();

    try {

      await git.pull({ fs: this.files, http, dir: '/', corsProxy: this.corsProxy, singleBranch: true, fastForwardOnly: true,
        author: s.name && s.email ? this.author(s) : { name: 'Viasat Schema Hub', email: 'schema-explorer@localhost' },
        onAuth: this.auth(s), onProgress: (p) => onProgress?.(p.phase) });

    } catch (e) {

      throw explain(e);

    }

  }

  //
  // Whether GitHub has commits in this branch that are not here. Only asks; nothing is fetched.
  //
  async behind(s: GitSettings): Promise<boolean> {

    const { git, http } = await lib();
    const url = await this.remoteUrl(), branch = await this.branch();

    if (!url || !branch) {

      return false;

    }

    try {

      const refs = await git.listServerRefs({ http, corsProxy: this.corsProxy, url, prefix: `refs/heads/${branch}`, protocolVersion: 1, onAuth: this.auth(s) });
      return !await this.has(refs.find((r) => r.ref === `refs/heads/${branch}`)?.oid);

    } catch (e) {

      throw explain(e);

    }

  }

  // Whether a commit is part of the current branch here. A branch that is not on GitHub yet has none.
  async has(oid: string | undefined): Promise<boolean> {

    const { git } = await lib();
    const head = await git.resolveRef({ fs: this.fs, dir: '/', ref: 'HEAD' }).catch(() => undefined);

    if (!oid || oid === head) {

      return true;

    }

    return !!head && git.isDescendent({ fs: this.fs, dir: '/', oid: head, ancestor: oid, depth: -1 }).catch(() => false);

  }

  //
  // Call this before a commit that will be pushed: on top of an older version it could not be pushed,
  // nor combined with what is on GitHub.
  // @throws when GitHub has newer commits
  //
  async needLatest(s: GitSettings): Promise<void> {

    if (await this.behind(s)) {

      throw new Error('GitHub has newer commits, so nothing was committed or pushed. Pull them first.');

    }

  }

  //
  // Files that differ from the last commit.
  // @param paths - look only at these files
  //
  async changes(paths?: string[]): Promise<GitChange[]> {

    const { git } = await lib();
    const rows = await git.statusMatrix({ fs: this.files, dir: '/', ...(paths ? { filepaths: paths } : {}) });
    const out: GitChange[] = [];

    for (const [path, head, work] of rows) {

      if (head === 0 && work === 2) {

        out.push({ path, status: 'added' });

      } else if (head === 1 && work === 0) {

        out.push({ path, status: 'deleted' });

      } else if (head === 1 && work === 2) {

        out.push({ path, status: 'modified' });

      }

    }

    return out;

  }

  //
  // Whether a file is on GitHub as it is here, as far as this computer knows from the last push or pull.
  // @returns undefined when the branch is not on GitHub
  //
  async isSent(path: string): Promise<boolean | undefined> {

    const { git } = await lib(), branch = await this.branch();
    const there = branch && await git.resolveRef({ fs: this.fs, dir: '/', ref: `refs/remotes/origin/${branch}` }).catch(() => undefined);

    if (!there) {

      return undefined;

    }

    const at = async (oid: string) => (await git.readBlob({ fs: this.fs, dir: '/', oid, filepath: path }).catch(() => null))?.oid;
    const mine = await at(await git.resolveRef({ fs: this.fs, dir: '/', ref: 'HEAD' }));
    return !!mine && mine === await at(there) && !(await this.changes([path])).length;

  }

  //
  // Commits the given files. Returns the new commit id.
  //
  async commit(changes: GitChange[], message: string, s: GitSettings): Promise<string> {

    const { git } = await lib();
    const author = this.author(s);

    for (const c of changes) {

      if (c.status === 'deleted') {

        await git.remove({ fs: this.fs, dir: '/', filepath: c.path });

      } else {

        await git.add({ fs: this.files, dir: '/', filepath: c.path });

      }

    }

    return git.commit({ fs: this.fs, dir: '/', message, author });

  }

  async push(s: GitSettings, onProgress?: (text: string) => void): Promise<void> {

    const { git, http } = await lib();

    try {

      const r = await git.push({ fs: this.fs, http, dir: '/', corsProxy: this.corsProxy, onAuth: this.auth(s), onProgress: (p) => onProgress?.(p.phase) });

      if (!r.ok) {

        throw new Error(r.error ?? 'Push failed');

      }

    } catch (e) {

      throw explain(e);

    }

  }

  //
  // Commits that changed a file, newest first.
  //
  async history(filepath: string, depth = 50): Promise<GitCommit[]> {

    const { git } = await lib();

    try {

      const log = await git.log({ fs: this.fs, dir: '/', filepath, depth });
      return log.map((c) => ({ oid: c.oid, message: c.commit.message.trim(), author: c.commit.author.name, date: new Date(c.commit.author.timestamp * 1000) }));

    } catch (e) {

      if ((e as { code?: string }).code === 'NotFoundError') {

        return [];

      }

      throw e;

    }

  }

  //
  // A file's text as it was in a commit.
  //
  async readAt(oid: string, filepath: string): Promise<string> {

    const { git } = await lib();
    const { blob } = await git.readBlob({ fs: this.fs, dir: '/', oid, filepath });
    return new TextDecoder().decode(blob);

  }
}

//
// The branch the files are on when it is not the main one: its name, '' = on none. Null when it is, or
// when there is no git.
//
export async function otherBranch(repo: GitRepo): Promise<string | null> {

  const on = await repo.isRepo() ? await repo.branch() ?? '' : MAIN_BRANCH;
  return on === MAIN_BRANCH ? null : on;

}
