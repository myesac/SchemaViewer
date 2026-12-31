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
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react';
import { COMBINATORS, isObj, jsonType, typesOf, type Obj } from '../lib/schema-model';
import { flatten, generateSample } from '../lib/sample';
import { nameOf, placesOf, placeOfProblem, placesAbove, renumber, type Places } from '../lib/form-places';
import { encodePointer } from '../lib/json-paths';
import { count } from '../lib/text';
import type { Problem } from '../lib/validator';

interface Props {
  root:       unknown;
  value:      unknown;
  valid:      boolean;
  problems:   Problem[];               // the same array while the errors are the same
  current:    boolean;                 // the problems belong to this text, not to an earlier one
  onlyErrors: boolean;
  onOnlyErrors(on: boolean): void;
  target:     Problem | null;          // the error to go to
  onTargetShown(): void;
  onChange(v: unknown): void;
  undo?: () => void;                   // not set when there is nothing to undo
  redo?: () => void;
}

//
// A live form generated from the schema; edits write straight back into the data.
// Sections are closed, except those with errors.
//
export function FormPreview({ root, value, valid, problems, current, onlyErrors, onOnlyErrors, target, onTargetShown, onChange, undo, redo }: Props) {

  const places = useMemo(() => placesOf(problems), [problems]);
  const [all, setAll] = useState<boolean | null>(null);                                    // after "Open all" or "Close all"
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());     // sections opened or closed by hand
  // Every place that had an error. A field that is corrected stays where it is while the user types in it.
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [counted, setCounted] = useState<Places | null>(null);

  if (current && counted !== places) {

    setCounted(places); setSeen(new Set([...seen, ...places.counts.keys()]));

  }

  const box = useRef<HTMLDivElement>(null);
  const [going, setGoing] = useState<string | null>(null);        // the place to go to once its sections are open

  useEffect(() => {

    if (!target) {

      return;

    }

    const place = placeOfProblem(target), above = placesAbove(place);
    setChoices((c) => new Map([...c, ...above.map((p) => [p, true] as const)]));
    setSeen((s) => new Set([...s, ...above]));
    setGoing(place);

  }, [target]);
  useEffect(() => {

    if (going !== null) {

      goTo(box.current, going); setGoing(null); onTargetShown();

    }

  }, [going, onTargetShown]);

  const start = (open: boolean | null, errors: ReadonlySet<string>) => {

    setAll(open); setChoices(new Map()); setSeen(errors);

  };

  if (!valid) {

    return <div className="form-empty">The data is not valid JSON. Fix it in the JSON tab to use the form.</div>;

  }

  const ctx: Ctx = {
    root, places, seen, onlyErrors,
    isOpen: (place) => choices.get(place) ?? all ?? seen.has(place),
    setOpen: (place, open) => setChoices(new Map(choices).set(place, open)),
    moveItems: (list, to) => {

      const follow = (p: string) => renumber(p, list, to);
      setSeen(new Set([...seen].map(follow).filter((p) => p !== null)));
      setChoices(new Map([...choices].flatMap(([p, open]) => {

        const n = follow(p);
        return n === null ? [] : [[n, open] as const];

      })));

    },
  };
  const hasSections = (isObj(value) || Array.isArray(value)) && Object.values(value).some((v) => typeof v === 'object' && v !== null);

  return (
    <>
      <div className="form-bar">
        <label className="check"><input type="checkbox" checked={onlyErrors} disabled={!onlyErrors && !problems.length} onChange={(e) => {

          start(null, new Set(places.counts.keys())); onOnlyErrors(e.target.checked);

        }} /> Only fields with errors</label>
        <span className="hint" role="status">{problems.length ? count(problems.length, 'error') : onlyErrors && current ? 'No errors left' : ''}</span>
        <div className="form-bar-end">
          <button className="icon" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!undo} onClick={undo}><Undo2 size={14} /></button>
          <button className="icon" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!redo} onClick={redo}><Redo2 size={14} /></button>
          {hasSections && <><button className="ghost small" onClick={() => start(true, seen)}>Open all</button>
            <button className="ghost small" onClick={() => start(false, seen)}>Close all</button></>}
        </div>
      </div>
      <div className="form-preview" ref={box}>
        {onlyErrors && !seen.size
          ? <div className="form-empty">No fields have errors. <button className="link" onClick={() => onOnlyErrors(false)}>Show all fields</button></div>
          : <FieldFor ctx={ctx} schema={root} value={value} path={[]} onChange={onChange} label={undefined} depth={0} />}
      </div>
    </>
  );

}

//
// Shows a place in the form and puts the cursor in it. A place without a field of its own is shown at the
// nearest one around it.
//
function goTo(box: HTMLElement | null, place: string) {

  const all = [...(box?.querySelectorAll<HTMLElement>('[data-place]') ?? [])];
  const el = placesAbove(place).reverse().map((p) => all.find((e) => e.dataset.place === p)).find(Boolean);

  if (!el) {

    box?.scrollTo({ top: 0 }); return;

  }

  const field = el.querySelector<HTMLElement>('.fhead, input:not([type=checkbox]), select, textarea') ?? el.querySelector<HTMLElement>('input, button');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Only a message there, such as for a property the schema does not describe.
  if (!field) {

    el.tabIndex = -1;

  }

  (field ?? el).focus({ preventScroll: true });
  // A long section is shown from its top.
  el.scrollIntoView({ block: el.offsetHeight > (box?.clientHeight ?? 0) ? 'start' : 'center', behavior: still ? 'auto' : 'smooth' });
  el.animate([{ backgroundColor: 'var(--accent-soft)' }, { backgroundColor: 'transparent' }], { duration: 1500 });

}

interface Ctx {
  root:       unknown;
  places:     Places;
  seen:       ReadonlySet<string>;
  onlyErrors: boolean;
  isOpen(place: string): boolean;
  setOpen(place: string, open: boolean): void;
  moveItems(list: string, to: (i: number) => number | null): void;
}

//
// Which of these properties or items to show. When only an object itself has an error, the cause can be
// in any of them, so all are shown.
//
function shownOf<K extends string | number>(ctx: Ctx, path: (string | number)[], keys: K[]): { shown: K[]; filtered: boolean } {

  const wrong = ctx.onlyErrors ? keys.filter((k) => ctx.seen.has(encodePointer([...path, k]))) : [];
  return wrong.length ? { shown: wrong, filtered: true } : { shown: keys, filtered: false };

}

// inner: the label is already shown, by the item of a list or by a choice (which also shows the errors)
interface FieldProps { inner?: 'item' | 'option';  ctx: Ctx; schema: unknown; value: unknown; path: (string | number)[]; onChange(v: unknown): void; label?: string; required?: boolean; depth: number; onRemove?(): void }

// What ties an input to its label, description and errors, for screen readers.
interface Named { id?: string; 'aria-label'?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }

// A field without a label of its own, such as an item of a list, is named after its place: "languages 0".
const placeName = (path: (string | number)[]) => (path.length ? path.slice(typeof path.at(-1) === 'number' ? -2 : -1).join(' ') : 'Data');

const INPUT_TYPES: Record<string, string> = { email: 'email', uri: 'url', date: 'date', time: 'time', 'date-time': 'text' };

function Errors({ ctx, path, id }: { ctx: Ctx; path: (string | number)[]; id?: string }) {

  const e = ctx.places.messages.get(encodePointer(path));
  return e ? <div className="ferrs" id={id} data-place={encodePointer(path)}>{e.map((m, i) => <div key={i}>{m}</div>)}</div> : null;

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
  const title = p.inner ? undefined : typeof s.title === 'string' ? s.title : p.label;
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
        {(named) => (
          <select {...named} value={idx} onChange={(e) => onChange((s.enum as unknown[])[Number(e.target.value)])}>
            {idx < 0 && <option value={-1}>— choose —</option>}
            {(s.enum as unknown[]).map((v, i) => <option key={i} value={i}>{typeof v === 'string' ? v : JSON.stringify(v)}</option>)}
          </select>
        )}
      </Shell>
    );

  }

  const types = typesOf(s);
  const nullable = types.includes('null');
  const actual = jsonType(value);
  let type = types.find((t) => t === actual || (t === 'number' && actual === 'integer')) ?? types.find((t) => t !== 'null')
    ?? (isObj(s.properties) ? 'object' : 'items' in s || 'prefixItems' in s ? 'array' : value === undefined ? 'string' : actual);

  if (nullable && value === null) {

    type = 'null';

  }

  const nullToggle = nullable && (
    <label className="fnull"><input type="checkbox" aria-label={`${title ?? placeName(p.path)}: null`} checked={value === null}
      onChange={(e) => onChange(e.target.checked ? null : generateSample(ctx.root, { ...s, type: types.find((t) => t !== 'null') }, { mode: 'required' }))} /> null</label>
  );

  switch (type) {
    case 'null': return <Shell {...shell} extra={nullToggle}><span className="hint">null</span></Shell>;
    case 'object': return <ObjectField {...shell} s={s} extra={nullToggle} />;
    case 'array': return <ArrayField {...shell} s={s} extra={nullToggle} />;
    case 'boolean':
      return <Shell {...shell} extra={nullToggle}>{(named) => <label className="fbool"><input {...named} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> {value === true ? 'true' : 'false'}</label>}</Shell>;
    case 'integer': case 'number':
      return (
        <Shell {...shell} extra={nullToggle}>
          {(named) => (
            <input {...named} type="number" value={typeof value === 'number' ? value : ''} step={type === 'integer' ? 1 : 'any'}
              min={typeof s.minimum === 'number' ? s.minimum : undefined} max={typeof s.maximum === 'number' ? s.maximum : undefined}
              onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
          )}
        </Shell>
      );

    case 'string': {

      const fmt = typeof s.format === 'string' ? s.format : '';
      const long = typeof s.maxLength === 'number' ? s.maxLength > 120 : false;
      const v = typeof value === 'string' ? value : '';
      return (
        <Shell {...shell} extra={nullToggle}>
          {(named) => (long ? <textarea {...named} value={v} rows={3} onChange={(e) => onChange(e.target.value)} />
            : <input {...named} type={INPUT_TYPES[fmt] ?? 'text'} value={v} placeholder={fmt || (typeof s.pattern === 'string' ? s.pattern : '')}
              maxLength={typeof s.maxLength === 'number' ? s.maxLength : undefined} onChange={(e) => onChange(e.target.value)} />)}
        </Shell>
      );

    }

    default:
      return <Shell {...shell}>{(named) => <JsonInput named={named} value={value} onChange={onChange} />}</Shell>;
  }

}

//
// The label, description and errors around a field.
// @param section  - set for a field with fields inside it: it can be closed, and then shows this summary
// @param children - a function for a field with one input, which gets what names that input;
//                   otherwise the content, which becomes a named group
//
function Shell({ label, desc, required, children, ctx, path, extra, onRemove, inner, section }: FieldProps & { desc?: string; section?: string; children: React.ReactNode | ((named: Named) => React.ReactNode); extra?: React.ReactNode }) {

  const id = useId();
  const single = typeof children === 'function';
  const place = encodePointer(path);
  const closable = section !== undefined && label !== undefined && path.length > 0;
  const open = !closable || ctx.isOpen(place);
  const wrong = ctx.places.messages.has(place) && inner !== 'option';
  const about = [desc && open && `${id}d`, wrong && `${id}e`].filter(Boolean).join(' ') || undefined;
  const name = <>{label}{required && <span className="freq" aria-hidden="true">*</span>}{required && <span className="sr-only"> (required)</span>}</>;
  const group = (single && !closable) || label === undefined ? {} : { role: 'group', 'aria-labelledby': `${id}n`, 'aria-describedby': about };

  return (
    <div className="ffield" data-place={place} {...group}>
      {label !== undefined && (
        <div className="flabel-row">
          {closable ? <SectionHead open={open} summary={section} errors={ctx.places.counts.get(place)} onToggle={() => ctx.setOpen(place, !open)}><span className="fname" id={`${id}n`}>{name}</span></SectionHead>
            : single ? <label className="fname" htmlFor={id}>{name}</label> : <span className="fname" id={`${id}n`}>{name}</span>}
          {extra}
          {onRemove && <button className="icon" title="Remove" aria-label={`Remove ${label}`} onClick={onRemove}><X size={12} /></button>}
        </div>
      )}
      {desc && open && <div className="fdesc" id={`${id}d`}>{desc}</div>}
      {!open ? null : single ? children({ id, 'aria-label': closable ? `${label}: option` : label === undefined ? placeName(path) : undefined, 'aria-describedby': about, 'aria-invalid': wrong || undefined }) : children}
      {inner !== 'option' && <Errors ctx={ctx} path={path} id={`${id}e`} />}
    </div>
  );

}

function SectionHead({ open, summary, errors = 0, onToggle, children }: { open: boolean; summary?: string; errors?: number; onToggle(): void; children: React.ReactNode }) {

  return (
    <button type="button" className={`fhead ${open ? 'open' : ''}`} aria-expanded={open} onClick={onToggle}>
      <ChevronRight size={14} />{children}
      {summary && <span className="fsum">{summary}</span>}
      {errors > 0 && <span className="fcount">{count(errors, 'error')}</span>}
    </button>
  );

}

const summaryOf = (v: unknown) => (Array.isArray(v) ? count(v.length, 'item') : isObj(v) ? count(Object.keys(v).length, 'field') : 'empty');

function ObjectField(p: FieldProps & { s: Obj; desc?: string; extra?: React.ReactNode }) {

  const { s, value, onChange, ctx, path, depth } = p;
  const obj = isObj(value) ? value : {};
  const props = isObj(s.properties) ? s.properties : {};
  const req = Array.isArray(s.required) ? (s.required as string[]) : [];
  const present = Object.keys(props).filter((k) => k in obj || req.includes(k));
  const missing = Object.keys(props).filter((k) => !present.includes(k));
  const extras = Object.keys(obj).filter((k) => !(k in props));
  const { shown, filtered } = shownOf(ctx, path, [...present, ...extras]);
  // Errors about properties that have no field here, such as a required one the schema does not describe.
  const stray = (ctx.places.about.get(encodePointer(path)) ?? []).filter((k) => !present.includes(k) && !extras.includes(k));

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
      {present.filter((k) => shown.includes(k)).map((k) => (
        <FieldFor key={k} ctx={ctx} schema={props[k]} value={obj[k]} path={[...path, k]} label={k} required={req.includes(k)} depth={depth + 1}
          onChange={(v) => set(k, v)} onRemove={req.includes(k) ? undefined : () => set(k, undefined)} />
      ))}
      {extras.filter((k) => shown.includes(k)).map((k) => (
        <div key={k} className="ffield" data-place={encodePointer([...path, k])}>
          <div className="flabel-row"><span className="fname muted">{k}</span><span className="hint">not in schema</span>
            <button className="icon" title="Remove" aria-label={`Remove ${k}`} onClick={() => set(k, undefined)}><X size={12} /></button></div>
          <JsonInput named={{ 'aria-label': `${k} (not in schema)` }} value={obj[k]} onChange={(v) => set(k, v)} />
          <Errors ctx={ctx} path={[...path, k]} />
        </div>
      ))}
      {stray.map((k) => <Errors key={k} ctx={ctx} path={[...path, k]} />)}
      {missing.length > 0 && !filtered && (
        <div className="fadd">
          {missing.map((k) => <button key={k} className="small" onClick={() => {

            ctx.setOpen(encodePointer([...path, k]), true); set(k, generateSample(ctx.root, props[k], { mode: 'required' }));

          }}><Plus size={11} /> {k}</button>)}
        </div>
      )}
      {!present.length && !missing.length && !extras.length && <div className="hint">No properties defined.</div>}
    </div>
  );

  if (p.label === undefined) {

    return <>{body}{p.inner !== 'option' && <Errors ctx={ctx} path={path} />}</>;

  }

  return <Shell {...p} section={summaryOf(value)}>{body}</Shell>;

}

function ArrayField(p: FieldProps & { s: Obj; desc?: string; extra?: React.ReactNode }) {

  const { s, value, onChange, ctx, path, depth } = p;
  const arr = Array.isArray(value) ? value : [];
  const prefix = Array.isArray(s.prefixItems) ? s.prefixItems : Array.isArray(s.items) ? s.items : [];
  const rest = Array.isArray(s.items) ? s.additionalItems : s.items;
  const schemaAt = (i: number) => (i < prefix.length ? prefix[i] : rest ?? {});
  const canAdd = !(rest === false && arr.length >= prefix.length) && !(typeof s.maxItems === 'number' && arr.length >= s.maxItems);

  const place = encodePointer(path);
  const { shown, filtered } = shownOf(ctx, path, arr.map((_, i) => i));

  const move = (i: number, d: number) => {

    const n = [...arr]; [n[i], n[i + d]] = [n[i + d], n[i]];
    ctx.moveItems(place, (x) => (x === i ? i + d : x === i + d ? i : x)); onChange(n);

  };

  return (
    <Shell {...p} section={summaryOf(arr)}>
      <div className="farray">
        {shown.map((i) => {

          const v = arr[i], at = encodePointer([...path, i]);
          const closable = isObj(v) || Array.isArray(v), open = !closable || ctx.isOpen(at);
          return (
            <div key={i} className="fitem" data-place={at}>
              <div className="fitem-head">
                {closable
                  ? <SectionHead open={open} summary={summaryOf(v)} errors={ctx.places.counts.get(at)} onToggle={() => ctx.setOpen(at, !open)}><span className="findex">{i}</span><span className="fname">{nameOf(v)}</span></SectionHead>
                  : <span className="findex">{i}</span>}
                <span className="row-fill" />
                <button className="icon" title="Move up" aria-label={`Move ${placeName([...path, i])} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={12} /></button>
                <button className="icon" title="Move down" aria-label={`Move ${placeName([...path, i])} down`} disabled={i === arr.length - 1} onClick={() => move(i, 1)}><ArrowDown size={12} /></button>
                <button className="icon danger" title="Remove" aria-label={`Remove ${placeName([...path, i])}`} onClick={() => {

                  ctx.moveItems(place, (x) => (x === i ? null : x > i ? x - 1 : x)); onChange(arr.filter((_, j) => j !== i));

                }}><Trash2 size={12} /></button>
              </div>
              {open && <FieldFor ctx={ctx} schema={schemaAt(i)} value={v} inner={closable ? 'item' : undefined} path={[...path, i]} depth={depth + 1} onChange={(nv) => {

                const n = [...arr]; n[i] = nv; onChange(n);

              }} />}
            </div>
          );

        })}
        {canAdd && !filtered && <button className="small" onClick={() => {

          ctx.setOpen(encodePointer([...path, arr.length]), true); onChange([...arr, generateSample(ctx.root, schemaAt(arr.length), { mode: 'required' })]);

        }}><Plus size={11} /> Add item</button>}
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
    return t.length === 0 || t.includes(jsonType(value)) || (t.includes('number') && jsonType(value) === 'integer');

  };

  const typeMatch = () => branches.findIndex((_, i) => fitsType(i));
  const [picked, setPicked] = useState<number>(() => constMatch() ?? Math.max(0, typeMatch()));

  // Follow the data when it is edited elsewhere: a const match wins, then keep the
  // user's pick while the value still fits it, otherwise the first branch that fits.
  const discriminated = constMatch();
  const chosen = discriminated ?? (fitsType(picked) ? picked : Math.max(0, typeMatch()));

  const label = (i: number) => {

    const b = flatten(ctx.root, branches[i]) as Obj; return (isObj(b) && typeof b.title === 'string' && b.title) || `Option ${i + 1}`;

  };

  return (
    <Shell {...p} section={isObj(value) || Array.isArray(value) ? summaryOf(value) : undefined}>
      {(named) => (
        <div className="fchoice">
          <select {...named} onChange={(e) => {

            const i = Number(e.target.value); setPicked(i); onChange(generateSample(ctx.root, merged(i), { mode: 'required' }));

          }} value={chosen}>
            {branches.map((_, i) => <option key={i} value={i}>{label(i)}</option>)}
          </select>
          <FieldFor ctx={ctx} schema={merged(chosen)} value={value} path={p.path} inner="option" depth={p.depth + 1} onChange={onChange} />
        </div>
      )}
    </Shell>
  );

}

function JsonInput({ named, value, onChange }: { named: Named; value: unknown; onChange(v: unknown): void }) {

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

  return <input {...named} aria-invalid={bad || named['aria-invalid']} className={`mono ${bad ? 'bad' : ''}`} value={text} onChange={(e) => {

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
