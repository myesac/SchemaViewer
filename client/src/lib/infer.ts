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

const FORMAT_TESTS: [string, RegExp][] = [
  ['date-time', /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i],
  ['date', /^\d{4}-\d{2}-\d{2}$/],
  ['time', /^\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i],
  ['email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/],
  ['uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i],
  ['uri', /^[a-z][a-z0-9+.-]*:\/\/\S+$/i],
  ['ipv4', /^(\d{1,3}\.){3}\d{1,3}$/],
];

const kindOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);

function inferValues(values: unknown[], o: InferOptions): Obj {

  const byKind = new Map<string, unknown[]>();

  for (const v of values) {

    const k = kindOf(v); byKind.set(k, [...(byKind.get(k) ?? []), v]);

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

    const f = FORMAT_TESTS.find(([, re]) => vs.every((v) => re.test(v)));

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

  const keys: string[] = [];

  for (const ob of objs) {

    for (const k of Object.keys(ob)) {

      if (!keys.includes(k)) {

        keys.push(k);

      }

    }

  }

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

  // A single top-level array is treated as a list of samples of its items only if asked; here we keep it as an array.
  const body = inferValues(samples, o);
  return { $schema: draftUri(draft), ...(o.title ? { title: o.title } : {}), ...body };

}

