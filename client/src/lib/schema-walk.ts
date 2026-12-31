// ----------------------------------------------------------------------------------
//  Name:    schema-walk.ts
//  Author:  Mark Casey
//
//  Purpose: Visits every subschema of a schema, following the keywords that hold schemas,
//           so names and values that only look like keywords are left alone.
//
//  Exported API:
//   • Place                        → interface
//   • eachSchema()                 → function
//   • mapSubschemas()              → Obj
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Draft } from './drafts';
import { getKeyword, kindFor, type Kind } from './keywords';
import { isObj, type Obj, type Seg } from './schema-model';

// ── Types ──────────────────────────────────────────────────
export interface Place {
  path:     Seg[];
  depth:    number;              // how many schemas it is inside
  branch:   boolean;             // inside allOf, if, not and so on: part of a rule, not a full description
  required: string[];            // what the schemas around it already require of the same value
}

// ── Constants ──────────────────────────────────────────────
// Keywords whose schemas are applied to the same value as the schema they are in.
const SAME_VALUE = ['allOf', 'anyOf', 'oneOf', 'not', 'if', 'then', 'else', 'dependentSchemas', 'dependencies'];

// ── Walking ────────────────────────────────────────────────
// Both names for definitions are read in every draft, as validators do.
function kindOf(key: string, draft: Draft): Kind {

  if (key === '$defs' || key === 'definitions') {

    return 'schemaMap';

  }

  const kw = getKeyword(key);
  return kw?.drafts.includes(draft) ? kindFor(kw, draft) : 'any';

}

//
// A copy of a schema with each schema directly inside it replaced by the result of fn.
//
export function mapSubschemas(s: Obj, draft: Draft, fn: (sub: unknown, path: Seg[]) => unknown): Obj {

  const out: Obj = {};

  for (const [key, v] of Object.entries(s)) {

    const kind = kindOf(key, draft);

    if (kind === 'schema' || (kind === 'items' && !Array.isArray(v))) {

      out[key] = fn(v, [key]);

    } else if ((kind === 'schemaArray' || kind === 'items') && Array.isArray(v)) {

      out[key] = v.map((x, i) => fn(x, [key, i]));

    } else if ((kind === 'schemaMap' || kind === 'dependencies') && isObj(v)) {

      out[key] = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Array.isArray(x) ? x : fn(x, [key, k])]));

    } else {

      out[key] = v;

    }

  }

  return out;

}

//
// Calls visit for the schema itself and every schema inside it. Booleans are schemas too.
//
export function eachSchema(root: unknown, draft: Draft, visit: (s: unknown, at: Place) => void): void {

  const go = (s: unknown, at: Place) => {

    visit(s, at);

    if (!isObj(s)) {

      return;

    }

    const own = Array.isArray(s.required) ? s.required as string[] : [];
    mapSubschemas(s, draft, (sub, step) => {

      const same = SAME_VALUE.includes(String(step[0]));
      go(sub, { path: [...at.path, ...step], depth: at.depth + 1, branch: at.branch || same, required: same ? [...at.required, ...own] : [] });
      return sub;

    });

  };

  go(root, { path: [], depth: 0, branch: false, required: [] });

}
