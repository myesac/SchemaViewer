// ----------------------------------------------------------------------------------
//  Name:    CandidateNotes.tsx
//  Author:  Mark Casey
//
//  Purpose: Warnings that several windows of the Change requests page share: the files are on another git
//           branch, and a version that does not fit a request.
//
//  Exported API:
//   • BranchNote()                 → function
//   • VersionNote()                → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { AlertTriangle } from 'lucide-react';
import { isBreaking, type Target } from '../lib/candidate-files';
import { MAIN_BRANCH } from '../lib/config';
import { isVersion } from '../lib/registry';

// ── Components ─────────────────────────────────────────────
//
// @param branch - the branch the files are on; null = the right one, or there is no git
//
export function BranchNote({ branch }: { branch: string | null }) {

  return branch === null ? null : (
    <div className="reg-issue warning" role="note"><AlertTriangle size={14} /> <span>{branch ? <>These files are on the branch <strong>{branch}</strong></> : 'These files are not on a branch'}, but the change requests are edited on <strong>{MAIN_BRANCH}</strong> only. Switch to {MAIN_BRANCH} in git before you save changes.</span></div>
  );

}

export function VersionNote({ to, breaking, targets }: { to: string; breaking: string; targets: Target[] }) {

  const major = targets.find((t) => t.folder.endsWith('.0.0') && t.kind !== 'released')?.folder;

  if (!isVersion(to)) {

    return null;

  }

  return (
    <>
      {targets.find((t) => t.folder === to)?.kind === 'released' && <div className="reg-issue warning"><AlertTriangle size={14} /> Schema {to} is released already. A change to it needs a new version.</div>}
      {isBreaking({ breaking }) && !to.endsWith('.0.0') && <div className="reg-issue warning"><AlertTriangle size={14} /> This is a breaking change, which belongs in a new major version{major && `, such as ${major}`}.</div>}
    </>
  );

}
