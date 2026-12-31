// ----------------------------------------------------------------------------------
//  Name:    use-places.ts
//  Author:  Mark Casey
//
//  Purpose: The folders in the root folder that the user can choose in the settings.
//
//  Exported API:
//   • PlacesState                  → type
//   • usePlaces()                  → PlacesState
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import { DEFAULT_PLACES, joinPath, loadPlaces, savePlaces, type PlaceKey, type Places } from '../lib/places';
import { pickInside, type Workspace } from '../lib/workspace';

// ── Types ──────────────────────────────────────────────────
export type PlacesState = ReturnType<typeof usePlaces>;

// ── Hook ───────────────────────────────────────────────────
export function usePlaces() {

  const [places, setPlaces] = useState(loadPlaces);

  const change = (to: Places) => {

    setPlaces(to); savePlaces(to);

  };

  //
  // Asks for one of the folders.
  // @param base - where the repository starts in the root folder: '' or 'sub-folder/'
  // @throws if the folder is not in the root folder
  //
  const choose = async (key: PlaceKey, root: Workspace, base: string) => {

    const path = await pickInside(root, joinPath(base, places[key]));

    if (path !== null) {

      change({ ...places, [key]: path.startsWith(base) ? path.slice(base.length) : path });

    }

  };

  const usual = Object.entries(DEFAULT_PLACES).every(([k, path]) => places[k as PlaceKey] === path);
  return { places, choose, reset: usual ? undefined : () => change(DEFAULT_PLACES) };

}
