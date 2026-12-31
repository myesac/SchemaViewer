// ----------------------------------------------------------------------------------
//  Name:    CommitBox.tsx
//  Author:  Mark Casey
//
//  Purpose: Offers to commit and push files that were just saved in the registry
//           folder or by correcting several files. Nothing is sent until the user presses the button.
//
//  Exported API:
//   • CommitBox()                  → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpFromLine, CircleCheck } from 'lucide-react';
import { GitSettingsDialog } from './GitPanel';
import { GitRepo, loadGitSettings, saveGitSettings } from '../lib/git/git';
import type { Workspace } from '../lib/workspace';

// ── Component ──────────────────────────────────────────────
//
// @param paths     - the files to commit; other changes in the folder are left alone
// @param suggested - the commit message to start with
// @param quiet     - shows nothing when the folder is not a git repository
// @param wait      - something else is busy with the files
//
export function CommitBox({ ws, paths, suggested, quiet, wait, onPushed }: { ws: Workspace; paths: string[]; suggested: string; quiet?: boolean; wait?: boolean; onPushed?(): void }) {

  const repo = useMemo(() => new GitRepo(ws.root), [ws]);
  const [target, setTarget] = useState<string | null>();        // undefined while checking, null = not a git folder
  const [message, setMessage] = useState(suggested);
  const [settings, setSettings] = useState(loadGitSettings);
  const [editSettings, setEditSettings] = useState(false);
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {

    setMessage(suggested); setDone(false); setError('');

  }, [suggested, paths]);

  useEffect(() => {

    (async () => (await repo.isRepo() ? `${(await repo.remoteUrl()) ?? 'GitHub'} · ${await repo.branch()}` : null))().then(setTarget, () => setTarget(null));

  }, [repo]);

  const send = async (s = settings) => {

    if (!s.token || !s.name || !s.email) {

      setEditSettings(true); return;

    }

    setBusy('Asking GitHub…'); setError('');
    let committed = false;

    try {

      await repo.needLatest(s);
      const changes = await repo.changes(paths);

      if (changes.length) {

        setBusy('Committing…');
        await repo.commit(changes, message.trim(), s);

      }

      committed = true;
      setBusy('Pushing…');
      await repo.push(s, (t) => setBusy(`Pushing… ${t}`));
      setDone(true); onPushed?.();

    } catch (e) {

      setError(`${committed ? 'The commit is saved on your computer, but was not pushed. ' : ''}${(e as Error).message}`);

    } finally {

      setBusy('');

    }

  };

  if (target === undefined) {

    return null;

  }

  if (target === null) {

    return quiet ? null : <p className="hint">“{ws.name}” is not a git repository, so there is nothing to push.</p>;

  }

  if (done) {

    return <p className="done-line"><CircleCheck size={15} /> Pushed to {target}</p>;

  }

  return (
    <div className="commit-box">
      <label>Commit message<input value={message} onChange={(e) => setMessage(e.target.value)} disabled={!!busy} /></label>
      <button type="button" className="primary" disabled={!!busy || wait || !message.trim()} onClick={() => send()}><ArrowUpFromLine size={14} /> {busy || 'Commit & push'}</button>
      <p className="hint">Sends {paths.length > 3 ? `${paths.length} files` : paths.join(' and ')} to {target}. Until then the change is only on your computer.</p>
      {error && <div className="err-text">{error}</div>}
      {editSettings && <GitSettingsDialog initial={settings} onClose={() => setEditSettings(false)}
        onSave={(s) => {

          saveGitSettings(s); setSettings(s); setEditSettings(false); send(s);

        }}
        onForget={() => {

          const kept = { ...settings, token: '' };
          saveGitSettings(kept); setSettings(kept); setEditSettings(false);

        }} />}
    </div>
  );

}
