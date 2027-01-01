// ----------------------------------------------------------------------------------
//  Name:    places.ts
//  Author:  Mark Casey
//
//  Purpose: Where things are in the root folder (the repository, usually adf-schemas): the registry,
//           and the folder of the main schema. Remembered in this browser.
//
//  Exported API:
//   • Places, PlaceKey, Found      → types
//   • DEFAULT_PLACES               → Places
//   • loadPlaces(), savePlaces()   → Places, void
//   • joinPath()                   → string
//   • lookAtPlaces()               → Promise<Record<PlaceKey, Found | null>>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { CANDIDATE_FILE, CANDIDATES_FOLDER, REGISTRY_FOLDER, RELEASED_FOLDER } from './config';
import { isVersion } from './registry';
import { count } from './text';
import type { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
// Paths in the root folder, '/'-separated; '' is the root folder itself.
export interface Places {
  registry: string;
  released: string;                // of the main schema: its versions and its change requests
}

export type PlaceKey = keyof Places;

// What is in a folder, and whether that is what the app needs.
export interface Found { note: string; ok: boolean }

// ── Constants ──────────────────────────────────────────────
const KEY = 'schema-explorer.places.v1';
export const DEFAULT_PLACES: Places = { registry: REGISTRY_FOLDER, released: RELEASED_FOLDER };

// ── Load and save ──────────────────────────────────────────
export function loadPlaces(): Places {

  const out = { ...DEFAULT_PLACES };

  try {

    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<PlaceKey, unknown>> | null;

    for (const k of Object.keys(out) as PlaceKey[]) {

      const path = saved?.[k];

      if (typeof path === 'string') {

        out[k] = path;

      }

    }

  } catch { /* nothing usable is stored: the usual folders */ }

  return out;

}

export function savePlaces(places: Places): void {

  try {

    localStorage.setItem(KEY, JSON.stringify(places));

  } catch { /* storage is full or blocked: it is just not remembered */ }

}

// ── Paths ──────────────────────────────────────────────────
export const joinPath = (...parts: string[]) => parts.map((p) => p.replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');

// ── What is there ──────────────────────────────────────────
//
// Looks whether the folders exist, and at what is in them.
// @param base - where the repository starts in the folder: '' or 'sub-folder/'
// @returns for each folder what was found; null when there is no such folder
//
export async function lookAtPlaces(ws: Workspace, base: string, places: Places): Promise<Record<PlaceKey, Found | null>> {

  const look = async (key: PlaceKey, what: (dir: Workspace) => Promise<Found>) => {

    const dir = await ws.folder(joinPath(base, places[key]));
    return dir && what(dir);

  };

  const [registry, released] = await Promise.all([
    look('registry', async (dir) => (await dir.has('catalog.json') ? { note: 'catalog.json found', ok: true } : { note: 'no catalog.json in it', ok: false })),
    look('released', async (dir) => {

      const versions = (await dir.topFolders()).filter(isVersion).length, inside = await dir.folder(CANDIDATES_FOLDER);
      const files = inside ? (await Promise.all(['', ...await inside.topFolders()].map((d) => inside.list(d)))).flat() : [];
      return { note: `${count(versions, 'version')}, ${inside ? count(files.filter((f) => CANDIDATE_FILE.test(f)).length, 'change request') : `no folder ${CANDIDATES_FOLDER}`}`, ok: versions > 0 && !!inside };

    }),
  ]);

  return { registry, released };

}
