// ----------------------------------------------------------------------------------
//  Name:    NewerWork.tsx
//  Author:  Mark Casey
//
//  Purpose: Warns when GitHub has newer commits than the open folder, before files are corrected, and
//           offers to pull them. Shows nothing without a git repository or an access token.
//
//  Exported API:
//   • NewerWork()                  → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownToLine } from 'lucide-react';
import { GitRepo, loadGitSettings } from '../lib/git/git';
import type { Workspace } from '../lib/workspace';

interface Props {
  ws:       Workspace;
  asked:    number;                    // asks again when this changes
  changed:  boolean;                   // files were corrected and not pushed yet
  disabled: boolean;
  onPulled(): void;
}

// ── Component ──────────────────────────────────────────────
export function NewerWork({ ws, asked, changed, disabled, onPulled }: Props) {

  const repo = useMemo(() => new GitRepo(ws.root), [ws]);
  const [state, setState] = useState<'fine' | 'newer' | 'unknown'>('fine');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {

    let gone = false;
    const settings = loadGitSettings();

    if (settings.token) {

      (async () => (await repo.isRepo() && await repo.behind(settings) ? 'newer' : 'fine'))()
        .catch(() => 'unknown' as const).then((s) => gone || setState(s));

    }

    return () => {

      gone = true;

    };

  }, [repo, asked]);

  const pull = async () => {

    setBusy('Pulling…'); setError('');

    try {

      await repo.pull(loadGitSettings(), (t) => setBusy(`Pulling… ${t}`));
      setState('fine'); onPulled();

    } catch (e) {

      setError((e as Error).message);

    }

    setBusy('');

  };

  if (state === 'fine') {

    return null;

  }

  if (state === 'unknown') {

    return <p className="hint">GitHub could not be asked whether there is newer work.</p>;

  }

  return (
    <div className="reg-issue warning newer-work" role="status">
      <AlertTriangle size={14} />
      <span>GitHub has newer commits than this folder. {changed ? 'Put the files back, pull, and correct them again.' : 'Pull them before you correct files, or your changes cannot be pushed.'}{error && <span className="err-text">{error}</span>}</span>
      <button disabled={disabled || !!busy} onClick={pull}><ArrowDownToLine size={14} /> {busy || 'Pull'}</button>
    </div>
  );

}
