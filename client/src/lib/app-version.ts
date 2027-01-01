// ----------------------------------------------------------------------------------
//  Name:    app-version.ts
//  Author:  Mark Casey
//
//  Purpose: The version of the app, for people, and whether the server has another one by now.
//
//  Exported API:
//   • BuildInfo                    → interface
//   • BUILD                        → this version
//   • buildText(), versionText()   → string
//   • readBuild()                  → BuildInfo | null
//   • isOther()                    → boolean
//   • latestBuild()                → Promise<BuildInfo | null>
//   • lostOnReload()               → string[]
// ----------------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────
export interface BuildInfo {
  version: string;                     // from package.json in the root folder
  commit:  string;                     // '' = it was built without git
  changed: boolean;                    // files had changes that were not in the commit
  built:   string;                     // when, as an ISO date and time
}

// ── This version ───────────────────────────────────────────
// Filled in by the build; see vite.config.ts.
declare const __BUILD__: BuildInfo;
export const BUILD: BuildInfo = __BUILD__;

// ── Text ───────────────────────────────────────────────────
const from = ({ commit, changed }: BuildInfo) => (commit ? `${commit}${changed ? ' with changes' : ''}` : '');

// For people, e.g. "Built 1 Jan 2027 from bb1162e".
export const buildText = (b: BuildInfo) => `Built ${new Date(b.built).toLocaleDateString([], { dateStyle: 'medium' })}${from(b) && ` from ${from(b)}`}`;

// To paste in a message about a problem, the same in every language.
export const versionText = (b: BuildInfo) => `Viasat Schema Hub ${b.version} (built ${b.built.slice(0, 16).replace('T', ' ')} UTC${from(b) && ` from ${from(b)}`})`;

// ── Another version ────────────────────────────────────────
//
// @returns null when it is something else, such as the start page that a server sends for a missing file
//
export function readBuild(value: unknown): BuildInfo | null {

  const b = value as Partial<BuildInfo> | null;
  return typeof b?.version === 'string' && typeof b.commit === 'string' && typeof b.built === 'string' ? { version: b.version, commit: b.commit, changed: !!b.changed, built: b.built } : null;

}

// The same commit built again is the same app. Without a commit, or with changes, only the time can tell.
export const isOther = (mine: BuildInfo, theirs: BuildInfo) => mine.version !== theirs.version || mine.commit !== theirs.commit || mine.changed !== theirs.changed
  || ((!mine.commit || mine.changed) && mine.built !== theirs.built);

//
// What the server has now. Null when it cannot be reached or does not say.
//
export async function latestBuild(): Promise<BuildInfo | null> {

  try {

    const r = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' });
    return r.ok ? readBuild(await r.json()) : null;

  } catch {

    return null;

  }

}

// ── Reloading ──────────────────────────────────────────────
//
// What a reload would lose, for people. Open files come back with their changes, unless the browser has no
// room for them.
// @param saved - what saveSession() said just now
//
export function lostOnReload({ saved, dirty, request, decisions }: { saved: 'ok' | 'schema-only' | 'failed'; dirty: { schema: boolean; data: boolean }; request: boolean; decisions: number }): string[] {

  return [
    saved === 'failed' && dirty.schema && 'your changes to the schema',
    saved !== 'ok' && dirty.data && 'your changes to the data',
    request && 'the change request you started',
    decisions > 0 && 'the decisions you filled in for the review',
  ].filter((x) => x !== false);

}
