// ----------------------------------------------------------------------------------
//  Name:    optimiser-check.ts
//  Author:  Mark Casey
//
//  Purpose: Tests that an optimised schema accepts and refuses the same data as the original:
//           with the open data, with examples made from the schema, and with small mistakes put
//           into those. Also measures how long both take.
//
//  Exported API:
//   • CaseKind                     → type
//   • TestCase                     → interface
//   • CheckRow                     → interface
//   • Timing                       → interface
//   • OptimiserCheck               → type
//   • MAX_ENTRIES                  → constant
//   • makeCases()                  → TestCase[]
//   • compareSchemas()             → OptimiserCheck
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { ErrorObject } from 'ajv';
import type { Draft } from './drafts';
import { encodePointer } from './json-paths';
import type { External } from './refs';
import { generateSample, resolveLocalRef } from './sample';
import { listEntries } from './sample-lists';
import { isObj, type Obj, type Seg } from './schema-model';
import { compileSchema, parseJson, type Validate } from './validator';

// ── Types ──────────────────────────────────────────────────
export type CaseKind = 'Your data' | 'Generated examples' | 'Missing properties' | 'Unexpected properties' | 'Wrong types' | 'Limits' | 'Other values';

export interface TestCase { kind: CaseKind; what: string; value: unknown }

export interface CheckRow {
  kind:     CaseKind;
  total:    number;
  valid:    number;                        // how many the original accepts
  same:     number;                        // how many give the same result with both
  example?: { what: string; valid: boolean };
}

// In milliseconds, on this computer.
export interface Timing { prepare: [number, number]; check: [number, number]; cases: number }

export type OptimiserCheck =
  | { status: 'done'; rows: CheckRow[]; same: boolean; differs: string[]; tested: number; timing: Timing }
  | { status: 'failed'; reason: string };

// ── Constants ──────────────────────────────────────────────
export const MAX_ENTRIES = 200;            // of the open data
const MAX_PER_KIND = 150;
const ROUNDS = 5;
const ROUND_MS = 60;                       // long enough to measure
const TEST_MS = 12_000;                    // no more mistakes are tried after this
const TIMED_MS = 250;                      // the cases that are timed take about this long together
const MAX_PLACES_USED = 1000;
const MAX_FILLED = 20;                     // levels, as a schema can contain itself
const QUICK_MS = 1500;                     // preparing is measured again if it takes less

// ── Test cases ─────────────────────────────────────────────
// A copy with one value replaced or, without a value, removed. The rest is shared with the original.
function withChange(v: unknown, path: Seg[], change: { value: unknown } | null): unknown {

  if (!path.length) {

    return change?.value;

  }

  const [k, ...rest] = path;
  const copy = (Array.isArray(v) ? [...v] : { ...(v as Obj) }) as Obj;

  if (!rest.length && !change) {

    delete copy[k];

  } else {

    copy[k] = withChange((v as Obj)[k], rest, change);

  }

  return copy;

}

function placesIn(v: unknown, path: Seg[] = [], out: { path: Seg[]; value: unknown }[] = []) {

  out.push({ path, value: v });

  if (Array.isArray(v)) {

    // The items of a list are checked alike.
    v.slice(0, 2).forEach((x, i) => placesIn(x, [...path, i], out));

  } else if (isObj(v)) {

    Object.entries(v).forEach(([k, x]) => placesIn(x, [...path, k], out));

  }

  return out;

}

type Mistake = Omit<TestCase, 'value'> & { put: { value: unknown } | null };

// Mistakes to make at one place, not made yet.
function mistakesAt(path: Seg[], v: unknown): Mistake[] {

  const at = encodePointer(path) || 'the top level';
  const put = (kind: CaseKind, what: string, value: unknown): Mistake => ({ kind, what: `${at}: ${what}`, put: { value } });
  const out = [put('Wrong types', 'null', null), typeof v === 'string' ? put('Wrong types', 'a number instead of a text', 12.5) : put('Wrong types', 'a text instead', 'x')];

  if (path.length && typeof path[path.length - 1] === 'string') {

    out.push({ kind: 'Missing properties', what: `${at} is missing`, put: null });

  }

  if (isObj(v)) {

    out.push(put('Unexpected properties', 'a property that is not described', { ...v, unexpected_property: 1 }));

  } else if (Array.isArray(v)) {

    out.push(put('Limits', 'an empty list', []), put('Limits', 'a list with repeated items', Array.from({ length: 60 }, () => v[0] ?? null)));

  } else if (typeof v === 'string') {

    out.push(put('Limits', 'an empty text', ''), put('Limits', 'a very long text', 'x'.repeat(5000)), put('Other values', 'another text', `${v}?`));

  } else if (typeof v === 'number') {

    out.push(put('Limits', 'a very large number', 1e12), put('Limits', 'a negative number', -1e12), put('Limits', 'zero', 0), put('Other values', 'a fraction', v + 0.5));

  } else if (typeof v === 'boolean') {

    out.push(put('Other values', String(!v), !v));

  }

  return out;

}

// Some of a long list, spread evenly over it.
function spread<T>(list: T[], max: number): T[] {

  return list.length <= max ? list : Array.from({ length: max }, (_, i) => list[Math.floor((i * list.length) / max)]);

}

//
// Adds an example entry to each object that takes entries of any name, as generateSample() leaves
// those empty and what is inside them would not be tested.
//
function withEntries(root: unknown, schema: unknown, sample: unknown, depth = 0): unknown {

  const s = isObj(schema) && typeof schema.$ref === 'string' ? resolveLocalRef(root, schema.$ref) : schema;

  if (!isObj(s) || depth > MAX_FILLED) {

    return sample;

  }

  if (Array.isArray(sample)) {

    return sample.map((x) => withEntries(root, s.items, x, depth + 1));

  }

  if (!isObj(sample)) {

    return sample;

  }

  const props = isObj(s.properties) ? s.properties : {};
  const out: Obj = Object.fromEntries(Object.entries(sample).map(([k, v]) => [k, withEntries(root, k in props ? props[k] : s.additionalProperties, v, depth + 1)]));

  if (isObj(s.additionalProperties) && Object.keys(sample).every((k) => k in props)) {

    out.example = withEntries(root, s.additionalProperties, generateSample(root, s.additionalProperties), depth + 1);

  }

  return out;

}

//
// @param accepts - whether the original schema accepts a value. Mistakes are not put into open data that
//                  it refuses if it accepts an example, as that data may be for another schema.
//
export function makeCases(schema: unknown, data: unknown, listId: string, accepts: (v: unknown) => boolean = () => true): TestCase[] {

  const entries = data === undefined ? [] : listId ? listEntries(data, listId) : [];
  const own: TestCase[] = entries.length ? spread(entries, MAX_ENTRIES).map((e) => ({ kind: 'Your data', what: e.name, value: e.value }))
    : data === undefined ? [] : [{ kind: 'Your data', what: 'the open data', value: data }];
  const made: TestCase[] = (['all', 'required'] as const).map((mode) => ({ kind: 'Generated examples', what: mode === 'all' ? 'every property' : 'required properties only', value: generateSample(schema, schema, { mode }) }));
  made.push({ kind: 'Generated examples', what: 'every property, with an entry in each map', value: withEntries(schema, schema, made[0].value) });
  const firstOwn = own.find((c) => accepts(c.value)) ?? own[0];
  const useOwn = firstOwn && (accepts(firstOwn.value) || !made.some((c) => accepts(c.value)));
  const bases = [...(useOwn ? [firstOwn] : []), ...made];
  const mistakes = new Map<CaseKind, { base: unknown; path: Seg[]; m: Mistake }[]>();

  for (const { value: base } of bases) {

    for (const { path, value } of spread(placesIn(base), MAX_PLACES_USED)) {

      for (const m of mistakesAt(path, value)) {

        const list = mistakes.get(m.kind) ?? [];
        mistakes.set(m.kind, list); list.push({ base, path, m });

      }

    }

  }

  // One of each kind in turn, so that all kinds are tried when time runs out.
  const chosen = [...mistakes.values()].flatMap((list) => spread(list, MAX_PER_KIND).map((x, i) => ({ ...x, i }))).sort((a, b) => a.i - b.i);
  return [...own, ...made, ...chosen.map(({ base, path, m }): TestCase => ({ kind: m.kind, what: m.what, value: withChange(base, path, m.put) }))];

}

// ── Comparing ──────────────────────────────────────────────
//
// The errors as text. Those of allOf, anyOf and so on only repeat what is wrong inside them, and
// where a rule is in the schema is expected to change.
//
function errorsOf(validate: Validate, value: unknown): { valid: boolean; errors: string } {

  if (validate(value)) {

    return { valid: true, errors: '' };

  }

  const name = (e: ErrorObject) => {

    const p = e.params as Record<string, unknown>;
    return `${e.instancePath} ${e.keyword} ${String(p.missingProperty ?? p.additionalProperty ?? p.unevaluatedProperty ?? '')}`;

  };

  return { valid: false, errors: [...new Set((validate.errors ?? []).filter((e) => !['allOf', 'anyOf', 'oneOf', 'if', 'not'].includes(e.keyword)).map(name))].sort().join('\n') };

}

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

// The time to check every case once, taken in turns so that neither schema has the advantage.
function timeChecks(both: [Validate, Validate], cases: TestCase[]): [number, number] {

  const runAll = (v: Validate, times: number) => {

    const start = performance.now();

    for (let i = 0; i < times; i++) {

      cases.forEach((c) => v(c.value));

    }

    return (performance.now() - start) / times;

  };

  const times = Math.max(1, Math.ceil(ROUND_MS / Math.max(0.01, runAll(both[0], 1))));
  runAll(both[1], times);
  const rounds = Array.from({ length: ROUNDS }, (_, i) => {

    const order = i % 2 ? [1, 0] : [0, 1], r = [0, 0];
    order.forEach((k) => {

      r[k] = runAll(both[k], times);

    });
    return r;

  });
  return [median(rounds.map((r) => r[0])), median(rounds.map((r) => r[1]))];

}

//
// Checks the same cases with both schemas.
// @param listId - the list in the data whose entries the schema describes; '' = the whole document
//
export function compareSchemas(original: string, optimised: string, o: { draft: Draft; dataText: string; listId: string; externals: Record<string, External>; baseUri?: string }): OptimiserCheck {

  const prepare: [number, number] = [Infinity, Infinity];

  const compile = (which: 0 | 1) => {

    const start = performance.now();
    const c = compileSchema(which ? optimised : original, o.draft, o.externals, o.baseUri);
    prepare[which] = Math.min(prepare[which], performance.now() - start);
    return c;

  };

  const a = compile(0);

  if (!a.validate) {

    return { status: 'failed', reason: a.loading ? 'A schema that this one refers to is still loading. Close this window and try again.'
      : `The schema has errors, so the changes cannot be tested. Solve these first: ${a.errors.slice(0, 3).join('; ')}` };

  }

  const b = compile(1);

  if (!b.validate) {

    return { status: 'failed', reason: `The optimised schema cannot be used: ${b.errors.slice(0, 3).join('; ')}` };

  }

  for (let i = 0; i < 2 && prepare[0] + prepare[1] < QUICK_MS; i++) {

    compile(0); compile(1);

  }

  const data = o.dataText.trim() ? parseJson(o.dataText) : undefined;
  const cases = makeCases(parseJson(original).value, data && !data.errors.length ? data.value : undefined, o.listId, a.validate);
  const rows = new Map<CaseKind, CheckRow>(), differs: string[] = [], timed: TestCase[] = [];
  const started = performance.now();
  let tested = 0;

  for (const c of cases) {

    const spent = performance.now() - started;

    if (spent > TEST_MS && !['Your data', 'Generated examples'].includes(c.kind)) {

      break;

    }

    if (!timed.length || spent < TIMED_MS * 2) {

      timed.push(c);

    }

    tested++;

    const ra = errorsOf(a.validate, c.value), rb = errorsOf(b.validate, c.value);
    const row = rows.get(c.kind) ?? { kind: c.kind, total: 0, valid: 0, same: 0, example: { what: c.what, valid: ra.valid } };
    rows.set(c.kind, row); row.total++; row.valid += ra.valid ? 1 : 0;

    if (ra.valid === rb.valid && ra.errors === rb.errors) {

      row.same++;

    } else {

      differs.push(`${c.kind}, ${c.what}`);

    }

  }

  return { status: 'done', rows: [...rows.values()], same: !differs.length, differs, tested, timing: { prepare, check: timeChecks([a.validate, b.validate], timed), cases: timed.length } };

}
