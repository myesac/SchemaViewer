// ----------------------------------------------------------------------------------
//  Name:    SchemaOptimiser.tsx
//  Author:  Mark Casey
//
//  Purpose: The Schema Optimiser window: reviews the open schema, shows what to improve, and
//           offers an optimised version once it is tested to give the same results.
//
//  Exported API:
//   • SchemaOptimiser()            → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, CircleAlert, Copy, Download, GitCompare, LoaderCircle, X } from 'lucide-react';
import { saveLocalFile } from '../lib/files';
import { useEscape, useFocusTrap } from '../lib/focus';
import { encodePointer } from '../lib/json-paths';
import type { Finding, Review } from '../lib/optimiser';
import type { OptimiserCheck } from '../lib/optimiser-check';
import { startOptimiser } from '../lib/optimiser-client';
import { ADVICE, comparisonRows, performanceNote, SECTIONS, testNote, toMarkdown } from '../lib/optimiser-report';
import { STEPS, type StepId } from '../lib/optimiser-steps';
import type { OptimiserRequest } from '../lib/optimiser.worker';
import type { Seg } from '../lib/schema-model';
import { count } from '../lib/text';

// ── Types ──────────────────────────────────────────────────
interface Props {
  name:    string;                              // of the schema
  request: Omit<OptimiserRequest, 'steps'>;     // as it was when the window opened
  onShow(path: Seg[]): void;
  onCompare(optimised: string): void;
  onApply(optimised: string): void;
  notify(text: string, kind?: 'err'): void;
  onClose(): void;
}

// ── Constants ──────────────────────────────────────────────
const PLACES_SHOWN = 8;
const PREVIEW_CHARS = 100_000;               // more makes the window slow

// ── Component ──────────────────────────────────────────────
export function SchemaOptimiser({ name, request, onShow, onCompare, onApply, notify, onClose }: Props) {

  const [input] = useState(request);
  const [steps, setSteps] = useState<StepId[] | undefined>(undefined);
  const [review, setReview] = useState<Review | null>(null);
  const [check, setCheck] = useState<OptimiserCheck | null>(null);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useFocusTrap(box);
  useEscape(onClose);

  useEffect(() => {

    setCheck(null); setError('');
    return startOptimiser({ ...input, steps }, (r) => {

      if ('review' in r) {

        setReview(r.review);

      } else if ('check' in r) {

        setCheck(r.check);

      } else {

        setError(r.error);

      }

    });

  }, [input, steps]);

  const toggle = (id: StepId, on: boolean) => {

    const now = review!.steps.filter((s) => s.on).map((s) => s.id);
    setSteps(on ? [...now, id] : now.filter((x) => x !== id));

  };

  const tested = check?.status === 'done' && check.same && review?.proven !== false;
  const status = error || (!review ? 'Reviewing the schema…' : !check ? 'Testing the optimised schema…' : !review.changed ? 'There is nothing to apply.' : tested ? 'Tested: same results as the original.' : 'Not ready to use. See Tests.');
  const busy = !error && !check;

  const saveReport = async () => {

    try {

      if (await saveLocalFile(`${name.replace(/(\.schema)?\.json$/i, '').replace(/[^\w.-]+/g, '-')}-review.md`, toMarkdown(name, review!, check))) {

        notify('Report saved');

      }

    } catch (e) {

      notify((e as Error).message, 'err');

    }

  };

  const copy = () => navigator.clipboard.writeText(review!.text).then(() => notify('Optimised schema copied'), () => notify('The browser did not allow copying. Use Compare instead.', 'err'));

  return (
    <div className="backdrop" onMouseDown={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="opt-title" tabIndex={-1} className="modal opt-modal" onMouseDown={(e) => e.stopPropagation()}>
        <header>
          <h2 id="opt-title">Schema Optimiser · {name}</h2>
          <button className="icon" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </header>
        <div className="opt-main">
          <nav className="opt-nav" aria-label="Sections">
            {SECTIONS.map(([id, title], i) => (
              <button key={id} disabled={!review} onClick={() => body.current?.querySelector(`#opt-${id}`)?.scrollIntoView({ block: 'start' })}>{i + 1}. {title}</button>
            ))}
          </nav>
          <div className="opt-body" ref={body} tabIndex={0} role="region" aria-label="Review">
            {review && <Report review={review} check={check} onShow={onShow} onToggle={toggle} onCopy={copy} />}
            {!review && !error && <p className="hint">The review runs on this computer. Nothing is sent anywhere.</p>}
          </div>
        </div>
        <div className="actions opt-actions">
          <span className={`opt-status ${error || (review?.changed && check && !tested) ? 'err-text' : ''}`} role="status">{busy ? <LoaderCircle size={14} className="opt-spin" /> : tested ? <Check size={14} /> : null}{status}</span>
          <button onClick={saveReport} disabled={!review || busy}><Download size={14} /> Save report</button>
          <button onClick={() => onCompare(review!.text)} disabled={!review?.changed}><GitCompare size={14} /> Compare</button>
          <button className="primary" onClick={() => onApply(review!.text)} disabled={!review?.changed || !tested}>Use optimised schema</button>
        </div>
      </div>
    </div>
  );

}

// ── Report ─────────────────────────────────────────────────
function Section({ id, children }: { id: (typeof SECTIONS)[number][0]; children: ReactNode }) {

  const i = SECTIONS.findIndex((s) => s[0] === id);
  return <section id={`opt-${id}`}><h3>{i + 1}. {SECTIONS[i][1]}</h3>{children}</section>;

}

function Report({ review: r, check, onShow, onToggle, onCopy }: { review: Review; check: OptimiserCheck | null; onShow(p: Seg[]): void; onToggle(id: StepId, on: boolean): void; onCopy(): void }) {

  const quick = r.findings.filter((f) => f.quick), larger = r.findings.filter((f) => !f.quick);
  return (
    <>
      <Section id="summary"><p>{r.purpose}</p><p>{r.summary}</p></Section>
      <Section id="score">
        <p><strong className="opt-score">{r.score}</strong> out of 10</p>
        <p className="hint">{r.scoreWhy} It counts only what fixed rules can see, not whether the design suits its purpose.</p>
      </Section>
      <Section id="findings">
        <h4>What works well</h4>
        <ul>{r.good.map((g) => <li key={g}>{g}</li>)}</ul>
        <h4>Structure</h4>
        <ul>{r.structure.map((g) => <li key={g}>{g}</li>)}</ul>
        <h4>{r.findings.length ? 'What to look at' : 'Nothing was found to improve'}</h4>
        {r.findings.map((f) => <FindingRow key={f.id} f={f} onShow={onShow} />)}
      </Section>
      <Section id="advice">
        <Advice title="Quick wins" rows={quick} />
        <Advice title="Larger improvements" rows={larger} />
      </Section>
      <Section id="changes">
        {r.steps.length ? <p>Choose what goes into the optimised schema. Everything else above is for you to decide and change yourself.</p> : <p>There is nothing to change automatically.</p>}
        {STEPS.flatMap((s) => {

          const o = r.steps.find((x) => x.id === s.id);
          return o ? [(
            <label key={s.id} className="check opt-step">
              <input type="checkbox" checked={o.on} onChange={(e) => onToggle(s.id, e.target.checked)} />
              <span><strong>{s.label}</strong> ({count(o.count, 'place')}). {s.detail}{o.made.length > 0 && <span className="hint">New definitions: {o.made.join(', ')}</span>}</span>
            </label>
          )] : [];

        })}
      </Section>
      <Section id="schema">
        {r.changed ? (
          <>
            <div className="btn-row"><button onClick={onCopy}><Copy size={14} /> Copy</button></div>
            <pre className="tool-preview" tabIndex={0}>{r.text.slice(0, PREVIEW_CHARS)}</pre>
            {r.text.length > PREVIEW_CHARS && <p className="hint">Only the first part is shown. Copy and Compare have all of it.</p>}
          </>
        ) : <p>The schema stays as it is.</p>}
      </Section>
      <Section id="comparison">
        <Table head={['', 'Original', 'Optimised', 'Difference']} rows={comparisonRows(r, check)} />
        {check?.status === 'done' && <p className="hint">{performanceNote}</p>}
      </Section>
      <Section id="tests">
        <p>{check ? testNote(r, check) : 'Testing…'}</p>
        {check?.status === 'done' && <Table head={['Kind', 'Cases', 'Accepted', 'Same result', 'Example']}
          rows={check.rows.map((x) => [x.kind, String(x.total), String(x.valid), String(x.same), x.example ? `${x.example.what} (${x.example.valid ? 'accepted' : 'refused'})` : ''])} />}
        <h4>Tests to keep yourself</h4>
        <ul>{ADVICE.map((a) => <li key={a}>{a}</li>)}</ul>
      </Section>
      <Section id="questions">{r.questions.length ? <ul>{r.questions.map((q) => <li key={q}>{q}</li>)}</ul> : <p>None.</p>}</Section>
    </>
  );

}

const Priority = ({ f }: { f: Finding }) => <span className={`badge opt-${f.priority.toLowerCase()}`}>{f.priority}</span>;

function FindingRow({ f, onShow }: { f: Finding; onShow(p: Seg[]): void }) {

  return (
    <details className="opt-finding">
      <summary><Priority f={f} /><span>{f.today}</span></summary>
      <p>{f.why}</p>
      <p><strong>{f.change}</strong></p>
      <p className="hint">{f.proven ? <><CircleAlert size={12} /> A certain problem.</> : 'A possible improvement: it depends on what you want.'}</p>
      {f.places.length > 0 && (
        <div className="opt-places">
          {f.places.slice(0, PLACES_SHOWN).map((p) => <button key={encodePointer(p)} className="mono" title="Show in the schema" onClick={() => onShow(p)}>#{encodePointer(p)}</button>)}
          {f.total > PLACES_SHOWN && <span className="hint">and {f.total - PLACES_SHOWN} more</span>}
        </div>
      )}
    </details>
  );

}

function Advice({ title, rows }: { title: string; rows: Finding[] }) {

  return (
    <>
      <h4>{title}</h4>
      {rows.length ? <Table head={['Priority', 'Today', 'Recommended change', 'Why', 'Impact', 'Breaking']} rows={rows.map((f) => [<Priority key="p" f={f} />, f.today, f.change, f.why, f.impact, f.breaking])} /> : <p>None.</p>}
    </>
  );

}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {

  return (
    <div className="opt-table">
      <table>
        <thead><tr>{head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );

}
