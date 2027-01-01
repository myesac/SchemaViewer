// ----------------------------------------------------------------------------------
//  Name:    build-info.ts
//  Author:  Mark Casey
//
//  Purpose: What the app says about itself: the version, which is in package.json in the root folder,
//           and when and from which commit it was built. Runs during the build, not in the browser.
//
//  Exported API:
//   • buildInfo()                  → BuildInfo
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BuildInfo } from './src/lib/app-version';

// ── Build ──────────────────────────────────────────────────
const ROOT = fileURLToPath(new URL('..', import.meta.url));

// '' when there is no git, such as in a copy of the folder.
function git(...args: string[]): string {

  try {

    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

  } catch {

    return '';

  }

}

export function buildInfo(): BuildInfo {

  const { version } = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8')) as { version: string };
  return { version, commit: git('rev-parse', '--short', 'HEAD'), changed: git('status', '--porcelain', '--untracked-files=no') !== '', built: new Date().toISOString() };

}
