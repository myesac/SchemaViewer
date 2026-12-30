// ----------------------------------------------------------------------------------
//  Name:    infer.ts
//  Author:  Mark Casey
//
//  Purpose: Infers a JSON Schema from one or more sample JSON documents.
//
//  Exported API:
//   • InferOptions                 → interface
//   • inferSchema()                → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { fullFormats } from 'ajv-formats/dist/formats';
import { draftUri, type Draft } from './drafts';
import type { Obj } from './schema-model';

export interface InferOptions {
  //
  // Which object properties become required.
  //
  required: 'present' | 'all' | 'none';
  formats: boolean;
  //
  // Close objects with additionalProperties: false.
  //
  closed: boolean;
  //
  // Turn small sets of repeated strings into enums.
  //
  enums: boolean;
  title?: string;
}

// What a value of each format looks like. The validator's own check decides in the end, so a schema
// never gets a format that its samples do not pass, e.g. a date-time without a time zone.
const FORMAT_TESTS: [keyof typeof fullFormats, RegExp][] = [
  ['date-time', /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i],
  ['date', /^\d{4}-\d{2}-\d{2}$/],
  ['time', /^\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i],
  ['email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/],
  ['uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i],
  ['uri', /^[a-z][a-z0-9+.-]*:\/\/\S+$/i],
  ['ipv4', /^(\d{1,3}\.){3}\d{1,3}$/],
];

function passesFormat(name: keyof typeof fullFormats, v: string): boolean {

  const f = fullFormats[name] as RegExp | ((v: string) => boolean) | { validate: RegExp | ((v: string) => boolean) };
  const test = typeof f === 'object' && 'validate' in f ? f.validate : f;
  return typeof test === 'function' ? test(v) : test.test(v);

}

const kindOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);

function inferValues(values: unknown[], o: InferOptions): Obj {

  const byKind = new Map<string, unknown[]>();

  for (const v of values) {

    const k = kindOf(v);
    const found = byKind.get(k);
    found ? found.push(v) : byKind.set(k, [v]);

  }

  if (byKind.has('integer') && byKind.has('number')) {

    byKind.set('number', [...byKind.get('number')!, ...byKind.get('integer')!]); byKind.delete('integer');

  }

  const kinds = [...byKind.keys()];

  if (!kinds.length) {

    return {};

  }

  const nonNull = kinds.filter((k) => k !== 'null');

  const one = (k: string): Obj => {

    const vs = byKind.get(k)!;

    switch (k) {
      case 'object': return inferObject(vs as Obj[], o);

      case 'array': {

        const items = (vs as unknown[][]).flat();
        return items.length ? { type: 'array', items: inferValues(items, o) } : { type: 'array' };

      }

      case 'string': return inferString(vs as string[], o);
      default: return { type: k };
    }

  };

  if (kinds.length === 1 && kinds[0] === 'null') {

    return { type: 'null' };

  }

  if (nonNull.length === 1) {

    const s = one(nonNull[0]);

    if (kinds.includes('null')) {

      s.type = [s.type as string, 'null'];

      if (Array.isArray(s.enum)) {

        s.enum.push(null);

      }

    }

    return s;

  }

  if (nonNull.every((k) => k !== 'object' && k !== 'array')) {

    const merged: Obj = { type: kinds };
    return merged;

  }

  return { anyOf: kinds.map((k) => (k === 'null' ? { type: 'null' } : one(k))) };

}

function inferString(vs: string[], o: InferOptions): Obj {

  const s: Obj = { type: 'string' };

  if (o.formats) {

    const f = FORMAT_TESTS.find(([name, re]) => vs.every((v) => re.test(v) && passesFormat(name, v)));

    if (f) {

      s.format = f[0]; return s;

    }

  }

  if (o.enums) {

    const distinct = [...new Set(vs)];

    if (vs.length >= 4 && distinct.length <= 6 && distinct.length <= vs.length / 2 && distinct.every((d) => d.length <= 40)) {

      s.enum = distinct;

    }

  }

  return s;

}

function inferObject(objs: Obj[], o: InferOptions): Obj {

  const keys = [...new Set(objs.flatMap(Object.keys))];

  const properties: Obj = {};

  for (const k of keys) {

    properties[k] = inferValues(objs.filter((ob) => k in ob).map((ob) => ob[k]), o);

  }

  const s: Obj = { type: 'object', properties };
  const req = o.required === 'none' ? [] : o.required === 'all' ? keys : keys.filter((k) => objs.every((ob) => k in ob));

  if (req.length) {

    s.required = req;

  }

  if (o.closed) {

    s.additionalProperties = false;

  }

  return s;

}

export function inferSchema(samples: unknown[], draft: Draft, o: InferOptions): Obj {

  // An array in samples stays an array. To use its items as the samples, pass a list from findSampleLists().
  const body = inferValues(samples, o);
  return { $schema: draftUri(draft), ...(o.title ? { title: o.title } : {}), ...body };

}

