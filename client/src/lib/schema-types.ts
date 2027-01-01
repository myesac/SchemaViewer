// ----------------------------------------------------------------------------------
//  Name:    schema-types.ts
//  Author:  Mark Casey
//
//  Purpose: The schemas in the registry as types. Each has one folder, which the catalog names, with its
//           released versions and a folder with its change requests: <folder>/change-candidates. The
//           schema whose folder is in the settings comes first.
//
//  Exported API:
//   • SchemaType                   → interface
//   • schemaTypes()                → SchemaType[]
//   • requestsIn()                 → string
//   • typeOf()                     → SchemaType | undefined
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { CANDIDATES_FOLDER } from './config';
import { joinPath, type Places } from './places';
import { type Catalog, type CatalogSchema } from './registry';

// ── Types ──────────────────────────────────────────────────
// The folders are as in the settings: from where the repository starts.
export interface SchemaType {
  id:         string;              // '' = the catalog has no schema for the folder in the settings
  title:      string;
  candidates: string;              // the folder with its change requests
  released:   string;              // the folder with its versions
  main:       boolean;             // the one whose folder is in the settings
}

// ── Folders ────────────────────────────────────────────────
// Where the change requests of a schema are, from the folder with its versions.
export const requestsIn = (released: string) => joinPath(released, CANDIDATES_FOLDER);

const isIn = (s: CatalogSchema, folder: string) => joinPath(s.source_path ?? '') === folder || s.versions.some((v) => v.source_path?.startsWith(`${folder}/`));

//
// The type whose folder is in the settings comes first, the others are in the order of the catalog.
//
export function schemaTypes(catalog: Catalog | undefined, places: Places): SchemaType[] {

  const all = catalog?.schemas.filter((s) => s.id) ?? [], released = joinPath(places.released), main = all.find((s) => isIn(s, released));

  return [
    { id: main?.id ?? '', title: main ? main.title || main.id : 'Schema', candidates: requestsIn(places.released), released: places.released, main: true },
    ...all.filter((s) => s !== main).map((s) => {

      const folder = joinPath(s.source_path || `${s.id}-schemas`);
      return { id: s.id, title: s.title || s.id, candidates: requestsIn(folder), released: folder, main: false };

    }),
  ];

}

export const typeOf = (catalog: Catalog | undefined, places: Places, id: string) => schemaTypes(catalog, places).find((t) => t.id === id);
