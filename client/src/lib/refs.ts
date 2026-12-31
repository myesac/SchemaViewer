// ----------------------------------------------------------------------------------
//  Name:    refs.ts
//  Author:  Mark Casey
//
//  Purpose: $ref helpers: usage counts and loading of external referenced schemas.
//
//  Exported API:
//   • External                     → interface
//   • usagesOf()                   → function
//   • usageCounts()                → function
//   • externalDocs()               → function
//   • baseUriFor()                 → function
//   • resolveExternal()            → function
//   • loadExternals()              → Promise<Record<string, External>>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { WORKSPACE_BASE, type Workspace } from './workspace';
import { findRefs } from './schema-edits';
import { encodePointer } from './json-paths';
import { isObj, type Seg } from './schema-model';

export interface External { status: 'loading' | 'ok' | 'error'; schema?: unknown; error?: string; path?: string }

//
// Paths of the $ref keywords that point at `path` (or inside it).
//
export function usagesOf(value: unknown, path: Seg[]): Seg[][] {

  const target = '#' + encodePointer(path);
  return findRefs(value).filter((r) => r.ref === target).map((r) => r.path.slice(0, -1));

}

export function usageCounts(value: unknown): Map<string, number> {

  const m = new Map<string, number>();

  for (const r of findRefs(value)) {

    m.set(r.ref, (m.get(r.ref) ?? 0) + 1);

  }

  return m;

}

const stripFrag = (u: string) => u.split('#')[0];

//
// External documents a schema references, as absolute URIs without fragments.
// @param base - URI to resolve relative $refs against when the schema has no $id
//               (the file's workspace URI, see baseUriFor)
//
export function externalDocs(schema: unknown, base?: string): string[] {

  const out = new Set<string>();

  const walk = (v: unknown, base: string | undefined) => {

    if (Array.isArray(v)) {

      return v.forEach((x) => walk(x, base));

    }

    if (!isObj(v)) {

      return;

    }

    let b = base;

    if (typeof v.$id === 'string' && !v.$id.startsWith('#')) {

      try {

        b = new URL(v.$id, base).href;

      } catch {

        b = v.$id;

      }

    }

    for (const [k, x] of Object.entries(v)) {

      if (k === '$ref' && typeof x === 'string' && !x.startsWith('#')) {

        let abs: string | undefined;

        try {

          abs = new URL(x, b).href;

        } catch {

          abs = /^[a-z][a-z0-9+.-]*:/i.test(x) ? x : undefined;

        }

        if (abs) {

          const d = stripFrag(abs);

          if (!b || d !== stripFrag(b)) {

            out.add(d);

          }

        } else {

          out.add(`unresolvable:${x}`);

        }

      } else if (!['enum', 'const', 'default', 'examples'].includes(k)) {

        walk(x, b);

      }

    }

  };

  walk(schema, base);
  return [...out];

}

//
// The URI a workspace file is known by: its $id if it has one, otherwise
// file:///workspace/<path>, so relative $refs between files resolve.
//
export function baseUriFor(schema: unknown, path: string | undefined): string | undefined {

  const fileUri = path ? WORKSPACE_BASE + path.split('/').map(encodeURIComponent).join('/') : undefined;

  if (isObj(schema) && typeof schema.$id === 'string') {

    try {

      return new URL(schema.$id, fileUri).href;

    } catch {

      return fileUri;

    }

  }

  return fileUri;

}

//
// Loads an external $ref target from the open folder: a file whose $id matches, or
// (for file:///workspace/ URIs) the file at that path.
// @param ws - the open folder, or null if none is open
//
export async function resolveExternal(uri: string, ws: Workspace | null): Promise<External> {

  if (uri.startsWith('unresolvable:')) {

    return { status: 'error', error: `Relative reference "${uri.slice(13)}" cannot be resolved: open a folder and save this schema in it, or give the schema an absolute $id` };

  }

  if (!ws) {

    return { status: 'error', error: `Open a folder that contains ${uri} to resolve it` };

  }

  const file = uri.startsWith(WORKSPACE_BASE)
    ? ws.files.find((f) => f.path === decodeURIComponent(uri.slice(WORKSPACE_BASE.length)))
    : ws.findById(uri);

  if (!file) {

    return { status: 'error', error: uri.startsWith(WORKSPACE_BASE)
      ? `File "${decodeURIComponent(uri.slice(WORKSPACE_BASE.length))}" not found in the open folder`
      : `No schema in the open folder has $id "${uri}"` };

  }

  try {

    return { status: 'ok', schema: JSON.parse(await ws.read(file.path)), path: file.path };

  } catch (e) {

    return { status: 'error', error: `${file.path}: ${(e as Error).message}` };

  }

}

//
// Loads everything a schema refers to, also through other schemas.
//
export async function loadExternals(schema: unknown, base: string | undefined, ws: Workspace | null): Promise<Record<string, External>> {

  const out: Record<string, External> = {};
  let need = externalDocs(schema, base);

  while (need.length) {

    const found = await Promise.all([...new Set(need)].map(async (u) => [u, await resolveExternal(u, ws)] as const));
    Object.assign(out, Object.fromEntries(found));
    need = found.flatMap(([, e]) => (e.status === 'ok' ? externalDocs(e.schema, baseUriFor(e.schema, e.path)) : [])).filter((u) => !(u in out));

  }

  return out;

}
