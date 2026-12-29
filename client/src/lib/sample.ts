// ----------------------------------------------------------------------------------
//  Name:    sample.ts
//  Author:  Mark Casey
//
//  Purpose: Generates sample data that satisfies a schema.
//
//  Exported API:
//   • SampleOptions                → interface
//   • resolveLocalRef()            → function
//   • flatten()                    → function
//   • generateSample()             → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import Ajv2020 from 'ajv/dist/2020';
import { decodePointer } from './json-paths';
import { sampleFromPattern } from './regex-sample';
import { COMBINATORS, getAt, isObj, typesOf, type Obj } from './schema-model';

export interface SampleOptions { mode: 'required' | 'all' }

const FORMAT_SAMPLES: Record<string, string> = {
  'date-time': '2024-05-01T12:30:00Z', date: '2024-05-01', time: '12:30:00Z', duration: 'P3D', email: 'user@example.com',
  'idn-email': 'user@example.com', hostname: 'example.com', 'idn-hostname': 'example.com', ipv4: '192.168.0.1', ipv6: '::1',
  uri: 'https://example.com', 'uri-reference': '/path', iri: 'https://example.com', 'iri-reference': '/path',
  uuid: '3fa85f64-5717-4562-b3fc-2c963f66afa6', 'uri-template': 'https://example.com/{id}', 'json-pointer': '/a/b',
  'relative-json-pointer': '0/a', regex: '^.*$',
};

export function resolveLocalRef(root: unknown, ref: string): unknown {

  if (ref === '#') {

    return root;

  }

  if (ref.startsWith('#/')) {

    return getAt(root, decodePointer(ref));

  }

  if (ref.startsWith('#')) {

    return findAnchor(root, ref.slice(1));

  }

  return undefined;

}

function findAnchor(v: unknown, name: string): unknown {

  if (Array.isArray(v)) {

    for (const x of v) {

      const r = findAnchor(x, name);

      if (r !== undefined) {

        return r;

      }

    }

    return undefined;

  }

  if (!isObj(v)) {

    return undefined;

  }

  if (v.$anchor === name || v.$dynamicAnchor === name || v.$id === `#${name}`) {

    return v;

  }

  for (const x of Object.values(v)) {

    const r = findAnchor(x, name);

    if (r !== undefined) {

      return r;

    }

  }

  return undefined;

}

//
// Shallow-merge allOf members (and resolve refs) into one schema for generation and forms.
//
export function flatten(root: unknown, s: unknown, depth = 0): unknown {

  if (!isObj(s) || depth > 10) {

    return s;

  }

  let out: Obj = { ...s };

  if (typeof out.$ref === 'string') {

    const target = resolveLocalRef(root, out.$ref);
    const { $ref: _r, ...rest } = out;
    void _r;
    out = isObj(target) ? { ...(flatten(root, target, depth + 1) as Obj), ...rest } : rest;

  }

  if (Array.isArray(out.allOf)) {

    const parts = out.allOf.map((p) => flatten(root, p, depth + 1)).filter(isObj);
    delete out.allOf;

    for (const p of parts) {

      for (const [k, v] of Object.entries(p)) {

        if (k === 'properties' && isObj(v)) {

          out.properties = { ...(isObj(out.properties) ? out.properties : {}), ...v };

        } else if (k === 'required' && Array.isArray(v)) {

          out.required = [...new Set([...(Array.isArray(out.required) ? out.required : []), ...v])];

        } else if (!(k in out)) {

          out[k] = v;

        }

      }

    }

  }

  return out;

}

export function generateSample(root: unknown, schema: unknown = root, o: SampleOptions = { mode: 'all' }, depth = 0): unknown {

  if (schema === false) {

    return undefined;

  }

  if (schema === true || !isObj(schema)) {

    return {};

  }

  const s = flatten(root, schema) as Obj;

  if ('const' in s) {

    return s.const;

  }

  if ('default' in s) {

    return s.default;

  }

  if (Array.isArray(s.examples) && s.examples.length) {

    return s.examples[0];

  }

  if (Array.isArray(s.enum) && s.enum.length) {

    return s.enum[0];

  }

  for (const c of COMBINATORS) {

    if (c !== 'allOf' && Array.isArray(s[c]) && (s[c] as unknown[]).length) {

      const { [c]: branches, ...rest } = s;
      return generateSample(root, flatten(root, { allOf: [rest, (branches as unknown[])[0]] }), o, depth + 1);

    }

  }

  // Conditionals: generate without them, then apply whichever branch the result selects.
  if (isObj(s.if) || typeof s.if === 'boolean') {

    const { if: cond, then: th, else: el, ...rest } = s;
    const base = generateSample(root, rest, o, depth + 1);
    const branch = matches(cond, base) ? th : el;
    return branch === undefined ? base : generateSample(root, flatten(root, { allOf: [rest, branch] }), o, depth + 1);

  }

  const types = typesOf(s).filter((t) => t !== 'null');
  const type = types[0] ?? (isObj(s.properties) ? 'object' : 'items' in s || 'prefixItems' in s ? 'array' : typesOf(s)[0] ?? 'object');

  if (depth > 8) {

    return type === 'array' ? [] : type === 'object' ? {} : null;

  }

  switch (type) {
    case 'object': {

      const out: Obj = {};
      const req = Array.isArray(s.required) ? (s.required as string[]) : [];
      const props = isObj(s.properties) ? s.properties : {};

      for (const [k, ps] of Object.entries(props)) {

        if (o.mode === 'required' && !req.includes(k)) {

          continue;

        }

        const v = generateSample(root, ps, o, depth + 1);

        if (v !== undefined) {

          out[k] = v;

        }

      }

      for (const k of req) {

        if (!(k in out)) {

          out[k] = 'value';

        }

      }

      return out;

    }

    case 'array': {

      const prefix = Array.isArray(s.prefixItems) ? s.prefixItems : Array.isArray(s.items) ? s.items : [];
      const out = prefix.map((p) => generateSample(root, p, o, depth + 1));
      const itemSchema = Array.isArray(s.items) ? s.additionalItems : s.items;
      const min = typeof s.minItems === 'number' ? s.minItems : 0;
      const want = Math.max(min, o.mode === 'all' && itemSchema !== false && !prefix.length ? 1 : 0);

      while (out.length < want && itemSchema !== false) {

        out.push(generateSample(root, itemSchema ?? {}, o, depth + 1));

      }

      return out;

    }

    case 'string': {

      if (typeof s.format === 'string' && FORMAT_SAMPLES[s.format]) {

        return FORMAT_SAMPLES[s.format];

      }

      if (typeof s.pattern === 'string') {

        const m = sampleFromPattern(s.pattern);

        if (m !== undefined) {

          return m;

        }

      }

      let v = typeof s.title === 'string' ? s.title.toLowerCase().replace(/\s+/g, '-') : 'string';
      const min = typeof s.minLength === 'number' ? s.minLength : 0, max = typeof s.maxLength === 'number' ? s.maxLength : Infinity;

      while (v.length < min) {

        v += 'x';

      }

      return v.slice(0, max);

    }

    case 'integer':

    case 'number': {

      const step = typeof s.multipleOf === 'number' ? s.multipleOf : type === 'integer' ? 1 : 0;
      let v = typeof s.minimum === 'number' ? s.minimum : typeof s.exclusiveMinimum === 'number' ? s.exclusiveMinimum + (step || 1) : 0;

      if (typeof s.maximum === 'number' && v > s.maximum) {

        v = s.maximum;

      }

      if (step) {

        v = Math.ceil(v / step) * step;

      }

      return type === 'integer' ? Math.ceil(v) : v;

    }

    case 'boolean': return true;
    case 'null': return null;
    default: return null;
  }

}

const ajv = new Ajv2020({ strict: false, validateFormats: false });

function matches(schema: unknown, value: unknown): boolean {

  try {

    return ajv.validate(schema as object, value) as boolean;

  } catch {

    return true;

  }

}
