// ----------------------------------------------------------------------------------
//  Name:    GitPanel.tsx
//  Author:  Mark Casey
//
//  Purpose: Sidebar Git tab for the open folder: clone into an empty folder, pull,
//           commit and push changed files, and the history of the open schema with
//           compare and restore. Also the Git settings dialog (repository root,
//           token and author).
//
//  Exported API:
//   • GitPanel()                   → function
//   • GitSettingsDialog()          → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, GitBranch, GitCommitHorizontal, GitCompare, History, RefreshCw, RotateCcw, Settings } from 'lucide-react';
import { Modal } from './Dialogs';
import { GitRepo, isRepoRoot, loadGitSettings, repoUrl, saveGitSettings, type GitChange, type GitCommit, type GitSettings } from '../lib/git/git';
import type { Workspace } from '../lib/workspace';
import { DEFAULT_REPO } from '../lib/config';

// ── Types ──────────────────────────────────────────────────
interface Props {
  workspace:   Workspace | null;
  ready:       boolean;              // folder open and access granted
  docPath?:    string;               // the schema open in the editor
  unsaved:     boolean;              // editor has changes not written to disk
  onSave(): Promise<void>;
  onFolderChanged(): Promise<void>;  // files on disk changed (clone, pull)
  onCompare(commit: GitCommit, text: string): void;
  onRestore(commit: GitCommit, text: string): void;
  notify(text: string, kind?: 'ok' | 'err'): void;
}

const STATUS_MARK = { added: 'A', modified: 'M', deleted: 'D' } as const;

// ── Panel ──────────────────────────────────────────────────
export function GitPanel(p: Props) {

  const repo = useMemo(() => (p.workspace ? new GitRepo(p.workspace.root) : null), [p.workspace]);
  const [settings, setSettings] = useState<GitSettings>(loadGitSettings);
  const [editSettings, setEditSettings] = useState(false);
  const [state, setState] = useState<{ isRepo: boolean; empty: boolean; branch?: string; remote?: string } | null>(null);
  const [changes, setChanges] = useState<GitChange[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [cloneName, setCloneName] = useState(settings.repo);
  const [history, setHistory] = useState<GitCommit[]>([]);

  const { ready, docPath, notify } = p;

  const refresh = useCallback(async () => {

    if (!repo || !ready) {

      setState(null); return;

    }

    try {

      const isRepo = await repo.isRepo();

      if (!isRepo) {

        setState({ isRepo, empty: await repo.isEmpty() }); setChanges([]); setHistory([]); return;

      }

      const [branch, remote, list] = await Promise.all([repo.branch(), repo.remoteUrl(), repo.changes()]);
      setState({ isRepo, empty: false, branch, remote });
      setChanges(list);
      setPicked(new Set(list.map((c) => c.path)));
      setHistory(docPath ? await repo.history(docPath) : []);

    } catch (e) {

      notify((e as Error).message, 'err');

    }

  }, [repo, ready, docPath, notify]);

  useEffect(() => {

    refresh();

  }, [refresh]);

  // Runs a git action with a busy label, reporting errors.
  const run = async (label: string, fn: () => Promise<void>) => {

    setBusy(label);

    try {

      await fn();

    } catch (e) {

      p.notify((e as Error).message, 'err');

    } finally {

      setBusy(null);
      await refresh();

    }

  };

  const needToken = () => {

    if (!settings.token) {

      setEditSettings(true);
      return true;

    }

    return false;

  };

  const settingsDialog = editSettings && (
    <GitSettingsDialog initial={settings} onClose={() => setEditSettings(false)}
      onSave={(s) => {

        saveGitSettings(s); setSettings(s); setEditSettings(false);

      }}
      onForget={() => {

        const kept = { token: '', name: '', email: '', root: settings.root, repo: settings.repo };
        saveGitSettings(kept); setSettings(kept); setEditSettings(false);

      }} />
  );

  const head = (
    <div className="files-head">
      <GitBranch size={14} />
      <strong title={state?.remote}>{state?.isRepo ? state.branch ?? '(no branch)' : 'Git'}</strong>
      <div className="spacer" />
      <button className="icon" title="Refresh" aria-label="Refresh git status" onClick={refresh}><RefreshCw size={14} /></button>
      <button className="icon" title="Git settings (repository root, token, name, email)" aria-label="Git settings" onClick={() => setEditSettings(true)}><Settings size={14} /></button>
    </div>
  );

  if (!p.workspace || !p.ready) {

    return <div className="git-panel">{head}<div className="empty">Open a folder (Files tab) to use git with it.</div>{settingsDialog}</div>;

  }

  if (!state) {

    return <div className="git-panel">{head}<div className="empty">Reading the folder…</div>{settingsDialog}</div>;

  }

  if (!state.isRepo) {

    return (
      <div className="git-panel">
        {head}
        {state.empty
          ? (
            <form className="git-section form" onSubmit={(e) => {

              e.preventDefault();

              if (!needToken()) {

                run('Cloning…', async () => {

                  await repo!.clone(repoUrl(settings.root, cloneName), settings, (t) => setBusy(`Cloning… ${t}`));
                  await p.onFolderChanged();
                  p.notify('Repository cloned');

                });

              }

            }}>
              <p className="hint">This folder is empty. Clone a GitHub repository into it:</p>
              <label>Repository name or full URL<input value={cloneName} onChange={(e) => setCloneName(e.target.value)} placeholder={DEFAULT_REPO} /></label>
              <p className="hint clone-url">{repoUrl(settings.root, cloneName)} <button type="button" className="small" onClick={() => setEditSettings(true)}>Change root…</button></p>
              <div className="actions"><button className="primary" disabled={!cloneName.trim() || !!busy}>{busy ?? 'Clone'}</button></div>
            </form>
          )
          : <div className="empty">This folder is not a git repository. To use git here, open an empty folder and clone a repository into it, or open a folder that is already a clone.</div>}
        {settingsDialog}
      </div>
    );

  }

  const chosen = changes.filter((c) => picked.has(c.path));

  const commitAndPush = (push: boolean) => run(push ? 'Pushing…' : 'Committing…', async () => {

    if (push && needToken()) {

      return;

    }

    if (push) {

      await repo!.needLatest(settings);

    }

    if (chosen.length) {

      await repo!.commit(chosen, message.trim(), settings);
      setMessage('');

    }

    if (push) {

      await repo!.push(settings, (t) => setBusy(`Pushing… ${t}`));

    }

    p.notify(push ? 'Pushed to GitHub' : 'Committed');

  });

  return (
    <div className="git-panel">
      {head}
      {state.remote && <div className="git-remote" title={state.remote}>{state.remote.replace(/^https:\/\/github\.com\//, '')}</div>}

      <div className="git-actions">
        <button disabled={!!busy} onClick={() => !needToken() && run('Pulling…', async () => {

          await repo!.pull(settings, (t) => setBusy(`Pulling… ${t}`));
          await p.onFolderChanged();
          p.notify('Up to date with GitHub');

        })}><ArrowDownToLine size={14} /> Pull</button>
        <button disabled={!!busy} onClick={() => commitAndPush(true)} title="Push commits to GitHub (commits the selected changes first, if any)"><ArrowUpFromLine size={14} /> Push</button>
        {busy && <span className="git-busy" aria-live="polite">{busy}</span>}
      </div>

      <div className="files-list">
        <h3>Changes <span>{changes.length}</span></h3>
        {p.unsaved && (
          <div className="git-note">The editor has unsaved changes, which are not included. <button className="small" onClick={() => p.onSave().then(refresh)}>Save now</button></div>
        )}
        {changes.length === 0
          ? <div className="files-none">No changes since the last commit</div>
          : (
            <ul>
              {changes.map((c) => (
                <li key={c.path}>
                  <label className="git-change">
                    <input type="checkbox" checked={picked.has(c.path)} onChange={(e) => {

                      const next = new Set(picked); e.target.checked ? next.add(c.path) : next.delete(c.path); setPicked(next);

                    }} />
                    <span className={`git-status ${c.status}`} title={c.status}>{STATUS_MARK[c.status]}</span>
                    <span className="file-name">{c.path}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        {changes.length > 0 && (
          <div className="git-commit">
            <textarea rows={2} placeholder="Commit message" value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Commit message" />
            <div className="git-actions">
              <button className="primary" disabled={!!busy || !chosen.length || !message.trim()} onClick={() => commitAndPush(true)}>
                <ArrowUpFromLine size={14} /> Commit &amp; push
              </button>
              <button disabled={!!busy || !chosen.length || !message.trim()} onClick={() => commitAndPush(false)}><GitCommitHorizontal size={14} /> Commit</button>
            </div>
          </div>
        )}

        <h3><History size={12} /> History {p.docPath && <span>{p.docPath.split('/').pop()}</span>}</h3>
        {!p.docPath && <div className="files-none">Open a schema from the folder to see its history</div>}
        {p.docPath && history.length === 0 && <div className="files-none">No commits for this file yet</div>}
        <ul>
          {history.map((c) => (
            <li key={c.oid} className="git-log">
              <div className="git-log-text">
                <span className="git-log-msg" title={c.message}>{c.message.split('\n')[0]}</span>
                <span className="git-log-meta">{c.author} · {c.date.toLocaleString()} · <code>{c.oid.slice(0, 7)}</code></span>
              </div>
              <button className="icon" title="Compare this version with the editor" aria-label={`Compare ${c.oid.slice(0, 7)} with the editor`}
                onClick={() => repo!.readAt(c.oid, p.docPath!).then((t) => p.onCompare(c, t), (e) => p.notify(e.message, 'err'))}><GitCompare size={14} /></button>
              <button className="icon" title="Load this version into the editor" aria-label={`Restore ${c.oid.slice(0, 7)}`}
                onClick={() => repo!.readAt(c.oid, p.docPath!).then((t) => p.onRestore(c, t), (e) => p.notify(e.message, 'err'))}><RotateCcw size={14} /></button>
            </li>
          ))}
        </ul>
      </div>
      {settingsDialog}
    </div>
  );

}

// ── Settings ───────────────────────────────────────────────
export function GitSettingsDialog({ initial, onSave, onForget, onClose }: {
  initial: GitSettings; onSave(s: GitSettings): void; onForget(): void; onClose(): void;
}) {

  const [s, setS] = useState(initial);
  const rootOk = isRepoRoot(s.root);
  const set = (k: keyof GitSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: e.target.value });

  return (
    <Modal title="Git settings" onClose={onClose}>
      <form className="form" onSubmit={(e) => {

        e.preventDefault();

        if (rootOk) {

          onSave({ token: s.token.trim(), name: s.name.trim(), email: s.email.trim(), root: `${s.root.trim().replace(/\/+$/, '')}/`, repo: s.repo });

        }

      }}>
        <label>Repository root<input value={s.root} onChange={set('root')} spellCheck={false} aria-invalid={!rootOk} placeholder="https://github.com/owner/" /></label>
        {rootOk
          ? <p className="hint">The part of the address before the repository name, e.g. before <code>{DEFAULT_REPO}</code>.</p>
          : <div className="err-text">Use a GitHub address with an owner, e.g. https://github.com/owner/</div>}
        <label>GitHub access token<input type="password" autoComplete="off" value={s.token} onChange={set('token')} autoFocus placeholder="github_pat_…" /></label>
        <p className="hint">
          Create a fine-grained personal access token on GitHub (Settings → Developer settings) with <strong>Contents: read and write</strong> for
          the repositories you use. It is remembered in this browser on this computer, and sent only to GitHub, through this app's server.
        </p>
        <label>Your name (for commits)<input value={s.name} onChange={set('name')} autoComplete="name" /></label>
        <label>Your email (for commits)<input type="email" value={s.email} onChange={set('email')} autoComplete="email" /></label>
        <div className="actions">
          {initial.token && <button type="button" className="danger" onClick={onForget}>Forget token</button>}
          <div className="spacer" />
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!rootOk}>Save</button>
        </div>
      </form>
    </Modal>
  );

}
