// ----------------------------------------------------------------------------------
//  Name:    schema-model.ts
//  Author:  Mark Casey
//
//  Purpose: Builds the design-view tree from a schema and summarises node types.
//
//  Exported API:
//   • Seg                          → type
//   • Role                         → type
//   • TreeNode                     → interface
//   • Obj                          → type
//   • isObj                        → constant
//   • idOf                         → constant
//   • getAt()                      → function
//   • COMBINATORS                  → constant
//   • defsKeyFor                   → constant
//   • buildTree()                  → function
//   • flatten()                    → function
//   • indexTree()                  → function
//   • nodeForPath()                → function
//   • pointerOf                    → constant
//   • canHaveProps                 → constant
//   • TypeKind                     → type
//   • typesOf()                    → function
//   • typeInfo()                   → function
//   • refName                      → constant
//   • facets()                     → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Draft } from './drafts';
import { encodePointer } from './json-paths';

export type Seg = string | number;
export type Role = 'root' | 'property' | 'pattern' | 'additional' | 'items' | 'tuple' | 'def' | 'branch' | 'group' | 'keyword' | 'dependent';

export interface TreeNode {
  id: string;
  path: Seg[];
  label: string;
  role: Role;
  //
  // The subschema (undefined for group nodes).
  //
  schema: unknown;
  children: TreeNode[];
  depth: number;
  required?: boolean;
  //
  // For keyed children (properties, defs…): the path of the map that holds the key.
  //
  mapPath?: Seg[];
  key?: string;
  //
  // For array members (branches, tuple items): the array path and index.
  //
  arrayPath?: Seg[];
  index?: number;
  //
  // For groups: which keyword (oneOf, $defs…).
  //
  keyword?: string;
}

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
export const idOf = (path: Seg[]) => JSON.stringify(path);

export function getAt(value: unknown, path: Seg[]): unknown {

  let v = value;

  for (const s of path) {

    if (Array.isArray(v)) {

      v = v[Number(s)];

    } else if (isObj(v)) {

      v = v[String(s)];

    } else {

      return undefined;

    }

  }

  return v;

}

export const COMBINATORS = ['allOf', 'anyOf', 'oneOf'] as const;
export const defsKeyFor = (draft: Draft, root: unknown) =>
  isObj(root) && isObj(root.definitions) && !isObj(root.$defs) ? 'definitions' : draft === 'draft-07' ? 'definitions' : '$defs';

export function buildTree(root: unknown, draft: Draft): TreeNode {

  const node = (path: Seg[], label: string, role: Role, schema: unknown, depth: number, extra: Partial<TreeNode> = {}): TreeNode => {

    const n: TreeNode = { id: idOf(path), path, label, role, schema, depth, children: [], ...extra };

    if (role !== 'group') {

      n.children = childrenOf(n);

    }

    return n;

  };

  const childrenOf = (parent: TreeNode): TreeNode[] => {

    const s = parent.schema, p = parent.path, d = parent.depth + 1;

    if (!isObj(s)) {

      return [];

    }

    const out: TreeNode[] = [];
    const req = Array.isArray(s.required) ? s.required : [];

    const map = (kw: string, role: Role, label: (k: string) => string) => {

      if (!isObj(s[kw])) {

        return;

      }

      for (const [k, v] of Object.entries(s[kw] as Obj)) {

        out.push(node([...p, kw, k], label(k), role, v, d, { mapPath: [...p, kw], key: k, required: kw === 'properties' && req.includes(k) }));

      }

    };

    const single = (kw: string, role: Role, label: string) => {

      if (isObj(s[kw]) || (kw !== 'additionalProperties' && kw !== 'items' && kw !== 'unevaluatedProperties' && kw !== 'unevaluatedItems' && typeof s[kw] === 'boolean')) {

        out.push(node([...p, kw], label, role, s[kw], d, { keyword: kw }));

      }

    };

    const arr = (kw: string, role: Role, label: (i: number) => string) => {

      if (!Array.isArray(s[kw])) {

        return;

      }

      (s[kw] as unknown[]).forEach((v, i) => out.push(node([...p, kw, i], label(i), role, v, d, { arrayPath: [...p, kw], index: i })));

    };

    const group = (kw: string, label: string, build: (g: TreeNode) => void) => {

      if (s[kw] === undefined) {

        return;

      }

      const g: TreeNode = { id: idOf([...p, kw]), path: [...p, kw], label, role: 'group', schema: undefined, depth: d, children: [], keyword: kw };
      const saved = out.length;
      build(g);
      g.children = out.splice(saved);
      g.children.forEach((c) => (c.depth = d + 1));
      out.push(g);

    };

    // Object structure
    map('properties', 'property', (k) => k);
    map('patternProperties', 'pattern', (k) => `/${k}/`);
    single('additionalProperties', 'additional', 'additional properties');
    single('unevaluatedProperties', 'keyword', 'unevaluated properties');
    single('propertyNames', 'keyword', 'property names');

    // Array structure
    if (draft === '2020-12') {

      arr('prefixItems', 'tuple', (i) => `[${i}]`);
      single('items', 'items', Array.isArray(s.prefixItems) ? 'remaining items' : 'items');

    } else if (Array.isArray(s.items)) {

      arr('items', 'tuple', (i) => `[${i}]`);
      single('additionalItems', 'items', 'additional items');

    } else {

      single('items', 'items', 'items');

    }

    single('contains', 'keyword', 'contains');
    single('unevaluatedItems', 'keyword', 'unevaluated items');

    // Combinators and conditionals
    for (const c of COMBINATORS) {

      group(c, c, () => arr(c, 'branch', (i) => `option ${i + 1}`));

    }

    single('not', 'keyword', 'not');
    single('if', 'keyword', 'if');
    single('then', 'keyword', 'then');
    single('else', 'keyword', 'else');
    group('dependentSchemas', 'dependent schemas', () => map('dependentSchemas', 'dependent', (k) => `when “${k}” present`));

    for (const kw of ['$defs', 'definitions']) {

      group(kw, kw === '$defs' ? '$defs' : 'definitions', () => map(kw, 'def', (k) => k));

    }

    return out;

  };

  const title = isObj(root) && typeof root.title === 'string' ? root.title : 'root';
  return node([], title, 'root', root, 0);

}

//
// Flatten visible nodes in display order.
//
export function flatten(n: TreeNode, isOpen: (n: TreeNode) => boolean, out: TreeNode[] = []): TreeNode[] {

  out.push(n);

  if (n.children.length && isOpen(n)) {

    n.children.forEach((c) => flatten(c, isOpen, out));

  }

  return out;

}

export function indexTree(n: TreeNode, m = new Map<string, TreeNode>()) {

  m.set(n.id, n); n.children.forEach((c) => indexTree(c, m)); return m;

}

//
// Deepest node whose path is a prefix of `path`.
//
export function nodeForPath(index: Map<string, TreeNode>, path: Seg[]): TreeNode | undefined {

  for (let i = path.length; i >= 0; i--) {

    const n = index.get(idOf(path.slice(0, i)));

    if (n) {

      return n;

    }

  }

  return undefined;

}

export const pointerOf = (path: Seg[]) => encodePointer(path);

// ── Summaries ───────────────────────────────────────────
export type TypeKind = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null' | 'ref' | 'combo' | 'any' | 'never' | 'multi' | 'const';

export function typesOf(s: unknown): string[] {

  if (!isObj(s)) {

    return [];

  }

  if (typeof s.type === 'string') {

    return [s.type];

  }

  if (Array.isArray(s.type)) {

    return s.type.filter((t): t is string => typeof t === 'string');

  }

  return [];

}

export function typeInfo(s: unknown): { kind: TypeKind; label: string } {

  if (s === true) {

    return { kind: 'any', label: 'any' };

  }

  if (s === false) {

    return { kind: 'never', label: 'never' };

  }

  if (!isObj(s)) {

    return { kind: 'any', label: '?' };

  }

  const ref = s.$ref ?? s.$dynamicRef ?? s.$recursiveRef;

  if (typeof ref === 'string') {

    return { kind: 'ref', label: refName(ref) };

  }

  const t = typesOf(s);

  if (t.length === 1) {

    return { kind: t[0] as TypeKind, label: t[0] };

  }

  if (t.length > 1) {

    return { kind: t.length === 2 && t.includes('null') ? (t.find((x) => x !== 'null') as TypeKind) : 'multi', label: t.join(' | ') };

  }

  for (const c of COMBINATORS) {

    if (Array.isArray(s[c])) {

      return { kind: 'combo', label: c };

    }

  }

  if ('const' in s) {

    return { kind: 'const', label: 'const' };

  }

  if (Array.isArray(s.enum)) {

    return { kind: 'const', label: 'enum' };

  }

  if (isObj(s.properties) || isObj(s.patternProperties)) {

    return { kind: 'object', label: 'object' };

  }

  if ('items' in s || 'prefixItems' in s) {

    return { kind: 'array', label: 'array' };

  }

  return { kind: 'any', label: 'any' };

}

export const refName = (ref: string) => {

  const last = ref.split('/').pop() ?? ref;
  return ref.startsWith('#') && last ? last.replace(/^#/, '') : ref;

};

const fmt = (v: unknown) => {

  const s = JSON.stringify(v); return s.length > 24 ? s.slice(0, 22) + '…' : s;

};

const range = (lo: unknown, hi: unknown, unit = '') =>
  lo !== undefined || hi !== undefined ? `${lo ?? ''}..${hi ?? ''}${unit}` : undefined;

//
// Short facets shown next to a node.
//
export function facets(s: unknown): string[] {

  if (!isObj(s)) {

    return [];

  }

  const f: (string | undefined)[] = [];

  if (typeof s.format === 'string') {

    f.push(s.format);

  }

  f.push(range(s.minLength, s.maxLength, ' chars'));
  f.push(range(s.minimum ?? (s.exclusiveMinimum !== undefined ? `>${s.exclusiveMinimum}` : undefined), s.maximum ?? (s.exclusiveMaximum !== undefined ? `<${s.exclusiveMaximum}` : undefined)));
  f.push(range(s.minItems, s.maxItems, ' items'));

  if (typeof s.pattern === 'string') {

    f.push(`/${s.pattern.length > 16 ? s.pattern.slice(0, 15) + '…' : s.pattern}/`);

  }

  if (Array.isArray(s.enum)) {

    f.push(s.enum.length <= 3 ? s.enum.map(fmt).join(' · ') : `${s.enum.length} values`);

  }

  if ('const' in s) {

    f.push(`= ${fmt(s.const)}`);

  }

  if (s.uniqueItems === true) {

    f.push('unique');

  }

  if (s.additionalProperties === false || s.unevaluatedProperties === false) {

    f.push('closed');

  }

  if (s.items === false) {

    f.push('no extra items');

  }

  if ('default' in s) {

    f.push(`default ${fmt(s.default)}`);

  }

  if (s.deprecated === true) {

    f.push('deprecated');

  }

  if (s.readOnly === true) {

    f.push('read-only');

  }

  return f.filter((x): x is string => !!x);

}

//
// Whether a schema accepts properties (object type or untyped).
//
export const canHaveProps = (s: unknown) => s === true || (isObj(s) && !s.$ref && (typesOf(s).length === 0 || typesOf(s).includes('object')));
