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
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import Ajv2019 from 'ajv/dist/2019';
import Ajv2020 from 'ajv/dist/2020';
import AjvDraft7 from 'ajv';
import type AjvCore from 'ajv/dist/core';
import type { ErrorObject } from 'ajv';
import addFormats from 'ajv-formats';
import { parse, parseTree, printParseErrorCode, type Node, type ParseError } from 'jsonc-parser';
import { draftUri, draftLabel, type Draft } from './drafts';
import { decodePointer, findKey, nodeRange, walk, type Range } from './json-paths';
import { getKeyword, kindFor, MAP_KINDS, type Kind } from './keywords';
import type { External } from './refs';
import { findRefs } from './schema-edits';
import { isObj } from './schema-model';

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
  // For data errors: the schema rule that failed.
  //
  schemaPath?: string;
  keyword?: string;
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
  // True while external $ref schemas are still loading (validation is postponed).
  loadingRefs: boolean;
}

function makeAjv(draft: Draft): AjvCore {

  const opts = { allErrors: true, strict: false, verbose: true, validateFormats: true } as const;
  const ajv: AjvCore = draft === '2020-12' ? new Ajv2020(opts) : draft === '2019-09' ? new Ajv2019(opts) : new AjvDraft7(opts);
  addFormats(ajv as never);
  return ajv;

}

interface Parsed { value: unknown; tree: Node | undefined; errors: ParseError[] }

export function parseJson(text: string): Parsed {

  const errors: ParseError[] = [];
  const o = { disallowComments: true, allowTrailingComma: false };
  const value = parse(text, errors, o);
  return { value, tree: parseTree(text, undefined, o), errors };

}

const humanize = (code: string) => code.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).replace(/ ([A-Z])/g, (m) => m.toLowerCase());

function syntaxProblems(p: Parsed, prefix: string): Problem[] {

  return p.errors.map((e, i) => ({
    id: `${prefix}-syntax-${i}`, severity: 'error', path: '',
    message: `Syntax: ${humanize(printParseErrorCode(e.error))}`,
    offset: e.offset, length: Math.max(1, e.length),
  }));

}

const jsonType = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);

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

function locateError(e: ErrorObject, tree: Node | undefined): Range {

  const segs = decodePointer(e.instancePath);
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

const NO_EXTERNALS: Record<string, External> = Object.freeze({}) as Record<string, External>;
type Validate = ((d: unknown) => boolean) & { errors?: ErrorObject[] | null };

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
//
export function validateAll(schemaText: string, dataText: string, draft: Draft, externals: Record<string, External> = NO_EXTERNALS, baseUri?: string): ValidationResult {

  const key = `${draft}\u0000${baseUri ?? ''}\u0000${schemaText}`;

  if (schemaCache && schemaCache.key === key && schemaCache.externals === externals) {

    const c = schemaCache;
    return withData({ schemaProblems: [...c.problems], dataProblems: [], schemaUsable: c.usable, dataValid: null, loadingRefs: c.loadingRefs }, dataText, c.validate);

  }

  const result: ValidationResult = { schemaProblems: [], dataProblems: [], schemaUsable: false, dataValid: null, loadingRefs: false };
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
        message: `${friendly(e)}`, path: e.instancePath, keyword: e.keyword, ...locateError(e, s.tree) });

    }

  }

  result.schemaProblems.push(...lintKeywords(s.value, s.tree, draft));

  // External documents referenced by $ref.
  for (const [uri, ext] of Object.entries(externals)) {

    if (ext.status === 'ok' && ext.schema && typeof ext.schema === 'object') {

      const clone = { ...(ext.schema as object) } as Record<string, unknown>;
      delete clone.$schema;

      try {

        ajv.addSchema(clone as never, uri, undefined, false);

      } catch { /* already registered */ }

    } else if (ext.status === 'error') {

      const tail = uri.replace(/^unresolvable:/, '').split('/').pop() ?? uri;
      const at = findRefs(s.value).find((r) => r.ref.split('#')[0].endsWith(tail));
      const k = at ? walk(s.tree, at.path.map(String)).node : undefined;
      result.schemaProblems.push({ id: `ext-${uri}`, severity: 'error', path: at ? '/' + at.path.join('/') : '',
        message: `External $ref not loaded: ${ext.error}`, ...(k ? { offset: k.offset, length: k.length } : nodeRange(s.tree)) });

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
  return withData(result, dataText, validate ?? null);

}

function withData(result: ValidationResult, dataText: string, validate: Validate | null): ValidationResult {

  if (!dataText.trim()) {

    return result;

  }

  const d = parseJson(dataText);
  result.dataProblems.push(...syntaxProblems(d, 'data'));

  if (d.errors.length) {

    result.dataValid = false; return result;

  }

  if (!validate) {

    return result;

  }

  result.dataValid = validate(d.value);
  (validate.errors ?? []).forEach((e, i) => result.dataProblems.push({
    id: `data-${i}`, severity: 'error', message: friendly(e), path: e.instancePath, schemaPath: e.schemaPath, keyword: e.keyword,
    ...locateError(e, d.tree),
  }));
  return result;

}
