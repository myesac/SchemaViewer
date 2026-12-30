// ----------------------------------------------------------------------------------
//  Name:    migrate.ts
//  Author:  Mark Casey
//
//  Purpose: Converts a schema between drafts and reports every change made.
//
//  Exported API:
//   • MigrationNote                → interface
//   • MigrationResult              → interface
//   • migrate()                    → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { draftLabel, draftUri, type Draft } from './drafts';
import { KEYWORDS, kindFor } from './keywords';
import { isObj, type Obj } from './schema-model';
import { encodePointer } from './json-paths';
import { count } from './text';

export interface MigrationNote { path: string; message: string; kind: 'changed' | 'removed' | 'warning' }
export interface MigrationResult { schema: unknown; notes: MigrationNote[] }

const ANNOTATION_ONLY = new Set(['$comment', 'title', 'description', 'examples', 'default', '$id', '$schema', '$anchor', 'readOnly', 'writeOnly']);
const MODERN_ONLY_REMOVE = ['deprecated', 'minContains', 'maxContains', 'contentSchema', '$vocabulary'];

export function migrate(input: unknown, from: Draft, to: Draft): MigrationResult {

  const notes: MigrationNote[] = [];
  const schema = structuredClone(input);

  if (from === to || !isObj(schema)) {

    return { schema, notes };

  }

  const note = (path: (string | number)[], kind: MigrationNote['kind'], message: string) => notes.push({ path: encodePointer(path) || '/', kind, message });
  const toModern = to !== 'draft-07';

  const visit = (s: unknown, path: (string | number)[]) => {

    if (!isObj(s)) {

      return;

    }

    transform(s, path);

    for (const [kw, v] of Object.entries(s)) {

      const k = KEYWORDS.find((x) => x.name === kw);

      if (!k || !k.drafts.includes(to)) {

        continue;

      }

      const kind = kindFor(k, to);

      if (kind === 'schema') {

        visit(v, [...path, kw]);

      } else if ((kind === 'schemaArray' || kind === 'items') && Array.isArray(v)) {

        v.forEach((x, i) => visit(x, [...path, kw, i]));

      } else if (kind === 'items') {

        visit(v, [...path, kw]);

      } else if ((kind === 'schemaMap' || kind === 'dependencies') && isObj(v)) {

        for (const [n, x] of Object.entries(v)) {

          if (!Array.isArray(x)) {

            visit(x, [...path, kw, n]);

          }

        }

      }

    }

  };

  const transform = (s: Obj, path: (string | number)[]) => {

    // Definitions container
    if (toModern && isObj(s.definitions)) {

      s.$defs = { ...s.definitions, ...(isObj(s.$defs) ? s.$defs : {}) }; delete s.definitions;
      note(path, 'changed', '"definitions" renamed to "$defs"');

    } else if (!toModern && isObj(s.$defs)) {

      s.definitions = { ...s.$defs, ...(isObj(s.definitions) ? s.definitions : {}) }; delete s.$defs;
      note(path, 'changed', '"$defs" renamed to "definitions"');

    }

    // Dependencies
    if (toModern && isObj(s.dependencies)) {

      const req: Obj = {}, sch: Obj = {};

      for (const [k, v] of Object.entries(s.dependencies)) {

        (Array.isArray(v) ? req : sch)[k] = v;

      }

      if (Object.keys(req).length) {

        s.dependentRequired = req;

      }

      if (Object.keys(sch).length) {

        s.dependentSchemas = sch;

      }

      delete s.dependencies;
      note(path, 'changed', '"dependencies" split into dependentRequired / dependentSchemas');

    } else if (!toModern && (isObj(s.dependentRequired) || isObj(s.dependentSchemas))) {

      s.dependencies = { ...(isObj(s.dependentRequired) ? s.dependentRequired : {}), ...(isObj(s.dependentSchemas) ? s.dependentSchemas : {}) };
      delete s.dependentRequired; delete s.dependentSchemas;
      note(path, 'changed', 'dependentRequired / dependentSchemas merged into "dependencies"');

    }

    // Tuples
    if (to === '2020-12' && Array.isArray(s.items)) {

      s.prefixItems = s.items;

      if ('additionalItems' in s) {

        s.items = s.additionalItems; delete s.additionalItems;

      } else {

        delete s.items;

      }

      note(path, 'changed', 'Tuple "items" array → "prefixItems"; "additionalItems" → "items"');

    } else if (to !== '2020-12' && Array.isArray(s.prefixItems)) {

      const rest = s.items;
      s.items = s.prefixItems; delete s.prefixItems;

      if (rest !== undefined) {

        s.additionalItems = rest;

      }

      note(path, 'changed', '"prefixItems" → tuple "items" array; "items" → "additionalItems"');

    } else if (to === '2020-12' && 'additionalItems' in s) {

      delete s.additionalItems;
      note(path, 'removed', '"additionalItems" without a tuple has no effect and was removed');

    }

    // Anchors
    if (toModern && typeof s.$id === 'string' && s.$id.startsWith('#')) {

      s.$anchor = s.$id.slice(1); delete s.$id; note(path, 'changed', 'Fragment "$id" → "$anchor"');

    } else if (!toModern && typeof s.$anchor === 'string') {

      if (s.$id === undefined) {

        s.$id = `#${s.$anchor}`; note(path, 'changed', '"$anchor" → fragment "$id"');

      } else {

        note(path, 'warning', '"$anchor" removed: this schema already has an $id');

      }

      delete s.$anchor;

    }

    // Recursive / dynamic references
    if (to === '2020-12') {

      if (s.$recursiveAnchor === true) {

        s.$dynamicAnchor = 'meta'; note(path, 'changed', '"$recursiveAnchor" → "$dynamicAnchor": "meta"');

      }

      delete s.$recursiveAnchor;

      if (typeof s.$recursiveRef === 'string') {

        s.$dynamicRef = '#meta'; delete s.$recursiveRef; note(path, 'changed', '"$recursiveRef" → "$dynamicRef": "#meta"');

      }

    } else if (to === '2019-09') {

      if (typeof s.$dynamicAnchor === 'string') {

        s.$recursiveAnchor = true; delete s.$dynamicAnchor; note(path, 'changed', '"$dynamicAnchor" → "$recursiveAnchor": true');

      }

      if (typeof s.$dynamicRef === 'string') {

        s.$recursiveRef = '#'; delete s.$dynamicRef; note(path, 'warning', '"$dynamicRef" → "$recursiveRef": "#" (check that the target is still correct)');

      }

    } else {

      for (const k of ['$dynamicAnchor', '$recursiveAnchor']) {

        if (k in s) {

          delete s[k]; note(path, 'removed', `"${k}" is not supported in Draft-07`);

        }

      }

      for (const k of ['$dynamicRef', '$recursiveRef']) {

        if (typeof s[k] === 'string') {

          s.$ref = k === '$recursiveRef' ? '#' : String(s[k]).replace(/^#.+$/, '#'); delete s[k];
          note(path, 'warning', `"${k}" replaced with a static "$ref": "${s.$ref}"; extension behaviour is lost`);

        }

      }

    }

    // Keywords that do not exist in Draft-07
    if (!toModern) {

      if ('unevaluatedProperties' in s) {

        if (!('additionalProperties' in s) && !COMBOS.some((c) => c in s) && !('$ref' in s)) {

          s.additionalProperties = s.unevaluatedProperties; note(path, 'changed', '"unevaluatedProperties" → "additionalProperties"');

        } else {

          note(path, 'removed', '"unevaluatedProperties" removed. Draft-07 has no equivalent when allOf/$ref are used');

        }

        delete s.unevaluatedProperties;

      }

      if ('unevaluatedItems' in s) {

        if (Array.isArray(s.items) && !('additionalItems' in s)) {

          s.additionalItems = s.unevaluatedItems; note(path, 'changed', '"unevaluatedItems" → "additionalItems"');

        } else {

          note(path, 'removed', '"unevaluatedItems" removed (no Draft-07 equivalent)');

        }

        delete s.unevaluatedItems;

      }

      for (const k of MODERN_ONLY_REMOVE) {

        if (k in s) {

          delete s[k]; note(path, 'removed', `"${k}" removed (not in Draft-07)`);

        }

      }

      // In Draft-07 everything next to $ref is ignored: keep the meaning by wrapping in allOf.
      if (typeof s.$ref === 'string') {

        const siblings = Object.keys(s).filter((k) => k !== '$ref' && !ANNOTATION_ONLY.has(k) && k !== 'definitions');

        if (siblings.length) {

          const ref = s.$ref; delete s.$ref;
          const inner: Obj = {};

          for (const k of siblings) {

            inner[k] = s[k]; delete s[k];

          }

          s.allOf = [{ $ref: ref }, ...(Object.keys(inner).length ? [inner] : [])];
          note(path, 'changed', 'Keywords next to $ref wrapped in allOf (Draft-07 ignores siblings of $ref)');

        }

      }

    } else if (from === 'draft-07' && typeof s.$ref === 'string') {

      const siblings = Object.keys(s).filter((k) => k !== '$ref' && !ANNOTATION_ONLY.has(k) && k !== 'definitions' && k !== '$defs');

      if (siblings.length) {

        note(path, 'warning', `Keywords next to $ref (${siblings.join(', ')}) were ignored in Draft-07 but now apply`);

      }

    }

  };

  visit(schema, []);

  // Rewrite local references to moved locations.
  const [a, b] = toModern ? ['#/definitions/', '#/$defs/'] : ['#/$defs/', '#/definitions/'];
  let rewritten = 0;

  const fixRefs = (v: unknown) => {

    if (Array.isArray(v)) {

      v.forEach(fixRefs);

    } else if (isObj(v)) {

      for (const [k, x] of Object.entries(v)) {

        if (k === '$ref' && typeof x === 'string' && x.includes(a)) {

          v[k] = x.split(a).join(b); rewritten++;

        } else if (!['enum', 'const', 'default', 'examples'].includes(k)) {

          fixRefs(x);

        }

      }

    }

  };

  fixRefs(schema);

  if (rewritten) {

    note([], 'changed', `${count(rewritten, '$ref value')} updated to ${b}…`);

  }

  (schema as Obj).$schema = draftUri(to);
  notes.unshift({ path: '/', kind: 'changed', message: `"$schema" set to ${draftLabel(to)}` });
  return { schema: reorderSchemaFirst(schema as Obj), notes };

}

const COMBOS = ['allOf', 'anyOf', 'oneOf', 'if'];

const reorderSchemaFirst = (s: Obj): Obj => {

  const { $schema, ...rest } = s; return { $schema, ...rest };

};
