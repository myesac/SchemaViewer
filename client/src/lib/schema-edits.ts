// ----------------------------------------------------------------------------------
//  Name:    schema-edits.ts
//  Author:  Mark Casey
//
//  Purpose: Text-preserving schema edits used by the design view, so formatting is kept
//           and every change lands in the editor undo stack.
//
//  Exported API:
//   • setAt()                      → function
//   • removeAt                     → constant
//   • EditResult                   → interface
//   • setTypes()                   → function
//   • addProperty()                → function
//   • addPatternProperty()         → function
//   • addDefinition()              → function
//   • setItems()                   → function
//   • addTupleItem()               → function
//   • addBranch()                  → function
//   • wrapIn()                     → function
//   • makeRef()                    → function
//   • extractToDefs()              → function
//   • findRefs()                   → function
//   • renameKey()                  → function
//   • setRequired()                → function
//   • deleteNode()                 → function
//   • moveNode()                   → function
//   • moveBefore()                 → function
//   • duplicateNode()              → function
//   • definitionTargets()          → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { applyEdits, modify } from 'jsonc-parser';
import type { Draft } from './drafts';
import { COMBINATORS, defsKeyFor, getAt, isObj, type Obj, type Seg, type TreeNode } from './schema-model';

const FMT = { formattingOptions: { tabSize: 2, insertSpaces: true, eol: '\n' } };

export function setAt(text: string, path: Seg[], value: unknown, insertAt?: number): string {

  return applyEdits(text, modify(text, path, value, { ...FMT, ...(insertAt !== undefined ? { getInsertionIndex: () => insertAt } : {}) }));

}

export const removeAt = (text: string, path: Seg[]) => setAt(text, path, undefined);

export interface EditResult { text: string; select?: Seg[]; rename?: boolean }

const uniqueKey = (obj: unknown, base: string) => {

  const has = (k: string) => isObj(obj) && k in obj;

  if (!has(base)) {

    return base;

  }

  let i = 2;

  while (has(`${base}${i}`)) {

    i++;

  }

  return `${base}${i}`;

};

//
// Keywords that only make sense for a given JSON type.
//
const TYPE_KEYWORDS: Record<string, string[]> = {
  string: ['minLength', 'maxLength', 'pattern', 'format', 'contentEncoding', 'contentMediaType', 'contentSchema'],
  number: ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf'],
  array: ['items', 'prefixItems', 'additionalItems', 'contains', 'minContains', 'maxContains', 'minItems', 'maxItems', 'uniqueItems', 'unevaluatedItems'],
  object: ['properties', 'patternProperties', 'additionalProperties', 'unevaluatedProperties', 'propertyNames', 'minProperties', 'maxProperties',
    'required', 'dependentRequired', 'dependentSchemas', 'dependencies'],
};
TYPE_KEYWORDS.integer = TYPE_KEYWORDS.number;

//
// Set the type(s) and drop keywords that no longer apply.
//
export function setTypes(text: string, value: unknown, path: Seg[], types: string[]): string {

  const s = getAt(value, path);

  if (!isObj(s)) {

    return setAt(text, path, types.length ? { type: types.length === 1 ? types[0] : types } : {});

  }

  if (types.length) {

    const keep = new Set(types.flatMap((t) => TYPE_KEYWORDS[t] ?? []));

    for (const [t, kws] of Object.entries(TYPE_KEYWORDS)) {

      if (!types.includes(t)) {

        for (const k of kws) {

          if (k in s && !keep.has(k)) {

            text = removeAt(text, [...path, k]);

          }

        }

      }

    }

  }

  return setAt(text, [...path, 'type'], types.length === 0 ? undefined : types.length === 1 ? types[0] : types);

}

export function addProperty(text: string, value: unknown, path: Seg[]): EditResult {

  const s = getAt(value, path);

  if (s === true || s === false) {

    text = setAt(text, path, { type: 'object' });

  } else if (isObj(s) && !s.type && !s.properties && !s.$ref) {

    text = setAt(text, [...path, 'type'], 'object');

  }

  const name = uniqueKey(isObj(s) ? s.properties : undefined, 'newProperty');
  return { text: setAt(text, [...path, 'properties', name], { type: 'string' }), select: [...path, 'properties', name], rename: true };

}

export function addPatternProperty(text: string, value: unknown, path: Seg[]): EditResult {

  const s = getAt(value, path);
  const name = uniqueKey(isObj(s) ? s.patternProperties : undefined, '^x-');
  return { text: setAt(text, [...path, 'patternProperties', name], { type: 'string' }), select: [...path, 'patternProperties', name], rename: true };

}

export function addDefinition(text: string, value: unknown, draft: Draft): EditResult {

  const key = defsKeyFor(draft, value);
  const name = uniqueKey(getAt(value, [key]), 'newDefinition');
  return { text: setAt(text, [key, name], { type: 'object', properties: {} }), select: [key, name], rename: true };

}

export function setItems(text: string, value: unknown, path: Seg[]): EditResult {

  const s = getAt(value, path);

  if (isObj(s) && !s.type) {

    text = setAt(text, [...path, 'type'], 'array');

  }

  return { text: setAt(text, [...path, 'items'], { type: 'string' }), select: [...path, 'items'] };

}

export function addTupleItem(text: string, value: unknown, path: Seg[], draft: Draft): EditResult {

  const kw = draft === '2020-12' ? 'prefixItems' : 'items';
  const cur = getAt(value, [...path, kw]);
  const arr = Array.isArray(cur) ? cur : [];

  if (!Array.isArray(cur)) {

    text = setAt(text, [...path, kw], []);

  }

  return { text: setAt(text, [...path, kw, arr.length], { type: 'string' }), select: [...path, kw, arr.length] };

}

export function addBranch(text: string, value: unknown, arrayPath: Seg[]): EditResult {

  const cur = getAt(value, arrayPath);
  const i = Array.isArray(cur) ? cur.length : 0;
  return { text: setAt(text, [...arrayPath, i], { type: 'object' }), select: [...arrayPath, i] };

}

const ANNOTATIONS = ['title', 'description', '$comment', '$id', '$schema', '$anchor', 'default', 'examples', 'readOnly', 'writeOnly', 'deprecated'];

//
// Wrap a schema in allOf/anyOf/oneOf, keeping annotations on the outside.
//
export function wrapIn(text: string, value: unknown, path: Seg[], comb: (typeof COMBINATORS)[number]): EditResult {

  const s = getAt(value, path);
  const outer: Obj = {}, inner: Obj = {};

  if (isObj(s)) {

    for (const [k, v] of Object.entries(s)) {

      (ANNOTATIONS.includes(k) || k === '$defs' || k === 'definitions' ? outer : inner)[k] = v;

    }

  }

  const first = isObj(s) ? inner : s ?? {};
  outer[comb] = [first, { type: 'object' }];
  return { text: setAt(text, path, outer), select: [...path, comb, 1] };

}

export function makeRef(text: string, value: unknown, path: Seg[], target: string, draft: Draft): string {

  const s = getAt(value, path);
  const keep: Obj = {};

  if (isObj(s) && draft !== 'draft-07') {

    for (const k of ['title', 'description']) {

      if (k in s) {

        keep[k] = s[k];

      }

    }

  }

  return setAt(text, path, { ...keep, $ref: target });

}

//
// Move a subschema to $defs/definitions and replace it with a $ref.
//
export function extractToDefs(text: string, value: unknown, path: Seg[], name: string, draft: Draft): EditResult {

  const key = defsKeyFor(draft, value);
  const finalName = uniqueKey(getAt(value, [key]), name);
  text = setAt(text, [key, finalName], getAt(value, path));
  text = setAt(text, path, { $ref: `#/${key}/${finalName}` });
  return { text, select: [key, finalName] };

}

//
// All $ref strings in a schema, with their paths.
//
export function findRefs(value: unknown, path: Seg[] = [], out: { path: Seg[]; ref: string }[] = []) {

  if (Array.isArray(value)) {

    value.forEach((v, i) => findRefs(v, [...path, i], out));

  } else if (isObj(value)) {

    for (const [k, v] of Object.entries(value)) {

      if (k === '$ref' && typeof v === 'string') {

        out.push({ path: [...path, k], ref: v });

      } else if (k !== 'enum' && k !== 'const' && k !== 'default' && k !== 'examples') {

        findRefs(v, [...path, k], out);

      }

    }

  }

  return out;

}

const escapePtr = (k: string) => k.replace(/~/g, '~0').replace(/\//g, '~1');

//
// Rename a key in a map (properties, $defs…), keeping its position. Updates `required` and $refs to renamed definitions.
//
export function renameKey(text: string, value: unknown, n: TreeNode, newKey: string): EditResult | { error: string } {

  const { mapPath, key } = n;

  if (!mapPath || key === undefined) {

    return { error: 'This item cannot be renamed' };

  }

  if (!newKey) {

    return { error: 'Name cannot be empty' };

  }

  if (newKey === key) {

    return { text };

  }

  const map = getAt(value, mapPath);

  if (!isObj(map)) {

    return { error: 'Not found' };

  }

  if (newKey in map) {

    return { error: `“${newKey}” already exists` };

  }

  const next: Obj = {};

  for (const [k, v] of Object.entries(map)) {

    next[k === key ? newKey : k] = v;

  }

  text = setAt(text, mapPath, next);

  const parentPath = mapPath.slice(0, -1), kw = mapPath[mapPath.length - 1];

  if (kw === 'properties') {

    const req = getAt(value, [...parentPath, 'required']);

    if (Array.isArray(req) && req.includes(key)) {

      text = setAt(text, [...parentPath, 'required'], req.map((r) => (r === key ? newKey : r)));

    }

  }

  if (n.role === 'def') {

    const oldRef = `#/${mapPath.map((s) => escapePtr(String(s))).join('/')}/${escapePtr(key)}`;
    const newRef = `#/${mapPath.map((s) => escapePtr(String(s))).join('/')}/${escapePtr(newKey)}`;

    for (const r of findRefs(value)) {

      if (r.ref === oldRef || r.ref.startsWith(oldRef + '/')) {

        const inside = pathStartsWith(r.path, [...mapPath, key]);
        const p = inside ? [...mapPath, newKey, ...r.path.slice(mapPath.length + 1)] : r.path;
        text = setAt(text, p, newRef + r.ref.slice(oldRef.length));

      }

    }

  }

  return { text, select: [...mapPath, newKey] };

}

const pathStartsWith = (p: Seg[], prefix: Seg[]) => prefix.every((s, i) => p[i] === s);

export function setRequired(text: string, value: unknown, n: TreeNode, on: boolean): string {

  if (n.role !== 'property' || !n.mapPath || n.key === undefined) {

    return text;

  }

  const parent = n.mapPath.slice(0, -1);
  const req = getAt(value, [...parent, 'required']);
  const list = Array.isArray(req) ? req.filter((r) => r !== n.key) : [];

  if (on) {

    // Keep `required` in the same order as `properties`.
    const order = Object.keys(getAt(value, n.mapPath) as Obj);
    list.push(n.key);
    list.sort((a, b) => order.indexOf(a) - order.indexOf(b));

  }

  return setAt(text, [...parent, 'required'], list.length ? list : undefined);

}

//
// Delete a node; removes empty combinators/maps it leaves behind and cleans up `required`.
//
export function deleteNode(text: string, value: unknown, n: TreeNode): EditResult {

  if (n.role === 'root') {

    return { text };

  }

  if (n.role === 'property' && n.required) {

    text = setRequired(text, value, n, false);

  }

  text = removeAt(text, n.path);
  const container = n.arrayPath ?? n.mapPath;

  if (container) {

    const c = getAt(value, container);
    const left = Array.isArray(c) ? c.length - 1 : isObj(c) ? Object.keys(c).length - 1 : 1;

    if (left === 0 && n.role !== 'property') {

      text = removeAt(text, container);

    }

  }

  const parentSchema = n.mapPath ? n.mapPath.slice(0, -1) : n.arrayPath ? n.arrayPath.slice(0, -1) : n.path.slice(0, -1);
  return { text, select: parentSchema };

}

//
// Move a keyed child or an array member up/down among its siblings.
//
export function moveNode(text: string, value: unknown, n: TreeNode, delta: number): EditResult | null {

  if (n.mapPath && n.key !== undefined) {

    const map = getAt(value, n.mapPath) as Obj;
    const keys = Object.keys(map), i = keys.indexOf(n.key), j = i + delta;

    if (j < 0 || j >= keys.length) {

      return null;

    }

    [keys[i], keys[j]] = [keys[j], keys[i]];
    const next: Obj = {};

    for (const k of keys) {

      next[k] = map[k];

    }

    return { text: setAt(text, n.mapPath, next), select: n.path };

  }

  if (n.arrayPath && n.index !== undefined) {

    const arr = [...(getAt(value, n.arrayPath) as unknown[])], i = n.index, j = i + delta;

    if (j < 0 || j >= arr.length) {

      return null;

    }

    [arr[i], arr[j]] = [arr[j], arr[i]];
    return { text: setAt(text, n.arrayPath, arr), select: [...n.arrayPath, j] };

  }

  return null;

}

//
// Move a keyed child to sit before another sibling (drag and drop).
//
export function moveBefore(text: string, value: unknown, n: TreeNode, beforeKey: string | null): EditResult | null {

  if (!n.mapPath || n.key === undefined) {

    return null;

  }

  const map = getAt(value, n.mapPath) as Obj;
  const keys = Object.keys(map).filter((k) => k !== n.key);
  const at = beforeKey === null ? keys.length : keys.indexOf(beforeKey);
  keys.splice(at < 0 ? keys.length : at, 0, n.key);
  const next: Obj = {};

  for (const k of keys) {

    next[k] = map[k];

  }

  return { text: setAt(text, n.mapPath, next), select: n.path };

}

export function duplicateNode(text: string, value: unknown, n: TreeNode): EditResult | null {

  if (n.mapPath && n.key !== undefined) {

    const map = getAt(value, n.mapPath) as Obj;
    const name = uniqueKey(map, `${n.key}Copy`);
    const keys = Object.keys(map);
    return { text: setAt(text, [...n.mapPath, name], structuredClone(map[n.key]), keys.indexOf(n.key) + 1), select: [...n.mapPath, name], rename: true };

  }

  if (n.arrayPath && n.index !== undefined) {

    const arr = [...(getAt(value, n.arrayPath) as unknown[])];
    arr.splice(n.index + 1, 0, structuredClone(arr[n.index]));
    return { text: setAt(text, n.arrayPath, arr), select: [...n.arrayPath, n.index + 1] };

  }

  return null;

}

//
// All local definitions as ref targets.
//
export function definitionTargets(value: unknown): { ref: string; name: string }[] {

  const out: { ref: string; name: string }[] = [];

  for (const key of ['$defs', 'definitions']) {

    const m = getAt(value, [key]);

    if (isObj(m)) {

      for (const k of Object.keys(m)) {

        out.push({ ref: `#/${key}/${escapePtr(k)}`, name: k });

      }

    }

  }

  return out;

}
