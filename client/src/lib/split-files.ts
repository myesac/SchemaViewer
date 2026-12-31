// ----------------------------------------------------------------------------------
//  Name:    split-files.ts
//  Author:  Mark Casey
//
//  Purpose: Tells the data files that were split from a larger one, which are many, from the others.
//
//  Exported API:
//   • isSplit()                    → boolean
//   • dataFiles()                  → WorkspaceFile[]
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { SPLIT_FOLDER } from './config';
import type { WorkspaceFile } from './workspace';

// ── Files ──────────────────────────────────────────────────
// In a folder with that name, or in a folder inside one.
export const isSplit = (path: string) => path.toLowerCase().split('/').slice(0, -1).includes(SPLIT_FOLDER);

//
// The data files to choose from.
// @param withSplit - also the split ones
//
export const dataFiles = (files: WorkspaceFile[], withSplit: boolean) => files.filter((f) => f.kind === 'data' && (withSplit || !isSplit(f.path)));
