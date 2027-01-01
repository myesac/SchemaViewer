// ----------------------------------------------------------------------------------
//  Name:    schema-types.ts
//  Author:  Mark Casey
//
//  Purpose: The schemas in the registry as types, each with its own folder of change requests and its
//           own folder of released versions. The requests of the schema whose folder is in the settings
//           stay where they always were; every other schema has a folder inside that one, named after
//           its ID.
//
//  Exported API:
//   • SchemaType                   → interface
//   • schemaTypes()                → SchemaType[]
//   • typeOf()                     → SchemaType | undefined
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { joinPath, type Places } from './places';
import { slug, type Catalog, type CatalogSchema } from './registry';

// ── Types ──────────────────────────────────────────────────
// The folders are as in the settings: from where the repository starts.
export interface SchemaType {
  id:         string;              // '' = the catalog has no schema for the folder in the settings
  title:      string;
  candidates: string;              // the folder with its change requests
  released:   string;              // the folder with its versions
  main:       boolean;             // the one whose folders are in the settings
}

// ── Constants ──────────────────────────────────────────────
// Folders that mean something else beside the versions.
const TAKEN = new Set(['unassigned', 'closed', 'schema']);

// ── Folders ────────────────────────────────────────────────
const folderName = (id: string) => {

  const name = slug(id) || 'schema';
  return TAKEN.has(name) ? `${name}-schema` : name;

};

const isIn = (s: CatalogSchema, folder: string) => joinPath(s.source_path ?? '') === folder || s.versions.some((v) => v.source_path?.startsWith(`${folder}/`));

//
// The type whose folders are in the settings comes first, the others are in the order of the catalog.
//
export function schemaTypes(catalog: Catalog | undefined, places: Places): SchemaType[] {

  const all = catalog?.schemas.filter((s) => s.id) ?? [], released = joinPath(places.released), main = all.find((s) => isIn(s, released));

  return [
    { id: main?.id ?? '', title: main ? main.title || main.id : 'Schema', candidates: places.candidates, released: places.released, main: true },
    ...all.filter((s) => s !== main).map((s) => ({ id: s.id, title: s.title || s.id, candidates: joinPath(places.candidates, folderName(s.id)), released: joinPath(s.source_path || `${s.id}-schemas`), main: false })),
  ];

}

export const typeOf = (catalog: Catalog | undefined, places: Places, id: string) => schemaTypes(catalog, places).find((t) => t.id === id);
