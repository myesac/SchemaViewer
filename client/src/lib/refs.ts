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
//   • resolveExternal()            → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { findRefs } from './schema-edits';
import { encodePointer } from './json-paths';
import { isObj, type Seg } from './schema-model';

export interface External { status: 'loading' | 'ok' | 'error'; schema?: unknown; error?: string; source?: 'library' | 'remote'; libraryId?: number; name?: string }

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
// External documents referenced by a schema (absolute URIs, without fragments).
//
export function externalDocs(schema: unknown): string[] {

  const out = new Set<string>();
  const rootId = isObj(schema) && typeof schema.$id === 'string' ? schema.$id : undefined;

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

  walk(schema, rootId);
  return [...out];

}

export async function resolveExternal(uri: string): Promise<External> {

  if (uri.startsWith('unresolvable:')) {

    return { status: 'error', error: `Relative reference "${uri.slice(13)}" needs an absolute $id on the schema to resolve against` };

  }

  try {

    const r = await fetch(`/api/resolve?uri=${encodeURIComponent(uri)}`);
    const body = await r.json();

    if (!r.ok) {

      return { status: 'error', error: body.error ?? `Failed (${r.status})` };

    }

    return { status: 'ok', schema: JSON.parse(body.content), source: body.source, libraryId: body.id, name: body.name };

  } catch (e) {

    return { status: 'error', error: (e as Error).message };

  }

}
