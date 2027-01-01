// ----------------------------------------------------------------------------------
//  Name:    SettingsDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: The settings window: every folder the app uses, with what was found in it, and the
//           address of the git repository. A change is used and remembered at once. The version of the
//           app is at the bottom.
//
//  Exported API:
//   • SettingsDialog()             → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, FolderOpen } from 'lucide-react';
import type { PlacesState } from '../hooks/use-places';
import type { RegistryState } from '../hooks/use-registry';
import type { SchemaFolder } from '../hooks/use-schema-folder';
import { loadGitSettings, repoUrl, saveGitSettings, splitRepoUrl } from '../lib/git/git';
import { joinPath, lookAtPlaces, type Found, type PlaceKey } from '../lib/places';
import { count } from '../lib/text';
import type { Workspace } from '../lib/workspace';
import { VersionLine } from './AppVersion';
import { Modal } from './Dialogs';

// ── Types ──────────────────────────────────────────────────
interface Props {
  root:          RegistryState;           // the root folder is the one the registry is in
  suggest:       Workspace | null;        // the open folder, when it can be the root folder
  registryDirty: boolean;                 // the registry has unsaved changes, so it has to stay where it is
  data:          { label: string; files: number; needsAccess: boolean; onChoose(): void; onReconnect(): void };
  schemas:       SchemaFolder;
  places:        PlacesState;
  onChooseRoot(): void;
  attempt(action: () => unknown): Promise<boolean>;
  onClose(): void;
}

interface RowProps {
  name:      string;
  what:      string;
  where:     string;                      // '' = not chosen
  note:      string;                      // what was found there
  ok:        boolean;
  disabled?: boolean;
  more?:     ReactNode;
  onChoose(): void;
}

// ── Constants ──────────────────────────────────────────────
const INSIDE: [PlaceKey, string, string][] = [
  ['candidates', 'Change candidates', 'The SCR files, in a folder for each version.'],
  ['released', 'Released schemas', 'A folder for each version. The candidates are checked against these.'],
  ['registry', 'Registry', 'The folder with catalog.json.'],
];

// ── Component ──────────────────────────────────────────────
export function SettingsDialog({ root, suggest, registryDirty, data, schemas, places, onChooseRoot, attempt, onClose }: Props) {

  const { ws, ready, needsAccess, file } = root;
  const base = file?.root ?? '';
  const [found, setFound] = useState<Record<PlaceKey, Found | null> | null>(null);
  const here = ws && ready ? ws : null;

  useEffect(() => {

    let gone = false;

    if (here) {

      lookAtPlaces(here, base, places.places).then((f) => gone || setFound(f), () => gone || setFound(null));

    }

    return () => {

      gone = true;

    };

  }, [here, base, places.places]);

  return (
    <Modal title="Folders and repository" onClose={onClose} wide>
      <div className="settings">
        <p className="hint">A change is used at once, and remembered in this browser. Your files are not moved.</p>
        <Row name="Root" what="The folder with the repository, usually adf-schemas." where={ws?.name ?? ''} ok={ready} disabled={registryDirty} onChoose={onChooseRoot}
          note={needsAccess ? 'The browser needs your OK to use it again' : ws ? '' : 'Choose this one first; the others are found in it'}
          more={needsAccess ? <button className="primary" onClick={root.reconnect}>Reconnect</button> : !ws && suggest && <button className="primary" onClick={() => attempt(() => root.use(suggest))}>Use “{suggest.name}”</button>} />
        {registryDirty && <p className="hint">Save or undo your changes to the registry to choose another root or registry folder.</p>}
        <div className="settings-inside">
          {INSIDE.map(([key, name, what]) => (
            <Row key={key} name={name} what={what} where={here ? places.places[key] || here.name : ''} disabled={!here || (key === 'registry' && registryDirty)}
              ok={!!found?.[key]?.ok} note={!here ? '' : !found ? 'Looking…' : found[key]?.note ?? `There is no such folder in “${joinPath(here.name, base)}”`}
              onChoose={() => attempt(() => places.choose(key, here!, base))} />
          ))}
          {places.reset && <button className="link" disabled={registryDirty} onClick={places.reset}>Back to the usual three folders</button>}
        </div>
        <Row name="Data" what="The files you work with. It can be anywhere on this computer." where={data.label} ok={!!data.label && !data.needsAccess} onChoose={data.onChoose}
          note={data.needsAccess ? 'The browser needs your OK to use it again' : data.label ? count(data.files, 'data file') : 'Not chosen yet'}
          more={data.needsAccess && <button className="primary" onClick={data.onReconnect}>Reconnect</button>} />
        <Row name="Schemas" what="The schemas to check data with. It can be anywhere on this computer." where={schemas.label} ok={!!schemas.label && !schemas.waiting} onChoose={schemas.choose}
          note={schemas.waiting ? `The browser needs your OK to use “${schemas.waiting.name}” again` : schemas.label ? count(schemas.files.length, 'schema') : 'Not chosen yet'}
          more={schemas.waiting ? <button className="primary" onClick={schemas.waiting.reconnect}>Reconnect</button> : schemas.forget && <button onClick={schemas.forget}>Use the usual one</button>} />
        <Repository />
        <VersionLine />
        <div className="actions"><button className="primary" onClick={onClose}>Done</button></div>
      </div>
    </Modal>
  );

}

// ── Parts ──────────────────────────────────────────────────
function Row({ name, what, where, note, ok, disabled, more, onChoose }: RowProps) {

  return (
    <div className="settings-row" role="group" aria-label={name}>
      <div><strong>{name}</strong><span className="hint">{what}</span></div>
      <div className="settings-where">
        {where && <code>{where}</code>}
        {note && <span className={`settings-note ${ok ? 'ok' : 'wait'}`}>{ok ? <CircleCheck size={13} /> : <CircleAlert size={13} />}{note}</span>}
      </div>
      <div className="btn-row">{more}<button disabled={disabled} aria-label={`Choose the folder: ${name}`} onClick={onChoose}><FolderOpen size={14} /> Choose…</button></div>
    </div>
  );

}

// The address is kept in two parts, as the Git settings have the first one too.
function Repository() {

  const [url, setUrl] = useState(() => {

    const { root, repo } = loadGitSettings();
    return repoUrl(root, repo);

  });
  const bad = !splitRepoUrl(url);

  const change = (to: string) => {

    const parts = splitRepoUrl(to);
    setUrl(to);

    if (parts) {

      saveGitSettings({ ...loadGitSettings(), ...parts });

    }

  };

  return (
    <div className="settings-repo form">
      <label><strong>Git repository</strong><input value={url} spellCheck={false} aria-invalid={bad} aria-describedby="repo-note" onChange={(e) => change(e.target.value)} placeholder="https://github.com/owner/repository.git" /></label>
      <p id="repo-note" className={bad ? 'err-text' : 'hint'}>{bad ? 'Use a GitHub address, e.g. https://github.com/owner/repository.git. This one is not saved.' : 'Used when you clone. A folder that is a clone already keeps its own address.'}</p>
    </div>
  );

}
