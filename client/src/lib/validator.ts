// ----------------------------------------------------------------------------------
//  Name:    validator.ts
//  Author:  Mark Casey
//
//  Purpose: Ajv-based validation of schema and data with plain-English messages mapped
//           to text positions.
//
//  Exported API:
//   • Severity                     → type
//   • Problem                      → interface
//   • ValidationResult             → interface
//   • parseJson()                  → function
//   • friendly()                   → function
//   • validateAll()                → function
//   • Validate                     → type
//   • compileSchema()              → { validate, errors, loading }
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import Ajv2019 from 'ajv/dist/2019';
import Ajv2020 from 'ajv/dist/2020';
import AjvDraft7 from 'ajv';
import type AjvCore from 'ajv/dist/core';
import type { ErrorObject } from 'ajv';
import addFormats from 'ajv-formats';
import { parse, parseTree, printParseErrorCode, type Node, type ParseError } from 'jsonc-parser';
import { draftUri, draftLabel, olderDraft, type Draft } from './drafts';
import { decodePointer, encodePointer, findKey, nodeRange, walk, type Range } from './json-paths';
import { getKeyword, kindFor, MAP_KINDS, type Kind } from './keywords';
import type { External } from './refs';
import { findRefs } from './schema-edits';
import { isObj, jsonType } from './schema-model';
import { listEntries } from './sample-lists';

export type Severity = 'error' | 'warning';
export interface Problem extends Range {
  id: string;
  severity: Severity;
  message: string;
  //
  // Where in the document (JSON Pointer).
  //
  path: string;
  //
  // For data errors: the property in that object which is missing or not allowed.
  //
  about?: string;
  //
  // For data errors: the schema rule that failed.
  //
  schemaPath?: string;
  keyword?: string;
  //
  // For data checked entry by entry: the name of the entry.
  //
  entry?: string;
  //
  // For the same: where it is inside the entry.
  //
  within?: string;
}

export interface ValidationResult {
  schemaProblems: Problem[];
  dataProblems: Problem[];
  //
  // null = schema could not be compiled
  //
  schemaUsable: boolean;
  //
  // null = no data to validate
  //
  dataValid: boolean | null;
  //
  // How many errors the data has; dataProblems holds the first MAX_PROBLEMS of them.
  //
  dataErrors: number;
  //
  // Set when every entry of a list was checked, instead of the whole document.
  //
  entries: { total: number; invalid: number; wrong: string[] } | null;       // wrong: the names of the invalid ones
  // True while external $ref schemas are still loading (validation is postponed).
  loadingRefs: boolean;
}

// More than this is not useful to read, and slows the editor down.
const MAX_PROBLEMS = 1000;

function makeAjv(draft: Draft): AjvCore {

  const opts = { allErrors: true, strict: false, verbose: true, validateFormats: true } as const;
  const ajv: AjvCore = draft === '2020-12' ? new Ajv2020(opts) : draft === '2019-09' ? new Ajv2019(opts) : new AjvDraft7(opts);
  addFormats(ajv as never);
  return ajv;

}

interface Parsed { value: unknown; readonly tree: Node | undefined; errors: ParseError[] }

//
// Parses JSON, with every syntax error. The tree (for text positions) is slow to build for
// a large document, so it is made only when asked for.
//

export function parseJson(text: string): Parsed {

  const errors: ParseError[] = [];
  const o = { disallowComments: true, allowTrailingComma: false };
  let value: unknown;

  try {

    value = JSON.parse(text);

  } catch {

    value = parse(text, errors, o);

  }

  let tree: { node: Node | undefined } | undefined;
  return { value, errors, get tree() {

    return (tree ??= { node: parseTree(text, undefined, o) }).node;

  } };

}

const humanize = (code: string) => code.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).replace(/ ([A-Z])/g, (m) => m.toLowerCase());

function syntaxProblems(p: Parsed, prefix: string): Problem[] {

  return p.errors.map((e, i) => ({
    id: `${prefix}-syntax-${i}`, severity: 'error', path: '',
    message: `Syntax: ${humanize(printParseErrorCode(e.error))}`,
    offset: e.offset, length: Math.max(1, e.length),
  }));

}

const show = (v: unknown) => {

  const s = JSON.stringify(v); return s && s.length > 60 ? s.slice(0, 57) + '…' : s;

};

//
// Plain-English rewrite of an Ajv error.
//
export function friendly(e: ErrorObject): string {

  const p = e.params as Record<string, unknown>;

  switch (e.keyword) {
    case 'required': return `Missing required property "${p.missingProperty}"`;
    case 'additionalProperties': return `Property "${p.additionalProperty}" is not allowed here`;
    case 'unevaluatedProperties': return `Property "${p.unevaluatedProperty}" is not allowed (unevaluated)`;
    case 'type': return `Expected ${String(p.type).replace(/,/g, ' or ')}, but got ${jsonType(e.data)}`;
    case 'enum': return `Must be one of: ${(p.allowedValues as unknown[]).map(show).join(', ')}`;
    case 'const': return `Must be exactly ${show(p.allowedValue)}`;
    case 'pattern': return `Does not match pattern ${p.pattern}`;
    case 'format': return `Not a valid "${p.format}"`;
    case 'minLength': return `Too short: at least ${p.limit} characters required`;
    case 'maxLength': return `Too long: at most ${p.limit} characters allowed`;
    case 'minItems': return `Too few items: at least ${p.limit} required`;
    case 'maxItems': return `Too many items: at most ${p.limit} allowed`;
    case 'minProperties': return `Too few properties: at least ${p.limit} required`;
    case 'maxProperties': return `Too many properties: at most ${p.limit} allowed`;
    case 'minimum': case 'maximum': case 'exclusiveMinimum': case 'exclusiveMaximum':
      return `Must be ${p.comparison} ${p.limit}`;
    case 'multipleOf': return `Must be a multiple of ${p.multipleOf}`;
    case 'uniqueItems': return `Items ${p.j} and ${p.i} are duplicates`;
    case 'oneOf': return p.passingSchemas ? `Matches more than one option in oneOf (${(p.passingSchemas as number[]).join(', ')})` : 'Does not match any option in oneOf';
    case 'anyOf': return 'Does not match any option in anyOf';
    case 'not': return 'Must NOT match the "not" schema';
    case 'if': return `Does not match the "${p.failingKeyword}" branch of if/then/else`;
    case 'contains': return 'No item matches "contains"';
    case 'dependencies': case 'dependentRequired':
      return `"${p.property}" requires "${p.missingProperty}" to be present`;
    case 'propertyNames': return `Invalid property name "${p.propertyName}"`;
    case 'false schema': return 'Not allowed (schema is false)';
    default: return (e.message ?? 'Invalid').replace(/^./, (c) => c.toUpperCase());
  }

}

//
// The property an error of an object is about, when it is about one.
//
function propertyOf(e: ErrorObject): string | undefined {

  const p = e.params as Record<string, string | undefined>;
  return p.missingProperty ?? p.additionalProperty ?? p.unevaluatedProperty;

}

function locateError(e: ErrorObject, tree: Node | undefined, prefix: string[] = []): Range {

  const segs = [...prefix, ...decodePointer(e.instancePath)];
  const p = e.params as Record<string, string>;
  const keyName = p.additionalProperty ?? p.unevaluatedProperty ?? p.propertyName;

  if (keyName !== undefined) {

    const k = findKey(tree, segs, keyName);

    if (k) {

      return { offset: k.offset, length: k.length };

    }

  }

  return nodeRange(walk(tree, segs).node);

}

//
// Drop vague anyOf/oneOf meta-schema errors when a more specific error exists at or below the same path.
//
function pruneMetaErrors(errs: ErrorObject[]): ErrorObject[] {

  const combinators = ['anyOf', 'oneOf', 'if', '$ref', '$dynamicRef', '$recursiveRef'];
  const specific = errs.filter((e) => !combinators.includes(e.keyword));
  const pool = specific.length ? specific : errs;
  // One error per location is enough; the first is the most direct.
  const seen = new Set<string>();
  return pool.filter((e) => !seen.has(e.instancePath) && seen.add(e.instancePath));

}

//
// Warn about keywords this draft does not know (they are silently ignored by validators).
//
function lintKeywords(value: unknown, tree: Node | undefined, draft: Draft): Problem[] {

  const out: Problem[] = [];

  const visitSchema = (v: unknown, path: string[]) => {

    if (!v || typeof v !== 'object' || Array.isArray(v)) {

      return;

    }

    for (const [key, sub] of Object.entries(v as Record<string, unknown>)) {

      const kw = getKeyword(key);
      const here = [...path, key];

      if (!kw || !kw.drafts.includes(draft)) {

        if (key.startsWith('x-') || (kw === undefined && path.length > 0 && !looksLikeKeyword(key))) {

          continue;

        }

        const k = findKey(tree, path, key);
        const msg = kw
          ? `"${key}" is not part of ${draftLabel(draft)} and will be ignored${kw.replacedBy ? `. Use ${kw.replacedBy} instead` : ''}`
          : `Unknown keyword "${key}": validators ignore it`;
        out.push({ id: `lint-${here.join('/')}`, severity: 'warning', message: msg, path: '/' + here.join('/'), keyword: key,
          ...(k ? { offset: k.offset, length: k.length } : nodeRange(tree)) });
        continue;

      }

      visitValue(kindFor(kw, draft), sub, here);

    }

  };

  const visitValue = (kind: Kind, v: unknown, path: string[]) => {

    if (kind === 'schema') {

      visitSchema(v, path);

    } else if (kind === 'schemaArray' && Array.isArray(v)) {

      v.forEach((s, i) => visitSchema(s, [...path, String(i)]));

    } else if (kind === 'items') {

      Array.isArray(v) ? v.forEach((s, i) => visitSchema(s, [...path, String(i)])) : visitSchema(v, path);

    } else if (MAP_KINDS.includes(kind) && v && typeof v === 'object' && !Array.isArray(v)) {

      for (const [k, s] of Object.entries(v)) {

        if (kind === 'schemaMap' || (kind === 'dependencies' && !Array.isArray(s))) {

          visitSchema(s, [...path, k]);

        }

      }

    }

  };

  visitSchema(value, []);
  return out;

}

// At the root we flag every unknown key; deeper down only things that look like a typo of a keyword ($-prefixed or camelCase near-miss).
const looksLikeKeyword = (k: string) => k.startsWith('$');

const STORED = '_assets';
const NO_EXTERNALS: Record<string, External> = Object.freeze({}) as Record<string, External>;
export type Validate = ((d: unknown) => boolean) & { errors?: ErrorObject[] | null };

// The last schema checked and compiled. Compiling is the slow part (about a second for a
// 200 KB schema), so edits to the data alone reuse it.
let schemaCache: {
  key:        string;
  externals:  Record<string, External>;
  problems:   Problem[];
  usable:     boolean;
  loadingRefs: boolean;
  validate:   Validate | null;
} | null = null;

//
// @param baseUri - URI of the open file (see baseUriFor); relative $refs resolve against it
// @param listId  - check every entry of this list (see listEntries), not the whole document
// @param max     - how many data errors to list; all are counted
//
export function validateAll(schemaText: string, dataText: string, draft: Draft, externals: Record<string, External> = NO_EXTERNALS, baseUri?: string, listId = '', max = MAX_PROBLEMS): ValidationResult {

  const key = `${draft}\u0000${baseUri ?? ''}\u0000${schemaText}`;

  if (schemaCache && schemaCache.key === key && schemaCache.externals === externals) {

    const c = schemaCache;
    return withData({ schemaProblems: [...c.problems], dataProblems: [], schemaUsable: c.usable, dataValid: null, dataErrors: 0, entries: null, loadingRefs: c.loadingRefs }, dataText, c.validate, listId, max);

  }

  const result: ValidationResult = { schemaProblems: [], dataProblems: [], schemaUsable: false, dataValid: null, dataErrors: 0, entries: null, loadingRefs: false };
  const s = parseJson(schemaText);
  result.schemaProblems.push(...syntaxProblems(s, 'schema'));

  if (s.errors.length) {

    return withData(result, dataText, null);

  }

  if (typeof s.value !== 'boolean' && (typeof s.value !== 'object' || s.value === null || Array.isArray(s.value))) {

    result.schemaProblems.push({ id: 'schema-root', severity: 'error', message: 'A schema must be an object or a boolean', path: '', ...nodeRange(s.tree) });
    return withData(result, dataText, null);

  }

  const ajv = makeAjv(draft);
  // The selected draft always wins, so validate with its meta-schema URI.
  const schema = typeof s.value === 'object' ? { ...(s.value as object), $schema: draftUri(draft) } : s.value;

  if (!ajv.validateSchema(schema as never)) {

    for (const e of pruneMetaErrors(ajv.errors ?? [])) {

      result.schemaProblems.push({ id: `meta-${e.instancePath}-${e.keyword}-${result.schemaProblems.length}`, severity: 'error',
        message: friendly(e), path: e.instancePath, keyword: e.keyword, ...locateError(e, s.tree) });

    }

  }

  const older = olderDraft(s.value);

  if (older) {

    const at = nodeRange(walk(s.tree, ['$schema']).node);
    result.schemaProblems.push({ id: 'older-draft', severity: 'warning', path: '/$schema', keyword: '$schema', ...at,
      message: `This schema is written for ${older}, which is checked here as ${draftLabel(draft)}. Some rules can work differently` });

  }

  result.schemaProblems.push(...lintKeywords(s.value, s.tree, draft));

  // A problem with an external document, shown at the $ref that needs it.
  const externalProblem = (uri: string, message: string) => {

    const tail = uri.replace(/^unresolvable:/, '').split('/').pop() ?? uri;
    const at = findRefs(s.value).find((r) => r.ref.split('#')[0].endsWith(tail));
    const k = at ? walk(s.tree, at.path.map(String)).node : undefined;
    result.schemaProblems.push({ id: `ext-${uri}`, severity: 'error', path: at ? '/' + at.path.join('/') : '',
      message, ...(k ? { offset: k.offset, length: k.length } : nodeRange(s.tree)) });

  };

  // External documents referenced by $ref.
  for (const [uri, ext] of Object.entries(externals)) {

    // Another document may have brought it along already, under its $id.
    const known = uri in ajv.schemas || uri in ajv.refs;

    if (ext.status === 'ok' && !known && ext.schema && typeof ext.schema === 'object') {

      const clone = { ...(ext.schema as object) } as Record<string, unknown>;
      delete clone.$schema;

      try {

        ajv.addSchema(clone as never, uri, undefined, false);

      } catch (e) {

        externalProblem(uri, `Cannot use the schema ${ext.path ?? uri}: ${(e as Error).message}`);

      }

    } else if (ext.status === 'error') {

      externalProblem(uri, `External $ref not loaded: ${ext.error}`);

    }

  }

  const loading = Object.values(externals).some((e) => e.status === 'loading');
  result.loadingRefs = loading;

  let validate: Validate | undefined;

  if (!loading && !result.schemaProblems.some((p) => p.severity === 'error')) {

    try {

      // Give an $id-less schema its file URI so relative $refs to other files resolve.
      const root = baseUri && isObj(schema) && typeof (schema as Record<string, unknown>).$id !== 'string' ? { $id: baseUri, ...schema } : schema;
      validate = ajv.compile(root as never); result.schemaUsable = true;

    } catch (err) {

      result.schemaProblems.push({ id: 'compile', severity: 'error', path: '', message: `Cannot compile schema: ${(err as Error).message}`, ...nodeRange(s.tree) });

    }

  }

  schemaCache = { key, externals, problems: [...result.schemaProblems], usable: result.schemaUsable, loadingRefs: loading, validate: validate ?? null };
  return withData(result, dataText, validate ?? null, listId, max);

}

//
// The function that checks data against a schema, or the errors that prevent it. Takes many seconds
// for a very large schema.
//
export function compileSchema(schemaText: string, draft: Draft, externals: Record<string, External> = NO_EXTERNALS, baseUri?: string) {

  // Forget the schema of an earlier call with an error, as one with syntax errors is not remembered.
  schemaCache = null;
  const r = validateAll(schemaText, '', draft, externals, baseUri);
  return { validate: (schemaCache as { validate: Validate | null } | null)?.validate ?? null, errors: r.schemaProblems.filter((p) => p.severity === 'error').map((p) => p.message), loading: r.loadingRefs };

}

//
// The tool that stores the definitions adds "_assets" to them. That is not a mistake in the data, so
// it is left out when the schema does not know it.
//
function withoutAssets(value: unknown, errors: Validate['errors']): unknown {

  const unknown = errors?.some((e) => !e.instancePath && [e.params.additionalProperty, e.params.unevaluatedProperty].includes(STORED));
  return unknown && isObj(value) ? Object.fromEntries(Object.entries(value).filter(([k]) => k !== STORED)) : null;

}

function withData(result: ValidationResult, dataText: string, validate: Validate | null, listId = '', max = MAX_PROBLEMS): ValidationResult {

  if (!dataText.trim()) {

    return result;

  }

  const d = parseJson(dataText);
  result.dataProblems.push(...syntaxProblems(d, 'data'));

  if (d.errors.length) {

    result.dataValid = false; result.dataErrors = d.errors.length; return result;

  }

  if (!validate) {

    return result;

  }

  const entries = listId ? listEntries(d.value, listId) : [];

  const check = (value: unknown, prefix: string[], entry?: string): boolean => {

    if (validate(value)) {

      return true;

    }

    const rest = withoutAssets(value, validate.errors);

    if (rest && validate(rest)) {

      return true;

    }

    for (const e of validate.errors ?? []) {

      if (result.dataErrors++ < max) {

        result.dataProblems.push({ id: `data-${result.dataErrors}`, severity: 'error', message: friendly(e), path: encodePointer(prefix) + e.instancePath, about: propertyOf(e),
          schemaPath: e.schemaPath, keyword: e.keyword, entry, within: entry === undefined ? undefined : e.instancePath, ...locateError(e, d.tree, prefix) });

      }

    }

    return false;

  };

  if (entries.length) {

    const wrong = entries.filter((e) => !check(e.value, e.path, e.name)).map((e) => e.name);
    result.entries = { total: entries.length, invalid: wrong.length, wrong };
    result.dataValid = wrong.length === 0;

  } else {

    result.dataValid = check(d.value, []);

  }

  return result;

}
