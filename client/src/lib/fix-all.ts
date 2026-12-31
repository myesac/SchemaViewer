// ----------------------------------------------------------------------------------
//  Name:    fix-all.ts
//  Author:  Mark Casey
//
//  Purpose: Corrects one cause of errors in every place it occurs: sets a value, or removes a
//           property the schema does not allow.
//
//  Exported API:
//   • Fix, FixRow, FixInput, Change → interfaces
//   • canFixAll()                  → boolean
//   • rowsFor()                    → FixRow[]
//   • fixFor()                     → Fix | null
//   • readInput()                  → { value } | { error } | null
//   • applyFixes()                 → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Node } from 'jsonc-parser';
import { decodePointer, encodePointer, walk } from './json-paths';
import type { ProblemGroup } from './problem-groups';
import { flatten, generateSample } from './sample';
import { getAt, isObj, typesOf, type Obj } from './schema-model';
import { typedPath } from './schema-paths';
import { parseJson, type Problem } from './validator';

// ── Types ──────────────────────────────────────────────────
// How a value is entered: from a list, or typed as a number, as text, or as JSON.
export type FixInput = { kind: 'choice'; options: unknown[] } | { kind: 'number'; integer: boolean } | { kind: 'text' } | { kind: 'json' };

export interface FixRow {
  file?: string;                       // its path, when several files are corrected
  place: string;                       // JSON Pointer to the value
  name:  string;                       // the entry, and the place in it when there can be several
  codes: string[];                     // what the place is called in a spreadsheet: its entry, or its file
  now:   unknown;                      // the value now; undefined = there is none
}

export interface Fix {
  remove:  boolean;                    // the property goes; otherwise it gets a value
  what:    string;                     // the property, for people
  input:   FixInput;
  suggest: string;                     // a first value, as it would be typed; '' = none
  rows:    FixRow[];
}

// One place to change; without a value the property is removed.
export interface Change { file?: string; place: string; value?: unknown }

// ── Which causes ───────────────────────────────────────────
const MISSING = ['required', 'dependentRequired', 'dependencies'];
const NOT_ALLOWED = ['additionalProperties', 'unevaluatedProperties'];
const VALUE = ['type', 'enum', 'const', 'pattern', 'format', 'minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf'];

// The part of the schema that describes the value to set.
function ruleFor(p: Problem, schema: unknown): Obj {

  const around = getAt(schema, typedPath(schema, decodePointer(p.schemaPath).slice(0, -1)));
  const owner = flatten(schema, around);
  const rule = p.about === undefined ? owner : isObj(owner) && isObj(owner.properties) ? flatten(schema, owner.properties[p.about]) : undefined;
  return isObj(rule) ? rule : {};

}

function inputFor(rule: Obj): FixInput {

  const types = typesOf(rule), some = types.filter((t) => t !== 'null');
  const orNull = types.includes('null') ? [null] : [];

  if ('const' in rule) {

    return { kind: 'choice', options: [rule.const] };

  }

  if (Array.isArray(rule.enum)) {

    return { kind: 'choice', options: rule.enum };

  }

  if (types.length && (!some.length || (some.length === 1 && some[0] === 'boolean'))) {

    return { kind: 'choice', options: [...(some.length ? [true, false] : []), ...orNull] };

  }

  if (!orNull.length && some.length && some.every((t) => t === 'number' || t === 'integer')) {

    return { kind: 'number', integer: !some.includes('number') };

  }

  return types.length === 1 && types[0] === 'string' ? { kind: 'text' } : { kind: 'json' };

}

//
// Whether setting or removing one value can correct this cause.
//
export function canFixAll({ problems: [first] }: ProblemGroup): boolean {

  const keyword = first.keyword ?? '';
  return !!first.schemaPath && (first.about === undefined ? VALUE.includes(keyword) && first.path !== '' : [...NOT_ALLOWED, ...MISSING].includes(keyword));

}

//
// The places of a cause, each once.
// @param value - the data the problems were found in
//
export function rowsFor(group: ProblemGroup, value: unknown): FixRow[] {

  const rows = new Map<string, FixRow>();

  for (const p of group.problems) {

    const segs = [...decodePointer(p.path), ...(p.about === undefined ? [] : [p.about])];
    const place = encodePointer(segs), inside = decodePointer(p.within ?? p.path);
    // Items of a list have the same property in several places of one entry.
    const at = inside.some((s) => /^\d+$/.test(s)) || p.entry === undefined ? inside.reduce((out, s) => (/^\d+$/.test(s) ? `${out}[${s}]` : out ? `${out}.${s}` : s), '') : '';
    rows.set(place, { place, name: [p.entry, at].filter(Boolean).join(' › ') || 'The whole file', codes: p.entry ? [...new Set([p.entry, p.entry.split(' › ')[0]])] : [], now: getAt(value, typedPath(value, segs)) });

  }

  return [...rows.values()];

}

//
// @param value - the data the problems were found in
// @returns {Fix | null} - null when the cause cannot be corrected by setting or removing one value
//
export function fixFor(group: ProblemGroup, schema: unknown, value: unknown): Fix | null {

  const [first] = group.problems;
  const remove = NOT_ALLOWED.includes(first.keyword ?? '');

  if (!canFixAll(group)) {

    return null;

  }

  const rule = remove ? {} : ruleFor(first, schema), input = inputFor(rule);
  const types = typesOf(rule);
  const sample = input.kind === 'json' && (types.includes('object') || types.includes('array')) ? JSON.stringify(generateSample(schema, rule, { mode: 'required' })) : '';
  return { remove, what: first.about ?? decodePointer(first.path).at(-1)!, input, rows: rowsFor(group, value),
    suggest: input.kind === 'choice' && input.options.length === 1 ? JSON.stringify(input.options[0]) : sample };

}

// ── Values ─────────────────────────────────────────────────
//
// Reads what was typed or chosen. A choice is held as JSON.
// @returns null when nothing was entered
//
export function readInput(typed: string, input: FixInput): { value: unknown } | { error: string } | null {

  if (!typed.trim()) {

    return null;

  }

  if (input.kind === 'text') {

    return { value: typed };

  }

  if (input.kind === 'number') {

    const n = Number(typed);
    return Number.isFinite(n) && (!input.integer || Number.isInteger(n)) ? { value: n } : { error: input.integer ? 'Enter a whole number' : 'Enter a number' };

  }

  try {

    return { value: JSON.parse(typed) };

  } catch {

    // Text needs no quotes, but what starts like JSON has to be complete.
    return /^\s*["[{]/.test(typed) ? { error: 'This is not complete JSON. Check the quotes and brackets.' } : { value: typed };

  }

}

// ── Changing the text ──────────────────────────────────────
const endOf = (n: Node) => n.offset + n.length;

// The spaces in front of the line at this place, or null when something else comes before it.
function indentAt(text: string, offset: number): string | null {

  const before = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset);
  return /^\s*$/.test(before) && offset > before.length ? before : null;

}

//
// Makes all changes in one go. The rest of the text keeps its layout.
// @param changes - the places, each in another object or list; without a value the property is removed
//
export function applyFixes(text: string, changes: Change[]): string {

  const { tree } = parseJson(text);
  const edits: { at: number; length: number; text: string }[] = [];

  for (const c of changes) {

    const segs = decodePointer(c.place), key = segs.at(-1)!;
    const parent = walk(tree, segs.slice(0, -1)), here = walk(tree, segs);

    if (!parent.complete || !parent.node) {

      continue;

    }

    const props = parent.node.children ?? [];

    if ('value' in c) {

      const written = (indent: string | null) => (indent === null ? JSON.stringify(c.value) : JSON.stringify(c.value, null, 2).replace(/\n/g, `\n${indent}`));

      if (here.complete && here.node) {

        const line = here.node.parent?.type === 'property' ? here.node.parent.offset : here.node.offset;
        edits.push({ at: here.node.offset, length: here.node.length, text: written(indentAt(text, line)) });

      } else if (parent.node.type === 'object') {

        const last = props.at(-1), indent = last ? indentAt(text, last.offset) : null;
        const added = `${JSON.stringify(key)}: ${written(indent)}`;
        edits.push(last ? { at: endOf(last), length: 0, text: indent === null ? `, ${added}` : `,\n${indent}${added}` }
          : { at: parent.node.offset, length: parent.node.length, text: `{ ${added} }` });

      }

    } else {

      const i = props.findIndex((x) => x.type === 'property' && x.children?.[0].value === key);

      if (i >= 0) {

        const from = i + 1 < props.length || !i ? props[i].offset : endOf(props[i - 1]);
        const to = i + 1 < props.length ? props[i + 1].offset : endOf(props[i]);
        edits.push(props.length === 1 ? { at: parent.node.offset, length: parent.node.length, text: '{}' } : { at: from, length: to - from, text: '' });

      }

    }

  }

  const out: string[] = [];
  let at = 0;

  for (const e of edits.sort((a, b) => a.at - b.at)) {

    out.push(text.slice(at, e.at), e.text);
    at = e.at + e.length;

  }

  return out.join('') + text.slice(at);

}
