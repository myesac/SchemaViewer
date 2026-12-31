// ----------------------------------------------------------------------------------
//  Name:    optimiser-steps.ts
//  Author:  Mark Casey
//
//  Purpose: The changes the Schema Optimiser can make. The ones that are on by default do
//           not change which data is valid.
//
//  Exported API:
//   • StepId                       → type
//   • StepResult                   → interface
//   • STEPS                        → constant
//   • DEFAULT_STEPS                → constant
//   • isKnownDraft()               → boolean
//   • runStep()                    → StepResult
//   • optimise()                   → unknown
//   • sameWhenExpanded()           → boolean
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { draftUri, DRAFTS, olderDraft, type Draft } from './drafts';
import { decodePointer, encodePointer } from './json-paths';
import { resolveLocalRef } from './sample';
import { findRefs } from './schema-edits';
import { defsKeyFor, isObj, type Obj, type Seg } from './schema-model';
import { mapSubschemas } from './schema-walk';

// ── Types ──────────────────────────────────────────────────
export type StepId = 'no-effect' | 'unwrap' | 'share' | 'unused' | 'schema-uri';

export interface StepResult {
  value:  unknown;
  paths:  Seg[][];               // the places in the schema it was given that change
  made:   string[];              // definitions that were added
}

// ── Constants ──────────────────────────────────────────────
export const STEPS: { id: StepId; label: string; detail: string; safe: boolean }[] = [
  { id: 'no-effect', label: 'Remove rules that do nothing', detail: 'Such as "minLength": 0, an empty "required" list and repeated values in an "enum".', safe: true },
  { id: 'unwrap', label: 'Unwrap single choices', detail: 'An allOf, anyOf or oneOf that holds one schema and nothing beside it becomes that schema.', safe: true },
  { id: 'share', label: 'Share repeated parts', detail: 'A part that is written out more than once becomes one definition, used through $ref.', safe: true },
  { id: 'unused', label: 'Remove unused definitions', detail: 'Nothing in this schema refers to them. Check first that no other file does.', safe: false },
  { id: 'schema-uri', label: 'Correct $schema', detail: 'Sets it to the draft chosen in the Schema panel. Check first that this is the draft you mean.', safe: false },
];

export const DEFAULT_STEPS: StepId[] = STEPS.filter((s) => s.safe).map((s) => s.id);

// Parts smaller than this, in characters without spaces, are clearer where they are.
const MIN_SHARED = 80;
// About what a $ref takes.
const REF_SIZE = 40;

const ID_KEYS = ['$id', '$anchor', '$dynamicAnchor', '$recursiveAnchor'];
const NOTHING: Omit<StepResult, 'value'> = { paths: [], made: [] };

// ── Helpers ────────────────────────────────────────────────
//
// The places a $ref points into. Moving what is around them would break the $ref.
//
function refTargets(root: unknown): Set<string> {

  const around = new Set<string>();

  for (const { ref } of findRefs(root)) {

    const segs = decodePointer(ref.slice(ref.indexOf('#') + 1));

    for (let i = 1; ref.includes('#') && i < segs.length; i++) {

      around.add(encodePointer(segs.slice(0, i)));

    }

  }

  return around;

}

// A subschema with its own $id is a document of its own: its $refs start from there.
const isOwnDocument = (s: Obj, path: Seg[]) => path.length > 0 && typeof s.$id === 'string';

//
// Rebuilds a schema from the inside out, changing each subschema with fn.
//
function rebuild(root: unknown, draft: Draft, fn: (s: Obj, path: Seg[]) => unknown): unknown {

  const go = (s: unknown, path: Seg[]): unknown => {

    if (!isObj(s) || isOwnDocument(s, path)) {

      return s;

    }

    return fn(mapSubschemas(s, draft, (sub, step) => go(sub, [...path, ...step])), path);

  };

  return go(root, []);

}

// ── Rules that do nothing ──────────────────────────────────
function removeNoEffect(root: unknown, draft: Draft): StepResult {

  const paths: Seg[][] = [];

  const value = rebuild(root, draft, (s, path) => {

    const out = { ...s };

    for (const k of ['minLength', 'minItems', 'minProperties']) {

      if (out[k] === 0) {

        delete out[k];

      }

    }

    if (out.uniqueItems === false) {

      delete out.uniqueItems;

    }

    if (Array.isArray(out.required) && !out.required.length) {

      delete out.required;

    }

    if (Array.isArray(out.enum)) {

      const seen = new Set<string>();
      const values = out.enum.filter((v) => !seen.has(canonical(v)) && seen.add(canonical(v)));

      if (values.length < out.enum.length) {

        out.enum = values;

      }

    }

    if (Object.keys(out).length === Object.keys(s).length && out.enum === s.enum) {

      return s;

    }

    paths.push(path);
    return out;

  });

  return { value, paths, made: [] };

}

// ── Single choices ─────────────────────────────────────────
function unwrapSingles(root: unknown, draft: Draft): StepResult {

  const paths: Seg[][] = [], targets = refTargets(root);

  const value = rebuild(root, draft, (s, path) => {

    const [key, ...others] = Object.keys(s);
    const list = s[key];

    if (!path.length || others.length || !['allOf', 'anyOf', 'oneOf'].includes(key) || !Array.isArray(list) || list.length !== 1 || targets.has(encodePointer(path))) {

      return s;

    }

    paths.push(path);
    return list[0];

  });

  return { value, paths, made: [] };

}

// ── Repeated parts ─────────────────────────────────────────
//
// A value as text that is the same for equal values, whatever the order of their properties.
//
function canonical(v: unknown, known?: WeakMap<object, string>): string {

  if (!v || typeof v !== 'object') {

    return JSON.stringify(v);

  }

  let text = known?.get(v);

  if (text === undefined) {

    text = Array.isArray(v) ? `[${v.map((x) => canonical(x, known)).join()}]`
      : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Obj)[k], known)}`).join()}}`;
    known?.set(v, text);

  }

  return text;

}

function hasOwnIds(s: Obj, draft: Draft): boolean {

  let found = ID_KEYS.some((k) => k in s);
  mapSubschemas(s, draft, (sub) => {

    found ||= isObj(sub) && hasOwnIds(sub, draft);
    return sub;

  });
  return found;

}

//
// A name for a shared part, from the properties it was used for: their name if it is the same
// everywhere, else the words they end or start with, else what the part looks like.
//
function nameFor(used: Set<string>, s: Obj): string {

  const clean = (n: string) => n.replace(/[^\w.-]+/g, '_');
  const names = [...used];

  if (names.length === 1) {

    return clean(names[0]);

  }

  if (names.length) {

    const words = names.map((n) => n.split(/[_\-\s.]+/));

    const shared = (at: (w: string[], i: number) => string | undefined) => {

      const out: string[] = [];

      for (let i = 0; at(words[0], i) !== undefined && words.every((w) => at(w, i) === at(words[0], i)); i++) {

        out.push(at(words[0], i)!);

      }

      return out;

    };

    const end = shared((w, i) => w[w.length - 1 - i]).reverse().join('_');
    const start = shared((w, i) => w[i]).join('_');
    const best = end || start;

    if (best.length > 3) {

      return clean(best);

    }

  }

  const type = typeof s.type === 'string' ? s.type : 'schema';
  return clean([...Object.keys(isObj(s.properties) ? s.properties : {}).slice(0, 2), type].join('_'));

}

function shareRepeated(root: unknown, draft: Draft): StepResult {

  // In Draft-07 everything beside a $ref is ignored, definitions included.
  if (!isObj(root) || (draft === 'draft-07' && '$ref' in root)) {

    return { value: root, ...NOTHING };

  }

  const defsKey = defsKeyFor(draft, root);
  const existing = isObj(root[defsKey]) ? root[defsKey] : {};
  const targets = refTargets(root), texts = new WeakMap<object, string>();
  const found = new Map<string, { count: number; names: Set<string>; home?: string }>();

  const isDef = (path: Seg[]) => path.length === 2 && path[0] === defsKey;

  //
  // The text of a part that may be shared, or undefined. A part that a $ref points into has to stay
  // where it is; as a definition it can still be the one the others use.
  //
  const keyOf = (s: Obj, path: Seg[]): string | undefined => {

    const text = path.length ? canonical(s, texts) : '';

    if (text.length < MIN_SHARED || (ID_KEYS.some((k) => text.includes(`"${k}":`)) && hasOwnIds(s, draft))) {

      return undefined;

    }

    const home = found.get(text)?.home;
    return !targets.has(encodePointer(path)) || (isDef(path) && (home === undefined || home === path[1])) ? text : undefined;

  };

  // Counts each part. What is inside a repeated part is counted once, as it will exist once.
  const countIn = (s: unknown, path: Seg[]) => {

    if (!isObj(s) || isOwnDocument(s, path)) {

      return;

    }

    const key = keyOf(s, path);

    if (key) {

      const f = found.get(key) ?? { count: 0, names: new Set<string>() };
      found.set(key, f); f.count++;

      if (isDef(path)) {

        f.home ??= String(path[1]);

      } else if (path[path.length - 2] === 'properties') {

        f.names.add(String(path[path.length - 1]));

      }

      if (f.count > 1) {

        return;

      }

    }

    mapSubschemas(s, draft, (sub, step) => {

      countIn(sub, [...path, ...step]);
      return sub;

    });

  };

  countIn(root, []);

  const paths: Seg[][] = [], made: string[] = [], added: Obj = {};
  const worth = (text: string, count: number) => count > 1 && (count - 1) * text.length > count * REF_SIZE;

  const freeName = (base: string) => {

    let name = base;

    for (let i = 2; name in existing || name in added; i++) {

      name = `${base}_${i}`;

    }

    return name;

  };

  const build = (s: unknown, path: Seg[]): unknown => {

    if (!isObj(s) || isOwnDocument(s, path)) {

      return s;

    }

    const inside = () => mapSubschemas(s, draft, (sub, step) => build(sub, [...path, ...step]));
    const key = keyOf(s, path), f = key ? found.get(key) : undefined;

    if (!key || !f || !worth(key, f.count) || (isDef(path) && f.home === path[1])) {

      return inside();

    }

    paths.push(path);

    if (f.home === undefined) {

      const name = freeName(nameFor(f.names, s));
      f.home = name; added[name] = {}; made.push(name);
      added[name] = inside();

    }

    return { $ref: '#' + encodeURI(encodePointer([defsKey, f.home])) };

  };

  const value = build(root, []) as Obj;
  return { value: made.length ? { ...value, [defsKey]: { ...(value[defsKey] as Obj | undefined), ...added } } : value, paths, made };

}

// ── Unused definitions ─────────────────────────────────────
function removeUnused(root: unknown, draft: Draft): StepResult {

  if (!isObj(root)) {

    return { value: root, ...NOTHING };

  }

  const groups = ['$defs', 'definitions'].filter((k) => isObj(root[k]));
  const defs = groups.flatMap((g) => Object.entries(root[g] as Obj).map(([name, s]) => ({ path: [g, name], s, id: encodePointer([g, name]) })));
  const outside = Object.fromEntries(Object.entries(root).filter(([k]) => !groups.includes(k)));
  // The definitions a value refers to. A $ref to a whole group needs all of it.
  const usedBy = (v: unknown) => findRefs(v).map((r) => decodePointer(r.ref.slice(r.ref.indexOf('#') + 1)))
    .flatMap((segs) => (segs.length === 1 && groups.includes(segs[0]) ? defs.filter((d) => d.path[0] === segs[0]).map((d) => d.id) : [encodePointer(segs.slice(0, 2))]));
  // One with an $id or anchor can be used by that name.
  const todo = [...usedBy(outside), ...defs.filter((d) => isObj(d.s) && hasOwnIds(d.s, draft)).map((d) => d.id)];
  const used = new Set<string>();

  for (let id = todo.pop(); id !== undefined; id = todo.pop()) {

    if (!used.has(id)) {

      used.add(id);
      todo.push(...usedBy(defs.find((d) => d.id === id)?.s));

    }

  }

  const paths = defs.filter((d) => !used.has(d.id)).map((d) => d.path);
  const value: Obj = { ...root };

  for (const g of groups) {

    const left = Object.entries(root[g] as Obj).filter(([name]) => used.has(encodePointer([g, name])));

    if (left.length) {

      value[g] = Object.fromEntries(left);

    } else if (Object.keys(root[g] as Obj).length) {

      delete value[g];

    }

  }

  return { value: paths.length ? value : root, paths, made: [] };

}

// ── $schema ────────────────────────────────────────────────
//
// True when $schema is exactly one of the drafts there are, supported here or older.
//
export function isKnownDraft(uri: unknown): boolean {

  const plain = (u: string) => u.replace(/^https?:/, '').replace(/#$/, '');
  return typeof uri === 'string' && (DRAFTS.some((d) => plain(d.uri) === plain(uri)) || !!olderDraft({ $schema: uri }));

}

function correctSchemaUri(root: unknown, draft: Draft): StepResult {

  return !isObj(root) || isKnownDraft(root.$schema) ? { value: root, ...NOTHING } : { value: '$schema' in root ? { ...root, $schema: draftUri(draft) } : { $schema: draftUri(draft), ...root }, paths: [['$schema']], made: [] };

}

// ── Running them ───────────────────────────────────────────
const RUN: Record<StepId, (root: unknown, draft: Draft) => StepResult> = {
  'no-effect': removeNoEffect, unwrap: unwrapSingles, share: shareRepeated, unused: removeUnused, 'schema-uri': correctSchemaUri,
};

export const runStep = (id: StepId, root: unknown, draft: Draft): StepResult => RUN[id](root, draft);

//
// The schema after the chosen steps, in the order of STEPS. The schema given is not changed.
//
export const optimise = (root: unknown, draft: Draft, steps: StepId[]): unknown =>
  STEPS.filter((s) => steps.includes(s.id)).reduce((value, s) => RUN[s.id](value, draft).value, root);

// ── Proof ──────────────────────────────────────────────────
//
// True when a schema is the other one with parts replaced by a $ref to exactly the same part, so
// that both have the same rules everywhere. Definitions that were added are looked at where they are used.
//
export function sameWhenExpanded(before: unknown, after: unknown): boolean {

  // Pairs already compared, as definitions can refer to each other.
  const seen = new WeakMap<object, Set<unknown>>();

  const same = (a: unknown, b: unknown, path: Seg[]): boolean => {

    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {

      return a === b;

    }

    if (seen.get(a)?.has(b)) {

      return true;

    }

    seen.set(a, (seen.get(a) ?? new Set()).add(b));

    if (isObj(b) && typeof b.$ref === 'string' && !(isObj(a) && a.$ref === b.$ref)) {

      return Object.keys(b).length === 1 && same(a, resolveLocalRef(after, b.$ref), path);

    }

    if (Array.isArray(a) !== Array.isArray(b)) {

      return false;

    }

    // Only the root can have more: the group of definitions, or definitions in it.
    const more = Object.keys(b).filter((k) => !(k in a));
    const mayHaveMore = path.length === 0 ? more.every((k) => ['$defs', 'definitions'].includes(k)) : path.length === 1 && ['$defs', 'definitions'].includes(String(path[0]));
    return (!more.length || mayHaveMore) && Object.keys(a).every((k) => k in b && same((a as Obj)[k], (b as Obj)[k], [...path, k]));

  };

  return same(before, after, []);

}
