// ----------------------------------------------------------------------------------
//  Name:    InFolder.tsx
//  Author:  Mark Casey
//
//  Purpose: The lines above a list of files: which folder it is from, and whether split files are
//           in it.
//
//  Exported API:
//   • InFolder()                   → function
//   • DataFolder()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { isSplit } from '../lib/split-files';
import { MAX_FILES } from '../lib/workspace';
import type { GateProps } from './StartPage';

// ── Types ──────────────────────────────────────────────────
interface Props {
  label:     string;                   // the folder; '' = none
  truncated: boolean;                  // it has more files than are listed
  what:      string;                   // what is chosen, for screen readers
  onChoose(): void;
  onUseData?(): void;
}

// ── Folder ─────────────────────────────────────────────────
export function InFolder({ label, truncated, what, onChoose, onUseData }: Props) {

  return (
    <p className="hint in-folder">
      {label && <>Files in “{label}” · </>}<button className="link" aria-label={`${label ? 'use another folder' : 'Choose a folder'} for the ${what}`} onClick={onChoose}>{label ? 'use another folder' : 'Choose a folder'}</button>
      {onUseData && <> · <button className="link" onClick={onUseData}>use the data folder</button></>}
      {truncated && ` · only the first ${MAX_FILES.toLocaleString()} JSON files are listed`}
    </p>
  );

}

// The open folder, above a list of its data files.
export function DataFolder({ workspace, files, showSplit, onShowSplit, onOpenFolder }: GateProps) {

  const split = files.filter((f) => f.kind === 'data' && isSplit(f.path)).length;

  return (
    <>
      <InFolder label={workspace?.name ?? ''} truncated={!!workspace?.truncated} what="data" onChoose={onOpenFolder} />
      <label className="check show-split"><input type="checkbox" checked={showSplit} onChange={(e) => onShowSplit(e.target.checked)} />Show Split files <span className="hint">{split || 'none in this folder'}</span></label>
    </>
  );

}
