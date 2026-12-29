// ----------------------------------------------------------------------------------
//  Name:    FormPreview.tsx
//  Author:  Mark Casey
//
//  Purpose: Live form generated from the schema; edits write back to the data JSON.
//
//  Exported API:
//   • FormPreview()                → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { COMBINATORS, isObj, typesOf, type Obj } from '../lib/schema-model';
import { flatten, generateSample } from '../lib/sample';
import { encodePointer } from '../lib/json-paths';
import type { Problem } from '../lib/validator';

interface Props { root: unknown; value: unknown; valid: boolean; onChange(v: unknown): void; problems: Problem[] }

//
// A live form generated from the schema; edits write straight back into the data.
//
export function FormPreview({ root, value, valid, onChange, problems }: Props) {

  const errors = useMemo(() => {

    const m = new Map<string, string[]>();

    for (const p of problems) {

      m.set(p.path, [...(m.get(p.path) ?? []), p.message]);

    }

    return m;

  }, [problems]);

  if (!valid) {

    return <div className="form-empty">The data is not valid JSON. Fix it in the JSON tab to use the form.</div>;

  }

  const ctx: Ctx = { root, errors };
  return (
    <div className="form-preview">
      <FieldFor ctx={ctx} schema={root} value={value} path={[]} onChange={onChange} label={undefined} depth={0} />
    </div>
  );

}

interface Ctx { root: unknown; errors: Map<string, string[]> }
interface FieldProps { ctx: Ctx; schema: unknown; value: unknown; path: (string | number)[]; onChange(v: unknown): void; label?: string; required?: boolean; depth: number; onRemove?(): void }

const kindOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'number') : typeof v);
const INPUT_TYPES: Record<string, string> = { email: 'email', uri: 'url', date: 'date', time: 'time', 'date-time': 'text' };

function Errors({ ctx, path }: { ctx: Ctx; path: (string | number)[] }) {

  const e = ctx.errors.get(encodePointer(path));
  return e ? <div className="ferrs">{e.map((m, i) => <div key={i}>{m}</div>)}</div> : null;

}

function FieldFor(p: FieldProps) {

  const { ctx, value, onChange, depth } = p;

  if (depth > 12) {

    return <div className="hint">Nesting too deep to display.</div>;

  }

  if (p.schema === false) {

    return <Shell {...p}><div className="hint">Not allowed (schema is false)</div></Shell>;

  }

  const s = (flatten(ctx.root, p.schema) ?? {}) as Obj;
  const title = typeof s.title === 'string' ? s.title : p.label;
  const desc = typeof s.description === 'string' ? s.description : undefined;
  const shell = { ...p, label: title, desc };

  // Choice between alternatives (oneOf / anyOf).
  const comb = COMBINATORS.find((c) => c !== 'allOf' && Array.isArray(s[c]));

  if (comb) {

    return <Choice {...shell} s={s} comb={comb} />;

  }

  if ('const' in s) {

    return <Shell {...shell}><code className="fconst">{JSON.stringify(s.const)}</code></Shell>;

  }

  if (Array.isArray(s.enum)) {

    const idx = s.enum.findIndex((e) => JSON.stringify(e) === JSON.stringify(value));
    return (
      <Shell {...shell}>
        <select value={idx} onChange={(e) => onChange((s.enum as unknown[])[Number(e.target.value)])}>
          {idx < 0 && <option value={-1}>— choose —</option>}
          {(s.enum as unknown[]).map((v, i) => <option key={i} value={i}>{typeof v === 'string' ? v : JSON.stringify(v)}</option>)}
        </select>
      </Shell>
    );

  }

  const types = typesOf(s);
  const nullable = types.includes('null');
  const actual = kindOf(value);
  let type = types.find((t) => t === actual || (t === 'number' && actual === 'integer')) ?? types.find((t) => t !== 'null')
    ?? (isObj(s.properties) ? 'object' : 'items' in s || 'prefixItems' in s ? 'array' : value === undefined ? 'string' : actual);

  if (nullable && value === null) {

    type = 'null';

  }

  const nullToggle = nullable && (
    <label className="fnull"><input type="checkbox" checked={value === null}
      onChange={(e) => onChange(e.target.checked ? null : generateSample(ctx.root, { ...s, type: types.find((t) => t !== 'null') }, { mode: 'required' }))} /> null</label>
  );

  switch (type) {
    case 'null': return <Shell {...shell} extra={nullToggle}><span className="hint">null</span></Shell>;
    case 'object': return <ObjectField {...shell} s={s} extra={nullToggle} />;
    case 'array': return <ArrayField {...shell} s={s} extra={nullToggle} />;
    case 'boolean':
      return <Shell {...shell} extra={nullToggle}><label className="fbool"><input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> {value === true ? 'true' : 'false'}</label></Shell>;
    case 'integer': case 'number':
      return (
        <Shell {...shell} extra={nullToggle}>
          <input type="number" value={typeof value === 'number' ? value : ''} step={type === 'integer' ? 1 : 'any'}
            min={typeof s.minimum === 'number' ? s.minimum : undefined} max={typeof s.maximum === 'number' ? s.maximum : undefined}
            onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
        </Shell>
      );

    case 'string': {

      const fmt = typeof s.format === 'string' ? s.format : '';
      const long = typeof s.maxLength === 'number' ? s.maxLength > 120 : false;
      const v = typeof value === 'string' ? value : '';
      return (
        <Shell {...shell} extra={nullToggle}>
          {long ? <textarea value={v} rows={3} onChange={(e) => onChange(e.target.value)} />
            : <input type={INPUT_TYPES[fmt] ?? 'text'} value={v} placeholder={fmt || (typeof s.pattern === 'string' ? s.pattern : '')}
              maxLength={typeof s.maxLength === 'number' ? s.maxLength : undefined} onChange={(e) => onChange(e.target.value)} />}
        </Shell>
      );

    }

    default:
      return <Shell {...shell}><JsonInput value={value} onChange={onChange} /></Shell>;
  }

}

function Shell({ label, desc, required, children, ctx, path, extra, onRemove }: FieldProps & { desc?: string; children: React.ReactNode; extra?: React.ReactNode }) {

  return (
    <div className="ffield">
      {label !== undefined && (
        <div className="flabel-row">
          <span className="fname">{label}{required && <span className="freq">*</span>}</span>
          {extra}
          {onRemove && <button className="icon" title="Remove" onClick={onRemove}><X size={12} /></button>}
        </div>
      )}
      {desc && <div className="fdesc">{desc}</div>}
      {children}
      <Errors ctx={ctx} path={path} />
    </div>
  );

}

function ObjectField(p: FieldProps & { s: Obj; desc?: string; extra?: React.ReactNode }) {

  const { s, value, onChange, ctx, path, depth } = p;
  const obj = isObj(value) ? value : {};
  const props = isObj(s.properties) ? s.properties : {};
  const req = Array.isArray(s.required) ? (s.required as string[]) : [];
  const present = Object.keys(props).filter((k) => k in obj || req.includes(k));
  const missing = Object.keys(props).filter((k) => !present.includes(k));
  const extras = Object.keys(obj).filter((k) => !(k in props));

  const set = (k: string, v: unknown) => {

    const n = { ...obj };

    if (v === undefined) {

      delete n[k];

    } else {

      n[k] = v;

    }

    onChange(n);

  };

  const body = (
    <div className={`fobject ${depth ? 'nested' : ''}`}>
      {present.map((k) => (
        <FieldFor key={k} ctx={ctx} schema={props[k]} value={obj[k]} path={[...path, k]} label={k} required={req.includes(k)} depth={depth + 1}
          onChange={(v) => set(k, v)} onRemove={req.includes(k) ? undefined : () => set(k, undefined)} />
      ))}
      {extras.map((k) => (
        <div key={k} className="ffield">
          <div className="flabel-row"><span className="fname muted">{k}</span><span className="hint">not in schema</span>
            <button className="icon" title="Remove" onClick={() => set(k, undefined)}><X size={12} /></button></div>
          <JsonInput value={obj[k]} onChange={(v) => set(k, v)} />
          <Errors ctx={ctx} path={[...path, k]} />
        </div>
      ))}
      {missing.length > 0 && (
        <div className="fadd">
          {missing.map((k) => <button key={k} className="small" onClick={() => set(k, generateSample(ctx.root, props[k], { mode: 'required' }))}><Plus size={11} /> {k}</button>)}
        </div>
      )}
      {!present.length && !missing.length && !extras.length && <div className="hint">No properties defined.</div>}
    </div>
  );

  if (p.label === undefined) {

    return <>{body}<Errors ctx={ctx} path={path} /></>;

  }

  return <Shell {...p}>{body}</Shell>;

}

function ArrayField(p: FieldProps & { s: Obj; desc?: string; extra?: React.ReactNode }) {

  const { s, value, onChange, ctx, path, depth } = p;
  const arr = Array.isArray(value) ? value : [];
  const prefix = Array.isArray(s.prefixItems) ? s.prefixItems : Array.isArray(s.items) ? s.items : [];
  const rest = Array.isArray(s.items) ? s.additionalItems : Array.isArray(s.prefixItems) ? s.items : s.items;
  const schemaAt = (i: number) => (i < prefix.length ? prefix[i] : rest ?? {});
  const canAdd = !(rest === false && arr.length >= prefix.length) && !(typeof s.maxItems === 'number' && arr.length >= s.maxItems);

  const move = (i: number, d: number) => {

    const n = [...arr]; [n[i], n[i + d]] = [n[i + d], n[i]]; onChange(n);

  };

  return (
    <Shell {...p}>
      <div className="farray">
        {arr.map((v, i) => (
          <div key={i} className="fitem">
            <div className="fitem-head">
              <span className="findex">{i}</span>
              <span className="row-fill" />
              <button className="icon" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={12} /></button>
              <button className="icon" disabled={i === arr.length - 1} onClick={() => move(i, 1)}><ArrowDown size={12} /></button>
              <button className="icon danger" onClick={() => onChange(arr.filter((_, j) => j !== i))}><Trash2 size={12} /></button>
            </div>
            <FieldFor ctx={ctx} schema={schemaAt(i)} value={v} path={[...path, i]} depth={depth + 1} onChange={(nv) => {

              const n = [...arr]; n[i] = nv; onChange(n);

            }} />
          </div>
        ))}
        {canAdd && <button className="small" onClick={() => onChange([...arr, generateSample(ctx.root, schemaAt(arr.length), { mode: 'required' })])}><Plus size={11} /> Add item</button>}
      </div>
    </Shell>
  );

}

function Choice(p: FieldProps & { s: Obj; comb: string; desc?: string }) {

  const { s, comb, ctx, value, onChange } = p;
  const branches = s[comb] as unknown[];
  const { [comb]: _b, ...base } = s;
  void _b;
  const merged = (i: number) => flatten(ctx.root, { allOf: [base, branches[i]] });

  // A branch whose const discriminators all match the value identifies it for certain.
  const constMatch = (): number | null => {

    for (let i = 0; i < branches.length; i++) {

      const b = flatten(ctx.root, branches[i]) as Obj;

      if (!isObj(b)) {

        continue;

      }

      const props = isObj(b.properties) ? b.properties : {};
      const consts = Object.entries(props).filter(([, ps]) => isObj(ps) && 'const' in ps);

      if (consts.length && isObj(value) && consts.every(([k, ps]) => JSON.stringify(value[k]) === JSON.stringify((ps as Obj).const))) {

        return i;

      }

    }

    return null;

  };

  const fitsType = (i: number) => {

    const t = typesOf(flatten(ctx.root, branches[i]));
    return t.length === 0 || t.includes(kindOf(value)) || (t.includes('number') && kindOf(value) === 'integer');

  };

  const typeMatch = () => branches.findIndex((_, i) => fitsType(i));
  const [picked, setPicked] = useState<number>(() => constMatch() ?? Math.max(0, typeMatch()));

  // Follow the data when it is edited elsewhere: a const match wins, then keep the
  // user's pick while the value still fits it, otherwise the first branch that fits.
  const discriminated = constMatch();
  const chosen = discriminated ?? (fitsType(picked) ? picked : Math.max(0, typeMatch()));
  const setChosen = setPicked;

  const label = (i: number) => {

    const b = flatten(ctx.root, branches[i]) as Obj; return (isObj(b) && typeof b.title === 'string' && b.title) || `Option ${i + 1}`;

  };

  return (
    <Shell {...p}>
      <div className="fchoice">
        <select value={chosen} onChange={(e) => {

          const i = Number(e.target.value); setChosen(i); onChange(generateSample(ctx.root, merged(i), { mode: 'required' }));

        }}>
          {branches.map((_, i) => <option key={i} value={i}>{label(i)}</option>)}
        </select>
        <FieldFor ctx={ctx} schema={merged(chosen)} value={value} path={p.path} depth={p.depth + 1} onChange={onChange} />
      </div>
    </Shell>
  );

}

function JsonInput({ value, onChange }: { value: unknown; onChange(v: unknown): void }) {

  const asText = (v: unknown) => (v === undefined ? '' : JSON.stringify(v));
  const [text, setText] = useState(asText(value));
  const [bad, setBad] = useState(false);
  const lastSent = useRef(asText(value));

  // Pick up changes made elsewhere (the JSON tab), but not the echo of our own edits.
  useEffect(() => {

    const incoming = asText(value);

    if (incoming !== lastSent.current) {

      lastSent.current = incoming;
      setText(incoming);
      setBad(false);

    }

  }, [value]);

  return <input className={`mono ${bad ? 'bad' : ''}`} value={text} onChange={(e) => {

    setText(e.target.value);

    try {

      const parsed = JSON.parse(e.target.value);
      lastSent.current = asText(parsed);
      onChange(parsed); setBad(false);

    } catch {

      setBad(true);

    }

  }} />;

}
