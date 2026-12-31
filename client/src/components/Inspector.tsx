// ----------------------------------------------------------------------------------
//  Name:    Inspector.tsx
//  Author:  Mark Casey
//
//  Purpose: Properties panel for the selected schema node: type, references, and the
//           keywords that apply to its type in the selected draft.
//
//  Exported API:
//   • Inspector()                  → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Link2, Plus, X, CornerDownRight, MousePointerClick, Check, CircleX } from 'lucide-react';
import { COMBINATORS, getAt, isObj, typeInfo, typesOf, type Obj, type Seg, type TreeNode } from '../lib/schema-model';
import {
  addBranch, addPatternProperty, addProperty, addTupleItem, definitionTargets, makeRef, renameKey, setAt, setItems, setRequired, setTypes, wrapIn,
} from '../lib/schema-edits';
import { FORMATS, TYPES, getKeyword } from '../lib/keywords';
import { draftLabel, type Draft } from '../lib/drafts';
import type { Op } from './DesignView';
import { count } from '../lib/text';

interface Props {
  node: TreeNode | undefined;
  value: unknown;
  draft: Draft;
  apply(op: Op): void;
  onHelp(keyword: string): void;
  onGoToRef(ref: string): void;
  onShowInCode(path: Seg[]): void;
  readOnly: boolean;
  usages: Seg[][];
  onSelectPath(p: Seg[]): void;
}

const HANDLED = new Set(['$schema', '$id', 'title', 'description', '$comment', 'type', '$ref', 'default', 'examples', 'enum', 'const',
  'minLength', 'maxLength', 'pattern', 'format', 'contentEncoding', 'contentMediaType', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum',
  'multipleOf', 'minItems', 'maxItems', 'uniqueItems', 'minContains', 'maxContains', 'additionalProperties', 'unevaluatedProperties', 'minProperties',
  'maxProperties', 'propertyNames', 'readOnly', 'writeOnly', 'deprecated', 'required', 'properties', 'patternProperties', 'items', 'prefixItems',
  'additionalItems', 'contains', 'allOf', 'anyOf', 'oneOf', 'not', 'if', 'then', 'else', '$defs', 'definitions', 'unevaluatedItems', '$anchor']);

export function Inspector(props: Props) {

  const { node, usages, onSelectPath } = props;
  return (
    <>
      <InspectorBody {...props} />
      {node && node.role !== 'group' && (usages.length > 0 || node.role === 'def') && (
        <section className="isec open used-by">
          <div className="isec-head static">Used by · {usages.length}</div>
          <div className="isec-body">
            {usages.length === 0 && <span className="hint">Nothing references this definition yet. Pick it in another node's $ref field.</span>}
            {usages.map((u) => (
              <button key={JSON.stringify(u)} className="usage" onClick={() => onSelectPath(u)}><Link2 size={12} /><code>#{u.map((x) => '/' + x).join('')}</code></button>
            ))}
          </div>
        </section>
      )}
    </>
  );

}

function InspectorBody({ node, value, draft, apply, onHelp, onGoToRef, onShowInCode, readOnly }: Props) {

  if (!node) {

    return <div className="inspector-empty"><MousePointerClick size={22} /> Select an item in the design view to edit it.</div>;

  }

  if (node.role === 'group') {

    return <GroupInspector node={node} apply={apply} readOnly={readOnly} />;

  }

  const s = node.schema;
  const path = node.path;
  const has = (kw: string) => getKeyword(kw)?.drafts.includes(draft) ?? true;
  const set = (kw: string) => (v: unknown) => apply((t) => setAt(t, [...path, kw], v));
  const F = (kw: string, children: ReactNode) => has(kw) ? <Field key={kw} kw={kw} onHelp={onHelp}>{children}</Field> : null;

  if (typeof s === 'boolean' || !isObj(s)) {

    return (
      <div className="inspector">
        <Header node={node} apply={apply} onShowInCode={onShowInCode} readOnly={readOnly} />
        <div className="callout">{s === true ? 'This is the boolean schema true: it accepts any value.' : s === false ? 'This is the boolean schema false: it rejects every value.' : 'This is not a valid schema.'}</div>
        {!readOnly && <button className="wide-btn" onClick={() => apply((t) => setAt(t, path, { type: 'string' }))}>Convert to an object schema</button>}
      </div>
    );

  }

  const types = typesOf(s);
  const ref = typeof s.$ref === 'string' ? s.$ref : undefined;
  const show = (t: string, kws: string[]) => types.includes(t) || (t === 'number' && types.includes('integer')) || (!types.length && kws.some((k) => k in s));
  const comb = COMBINATORS.find((c) => Array.isArray(s[c]));
  const others = Object.keys(s).filter((k) => !HANDLED.has(k));
  const defs = definitionTargets(value);

  return (
    <div className={`inspector ${readOnly ? 'ro' : ''}`}>
      <Header node={node} apply={apply} onShowInCode={onShowInCode} readOnly={readOnly} />

      <Section title="Type">
        <div className="type-chips" role="group" aria-label="Type">
          {TYPES.map((t) => (
            <button key={t} aria-pressed={types.includes(t)} className={`tchip t-${t} ${types.includes(t) ? 'on' : ''}`} disabled={readOnly}
              onClick={(e) => apply((tx, v) => setTypes(tx, v, path, e.shiftKey || e.ctrlKey || e.metaKey
                ? (types.includes(t) ? types.filter((x) => x !== t) : [...types, t])
                : (types.length === 1 && types[0] === t ? [] : [t])))}>
              {t}
            </button>
          ))}
        </div>
        <p className="hint">Click to set the type. Shift+click allows several types (e.g. string or null).</p>
        {F('$ref', (
          <div className="ref-row">
            <select aria-label="$ref" value={defs.some((d) => d.ref === ref) ? ref : ref ? '__custom' : ''} disabled={readOnly}
              onChange={(e) => e.target.value === '' ? set('$ref')(undefined) : e.target.value !== '__custom' && apply((t, v) => makeRef(t, v, path, e.target.value, draft))}>
              <option value="">— not a reference —</option>
              {defs.map((d) => <option key={d.ref} value={d.ref}>{d.name}</option>)}
              {ref && !defs.some((d) => d.ref === ref) && <option value="__custom">{ref}</option>}
            </select>
            {ref && <button className="icon" title="Go to definition" aria-label="Go to definition" onClick={() => onGoToRef(ref)}><Link2 size={14} /></button>}
          </div>
        ))}
        {ref && <TextField value={ref} mono onCommit={(v) => set('$ref')(v || undefined)} readOnly={readOnly} placeholder="#/$defs/name or URI" />}
        {ref && draft === 'draft-07' && Object.keys(s).length > 1 && <div className="callout warn">In Draft-07, keywords next to $ref are ignored. Use allOf to combine them.</div>}
        {comb && <div className="callout"><span>Combines {count((s[comb] as unknown[]).length, 'option')} with <code>{comb}</code>. Edit them in the tree.</span>
          {!readOnly && <button className="small" onClick={() => apply((t, v) => addBranch(t, v, [...path, comb]))}><Plus size={12} /> Add option</button>}</div>}
        {!readOnly && !comb && (
          <div className="btn-row">
            {COMBINATORS.map((c) => <button key={c} className="small" onClick={() => apply((t, v) => wrapIn(t, v, path, c))}><CornerDownRight size={12} /> {c}</button>)}
          </div>
        )}
      </Section>

      <Section title="General">
        {F('title', <TextField value={s.title} onCommit={set('title')} readOnly={readOnly} />)}
        {F('description', <TextField value={s.description} onCommit={set('description')} multiline readOnly={readOnly} />)}
        {F('default', <JsonField value={s.default} present={'default' in s} onCommit={set('default')} readOnly={readOnly} />)}
        {F('enum', <ValuesField values={Array.isArray(s.enum) ? s.enum : undefined} onCommit={set('enum')} readOnly={readOnly} />)}
        {F('const', <JsonField value={s.const} present={'const' in s} onCommit={set('const')} readOnly={readOnly} />)}
        {F('examples', <ValuesField values={Array.isArray(s.examples) ? s.examples : undefined} onCommit={set('examples')} readOnly={readOnly} />)}
        {node.role === 'root' && F('$id', <TextField value={s.$id} onCommit={set('$id')} mono readOnly={readOnly} />)}
        {F('$comment', <TextField value={s.$comment} onCommit={set('$comment')} readOnly={readOnly} />)}
      </Section>

      {show('string', ['minLength', 'maxLength', 'pattern', 'format']) && (
        <Section title="String">
          <div className="pair">
            {F('minLength', <NumField value={s.minLength} onCommit={set('minLength')} int min={0} readOnly={readOnly} />)}
            {F('maxLength', <NumField value={s.maxLength} onCommit={set('maxLength')} int min={0} readOnly={readOnly} />)}
          </div>
          {F('pattern', <PatternField value={s.pattern} onCommit={set('pattern')} readOnly={readOnly} />)}
          {F('format', (
            <select aria-label="format" value={typeof s.format === 'string' ? s.format : ''} onChange={(e) => set('format')(e.target.value || undefined)} disabled={readOnly}>
              <option value="">— none —</option>
              {FORMATS.map((f) => <option key={f}>{f}</option>)}
              {typeof s.format === 'string' && !FORMATS.includes(s.format) && <option>{s.format}</option>}
            </select>
          ))}
          <div className="pair">
            {F('contentEncoding', <TextField value={s.contentEncoding} onCommit={set('contentEncoding')} readOnly={readOnly} placeholder="base64" />)}
            {F('contentMediaType', <TextField value={s.contentMediaType} onCommit={set('contentMediaType')} readOnly={readOnly} placeholder="image/png" />)}
          </div>
        </Section>
      )}

      {show('number', ['minimum', 'maximum', 'multipleOf', 'exclusiveMinimum', 'exclusiveMaximum']) && (
        <Section title={types.includes('integer') && !types.includes('number') ? 'Integer' : 'Number'}>
          <div className="pair">
            {F('minimum', <NumField value={s.minimum} onCommit={set('minimum')} readOnly={readOnly} />)}
            {F('maximum', <NumField value={s.maximum} onCommit={set('maximum')} readOnly={readOnly} />)}
          </div>
          <div className="pair">
            {F('exclusiveMinimum', <NumField value={s.exclusiveMinimum} onCommit={set('exclusiveMinimum')} readOnly={readOnly} />)}
            {F('exclusiveMaximum', <NumField value={s.exclusiveMaximum} onCommit={set('exclusiveMaximum')} readOnly={readOnly} />)}
          </div>
          {F('multipleOf', <NumField value={s.multipleOf} onCommit={set('multipleOf')} readOnly={readOnly} />)}
        </Section>
      )}

      {show('array', ['items', 'prefixItems', 'minItems', 'maxItems', 'uniqueItems', 'contains']) && (
        <Section title="Array">
          <div className="pair">
            {F('minItems', <NumField value={s.minItems} onCommit={set('minItems')} int min={0} readOnly={readOnly} />)}
            {F('maxItems', <NumField value={s.maxItems} onCommit={set('maxItems')} int min={0} readOnly={readOnly} />)}
          </div>
          {F('uniqueItems', <Toggle value={s.uniqueItems === true} onChange={(on) => set('uniqueItems')(on || undefined)} readOnly={readOnly} label="Items must be unique" />)}
          {'contains' in s && <div className="pair">
            {F('minContains', <NumField value={s.minContains} onCommit={set('minContains')} int min={0} readOnly={readOnly} />)}
            {F('maxContains', <NumField value={s.maxContains} onCommit={set('maxContains')} int min={0} readOnly={readOnly} />)}
          </div>}
          {draft === '2020-12' && Array.isArray(s.prefixItems) && F('items', <Toggle value={s.items === false} onChange={(on) => set('items')(on ? false : undefined)} readOnly={readOnly} label="No items beyond the tuple" />)}
          {!readOnly && <div className="btn-row">
            {!('items' in s) && <button className="small" onClick={() => apply((t, v) => setItems(t, v, path))}><Plus size={12} /> Items schema</button>}
            <button className="small" onClick={() => apply((t, v) => addTupleItem(t, v, path, draft))}><Plus size={12} /> Tuple item</button>
            {!('contains' in s) && <button className="small" onClick={() => set('contains')({ type: 'string' })}><Plus size={12} /> contains</button>}
          </div>}
        </Section>
      )}

      {show('object', ['properties', 'additionalProperties', 'required', 'minProperties', 'maxProperties', 'patternProperties']) && (
        <Section title="Object">
          {F('additionalProperties', <SchemaSwitch value={s.additionalProperties} onCommit={set('additionalProperties')} readOnly={readOnly} />)}
          {draft !== 'draft-07' && F('unevaluatedProperties', <SchemaSwitch value={s.unevaluatedProperties} onCommit={set('unevaluatedProperties')} readOnly={readOnly} />)}
          <div className="pair">
            {F('minProperties', <NumField value={s.minProperties} onCommit={set('minProperties')} int min={0} readOnly={readOnly} />)}
            {F('maxProperties', <NumField value={s.maxProperties} onCommit={set('maxProperties')} int min={0} readOnly={readOnly} />)}
          </div>
          {F('propertyNames', <PatternField value={isObj(s.propertyNames) ? s.propertyNames.pattern : undefined}
            onCommit={(v) => apply((t) => setAt(t, [...path, 'propertyNames'], v === undefined ? undefined : { ...(isObj(s.propertyNames) ? s.propertyNames : {}), pattern: v }))} readOnly={readOnly} />)}
          {F('required', <RequiredList s={s} onCommit={set('required')} readOnly={readOnly} />)}
          {!readOnly && <div className="btn-row">
            <button className="small" onClick={() => apply((t, v) => addProperty(t, v, path))}><Plus size={12} /> Property</button>
            <button className="small" onClick={() => apply((t, v) => addPatternProperty(t, v, path))}><Plus size={12} /> Pattern property</button>
          </div>}
        </Section>
      )}

      <Section title="Annotations" collapsed={!('readOnly' in s || 'writeOnly' in s || 'deprecated' in s)}>
        {F('readOnly', <Toggle value={s.readOnly === true} onChange={(on) => set('readOnly')(on || undefined)} readOnly={readOnly} label="Read-only" />)}
        {F('writeOnly', <Toggle value={s.writeOnly === true} onChange={(on) => set('writeOnly')(on || undefined)} readOnly={readOnly} label="Write-only" />)}
        {F('deprecated', <Toggle value={s.deprecated === true} onChange={(on) => set('deprecated')(on || undefined)} readOnly={readOnly} label="Deprecated" />)}
      </Section>

      {!types.length && !ref && !comb && <p className="hint pad">Set a type to see more options.</p>}

      {others.length > 0 && (
        <Section title="Other keywords">
          <div className="others">
            {others.map((k) => (
              <button key={k} className="chip" onClick={() => onShowInCode([...path, k])} title="Show in code">
                <code>{k}</code>{!getKeyword(k)?.drafts.includes(draft) && <span className="warn-text"> · not in {draftLabel(draft)}</span>}
              </button>
            ))}
          </div>
        </Section>
      )}
    </div>
  );

}

function Header({ node, apply, onShowInCode, readOnly }: { node: TreeNode; apply(op: Op): void; onShowInCode(p: Seg[]): void; readOnly: boolean }) {

  const role = { root: 'Root schema', property: 'Property', pattern: 'Pattern property', additional: 'Additional properties', items: 'Items', tuple: 'Tuple item',
    def: 'Definition', branch: 'Option', group: 'Group', keyword: 'Subschema', dependent: 'Dependent schema' }[node.role];
  const info = typeInfo(node.schema);
  return (
    <div className="insp-head">
      <div className="insp-role"><span className={`tpill t-${info.kind}`} />{role}</div>
      {node.mapPath && !readOnly
        ? <TextField label="Name" value={node.key} mono big onCommit={(v) => typeof v === 'string' && v && apply((t, val) => renameKey(t, val, node, v))} />
        : <div className="insp-name">{node.label}</div>}
      <button className="path-link" onClick={() => onShowInCode(node.path)} title="Show in code">#{node.path.map((s) => '/' + s).join('')}</button>
      {node.role === 'property' && (
        <Toggle value={!!node.required} readOnly={readOnly} label="Required" onChange={(on) => apply((t, v) => setRequired(t, v, node, on))} />
      )}
    </div>
  );

}

function GroupInspector({ node, apply, readOnly }: { node: TreeNode; apply(op: Op): void; readOnly: boolean }) {

  const explain: Record<string, string> = {
    oneOf: 'Data must match exactly one option.', anyOf: 'Data must match at least one option.', allOf: 'Data must match every option.',
    $defs: 'Reusable subschemas. Reference them with $ref.', definitions: 'Reusable subschemas. Reference them with $ref.',
    dependentSchemas: 'When the named property is present, the object must also match the schema.',
  };
  const isComb = COMBINATORS.includes(node.keyword as never);
  return (
    <div className="inspector">
      <div className="insp-head"><div className="insp-role">Group</div><div className="insp-name">{node.keyword}</div></div>
      <div className="callout">{explain[node.keyword ?? ''] ?? ''} Contains {count(node.children.length, 'item')}.</div>
      {isComb && !readOnly && <button className="wide-btn" onClick={() => apply((t, v) => addBranch(t, v, node.path))}><Plus size={14} /> Add option</button>}
      {isComb && !readOnly && (
        <div className="btn-row pad">
          <span className="hint">Change to:</span>
          {COMBINATORS.filter((c) => c !== node.keyword).map((c) => (
            <button key={c} className="small" onClick={() => apply((t, v) => {

              const parent = node.path.slice(0, -1), arr = getAt(v, node.path);
              t = setAt(t, [...parent, c], arr);
              return { text: setAt(t, node.path, undefined), select: [...parent, c] };

            })}>{c}</button>
          ))}
        </div>
      )}
    </div>
  );

}

// The keyword of the field an input is in, which names it for screen readers.
const FieldName = createContext<string | undefined>(undefined);

// ── Field primitives ────────────────────────────────────
function Section({ title, children, collapsed }: { title: string; children: ReactNode; collapsed?: boolean }) {

  const [open, setOpen] = useState(!collapsed);
  return (
    <section className={`isec ${open ? 'open' : ''}`}>
      <h3><button className="isec-head" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown size={13} />{title}</button></h3>
      {open && <div className="isec-body">{children}</div>}
    </section>
  );

}

function Field({ kw, children, onHelp }: { kw: string; children: ReactNode; onHelp(k: string): void }) {

  const k = getKeyword(kw);
  return (
    <div className="field">
      <button type="button" className="flabel" title={k?.summary} aria-label={`${kw}: explain`} onClick={() => onHelp(kw)}>{kw}</button>
      <FieldName value={kw}>{children}</FieldName>
    </div>
  );

}

function useDraftValue<T>(value: T) {

  const [v, setV] = useState(value);
  const focused = useRef(false);
  useEffect(() => {

    if (!focused.current) {

      setV(value);

    }

  }, [value]);
  return { v, setV, focus: () => (focused.current = true), blur: () => (focused.current = false) };

}

function TextField({ label, value, onCommit, multiline, mono, big, placeholder, readOnly }: {
  label?: string; value: unknown; onCommit(v: string | undefined): void; multiline?: boolean; mono?: boolean; big?: boolean; placeholder?: string; readOnly?: boolean;
}) {

  const initial = typeof value === 'string' ? value : '';
  const keyword = useContext(FieldName);
  const d = useDraftValue(initial);

  const commit = () => {

    d.blur();

    if (d.v !== initial) {

      onCommit(d.v === '' ? undefined : d.v);

    }

  };

  const common = {
    'aria-label': label ?? keyword, value: d.v, placeholder, readOnly, spellCheck: !mono, className: `${mono ? 'mono' : ''} ${big ? 'big' : ''}`,
    onFocus: d.focus, onBlur: commit, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => d.setV(e.target.value),
  };
  return multiline
    ? <textarea {...common} rows={3} onKeyDown={(e) => {

      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {

        (e.target as HTMLElement).blur();

      }

      if (e.key === 'Escape') {

        d.setV(initial);

      }

    }} />
    : <input {...common} onKeyDown={(e) => {

      if (e.key === 'Enter') {

        (e.target as HTMLElement).blur();

      }

      if (e.key === 'Escape') {

        d.setV(initial);

      }

    }} />;

}

function NumField({ value, onCommit, int, min, readOnly }: { value: unknown; onCommit(v: number | undefined): void; int?: boolean; min?: number; readOnly?: boolean }) {

  const initial = typeof value === 'number' ? String(value) : '';
  const keyword = useContext(FieldName);
  const d = useDraftValue(initial);
  const n = Number(d.v);
  const bad = d.v.trim() !== '' && (!Number.isFinite(n) || (int && !Number.isInteger(n)) || (min !== undefined && n < min));

  const commit = () => {

    d.blur();

    if (bad) {

      return d.setV(initial);

    }

    if (d.v !== initial) {

      onCommit(d.v.trim() === '' ? undefined : n);

    }

  };

  return <input aria-label={keyword} aria-invalid={bad || undefined} className={`num ${bad ? 'bad' : ''}`} inputMode="decimal" value={d.v} readOnly={readOnly} placeholder="—"
    onFocus={d.focus} onBlur={commit} onChange={(e) => d.setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).blur()} />;

}

const BAD_JSON = 'This is not complete JSON. Check the quotes and brackets.';

//
// A value typed as JSON. Text needs no quotes, but something that starts like JSON has to be valid.
// @returns {{ value } | null} - null when it is broken JSON
//
function parseValue(t: string): { value: unknown } | null {

  try {

    return { value: JSON.parse(t) };

  } catch {

    return /^\s*["[{]/.test(t) ? null : { value: t };

  }

}

function JsonField({ value, present, onCommit, readOnly }: { value: unknown; present: boolean; onCommit(v: unknown): void; readOnly?: boolean }) {

  const initial = present ? JSON.stringify(value) : '';
  const keyword = useContext(FieldName);
  const d = useDraftValue(initial);

  const typed = d.v.trim() ? parseValue(d.v) : { value: undefined };

  const commit = () => {

    d.blur();

    if (!typed) {

      return d.setV(initial);

    }

    if (d.v !== initial) {

      onCommit(typed.value);

    }

  };

  return <input aria-label={keyword} aria-invalid={!typed || undefined} className={`mono ${typed ? '' : 'bad'}`} title={typed ? undefined : BAD_JSON} value={d.v} readOnly={readOnly} placeholder="JSON value, e.g. 42, &quot;text&quot;, true"
    onFocus={d.focus} onBlur={commit} onChange={(e) => d.setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).blur()} />;

}

function ValuesField({ values, onCommit, readOnly }: { values: unknown[] | undefined; onCommit(v: unknown[] | undefined): void; readOnly?: boolean }) {

  const [draftV, setDraftV] = useState('');
  const keyword = useContext(FieldName);
  const bad = !!draftV.trim() && !parseValue(draftV);

  const add = () => {

    if (!draftV.trim()) {

      return;

    }

    const typed = parseValue(draftV);

    if (!typed) {

      return;

    }

    onCommit([...(values ?? []), typed.value]); setDraftV('');

  };

  return (
    <div className="values" role="group" aria-label={keyword}>
      {(values ?? []).map((v, i) => (
        <span key={i} className="chip">
          <code>{JSON.stringify(v)}</code>
          {!readOnly && <button className="x" aria-label={`Remove ${JSON.stringify(v)}`} onClick={() => {

            const n = values!.filter((_, j) => j !== i); onCommit(n.length ? n : undefined);

          }}><X size={11} /></button>}
        </span>
      ))}
      {!readOnly && <input aria-label={`Add a value to ${keyword}`} aria-invalid={bad || undefined} className={`mono chip-input ${bad ? 'bad' : ''}`} title={bad ? BAD_JSON : undefined} value={draftV} placeholder="add value…" onChange={(e) => setDraftV(e.target.value)}
        onKeyDown={(e) => {

          if (e.key === 'Enter') {

            e.preventDefault(); add();

          }

        }} onBlur={add} />}
    </div>
  );

}

function PatternField({ value, onCommit, readOnly }: { value: unknown; onCommit(v: string | undefined): void; readOnly?: boolean }) {

  const [test, setTest] = useState('');
  const pattern = typeof value === 'string' ? value : '';
  let re: RegExp | null = null, err = '';

  try {

    if (pattern) {

      re = new RegExp(pattern, 'u');

    }

  } catch (e) {

    err = (e as Error).message;

  }

  return (
    <div className="pattern">
      <TextField value={value} onCommit={onCommit} mono readOnly={readOnly} placeholder="^[a-z]+$" />
      {err && <div className="err-text">{err}</div>}
      {re && (
        <div className="pattern-test">
          <input aria-label="Test a value" value={test} onChange={(e) => setTest(e.target.value)} placeholder="Test a value…" />
          {test && (re.test(test) ? <span className="ok-text"><Check size={13} /> matches</span> : <span className="err-text"><CircleX size={13} /> no match</span>)}
        </div>
      )}
    </div>
  );

}

function Toggle({ value, onChange, label, readOnly }: { value: boolean; onChange(on: boolean): void; label: string; readOnly?: boolean }) {

  return (
    <button type="button" className={`toggle ${value ? 'on' : ''}`} disabled={readOnly} onClick={() => onChange(!value)} role="switch" aria-checked={value}>
      <span className="knob" />{label}
    </button>
  );

}

function SchemaSwitch({ value, onCommit, readOnly }: { value: unknown; onCommit(v: unknown): void; readOnly?: boolean }) {

  const keyword = useContext(FieldName);
  const mode = value === undefined || value === true ? 'allow' : value === false ? 'deny' : 'schema';
  return (
    <div className="seg" role="group" aria-label={keyword}>
      {([['allow', 'Allowed'], ['deny', 'Not allowed'], ['schema', 'Must match…']] as const).map(([m, l]) => (
        <button key={m} type="button" aria-pressed={mode === m} className={mode === m ? 'on' : ''} disabled={readOnly}
          onClick={() => onCommit(m === 'allow' ? undefined : m === 'deny' ? false : isObj(value) ? value : { type: 'string' })}>{l}</button>
      ))}
    </div>
  );

}

function RequiredList({ s, onCommit, readOnly }: { s: Obj; onCommit(v: string[] | undefined): void; readOnly?: boolean }) {

  const req = Array.isArray(s.required) ? (s.required as string[]) : [];
  const props = isObj(s.properties) ? Object.keys(s.properties) : [];
  const missing = req.filter((r) => !props.includes(r));
  return (
    <div className="values" role="group" aria-label="required">
      {props.map((p) => (
        <button key={p} type="button" aria-pressed={req.includes(p)} className={`chip toggle-chip ${req.includes(p) ? 'on' : ''}`} disabled={readOnly}
          onClick={() => {

            const n = req.includes(p) ? req.filter((r) => r !== p) : props.filter((x) => req.includes(x) || x === p); onCommit(n.length ? n : undefined);

          }}>
          {p}
        </button>
      ))}
      {missing.map((m) => <span key={m} className="chip warn" title="Required but not declared in properties">{m} ?</span>)}
      {!props.length && !missing.length && <span className="hint">No properties yet.</span>}
    </div>
  );

}
