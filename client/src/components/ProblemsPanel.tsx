// ----------------------------------------------------------------------------------
//  Name:    ProblemsPanel.tsx
//  Author:  Mark Casey
//
//  Purpose: Lists schema and data validation problems; clicking one jumps to it.
//
//  Exported API:
//   • ProblemsPanel()              → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, BookOpen, CircleCheck, CircleX, Crosshair } from 'lucide-react';
import { getKeyword } from '../lib/keywords';
import type { Problem, ValidationResult } from '../lib/validator';

interface Props {
  result: ValidationResult;
  tab: 'schema' | 'data';
  onTab(t: 'schema' | 'data'): void;
  onSchemaProblem(p: Problem): void;
  onDataProblem(p: Problem): void;
  onShowRule(p: Problem): void;
  onExplain(keyword: string): void;
  hasData: boolean;
  listName?: string;               // the list whose entries are checked
  compact?: boolean;               // nothing to list: show the result beside the tabs
  current?: string;                // id of the data problem last jumped to
}

// Rows shown at first; the rest are added on request, to keep a long list quick.
const PAGE = 200;

export function ProblemsPanel({ result, tab, onTab, onSchemaProblem, onDataProblem, onShowRule, onExplain, hasData, listName, compact, current }: Props) {

  const [shown, setShown] = useState(PAGE);
  const box = useRef<HTMLDivElement>(null);

  const list = tab === 'schema' ? result.schemaProblems : result.dataProblems;
  const at = tab === 'data' ? list.findIndex((p) => p.id === current) : -1;
  const visible = list.slice(0, Math.max(shown, at + 1));
  const { entries } = result;

  useEffect(() => {

    setShown(PAGE);

  }, [result, tab]);
  useEffect(() => {

    box.current?.querySelector('.problem.current')?.scrollIntoView({ block: 'nearest' });

  }, [current]);

  const errs = (l: Problem[]) => l.filter((p) => p.severity === 'error').length;
  return (
    <div className="problems">
      <div className="problems-tabs">
        <button className={tab === 'schema' ? 'active' : ''} onClick={() => onTab('schema')}>
          Schema problems <Count n={result.schemaProblems.length} err={errs(result.schemaProblems) > 0} />
        </button>
        <button className={tab === 'data' ? 'active' : ''} onClick={() => onTab('data')}>
          Data validation <Count n={result.dataErrors} err />
        </button>
        {compact && list.length === 0 && <Empty tab={tab} result={result} hasData={hasData} />}
      </div>
      {!compact && <div className="problems-list" ref={box}>
        {tab === 'data' && entries && entries.invalid > 0 && (
          <div className="problems-sum">{entries.invalid} of {entries.total} entries{listName ? ` in “${listName}”` : ''} do not match the schema</div>
        )}
        {list.length === 0 && <Empty tab={tab} result={result} hasData={hasData} />}
        {visible.map((p) => (
          <div key={p.id} className={`problem ${p.severity} ${tab === 'data' && p.id === current ? 'current' : ''}`} role="button" tabIndex={0} aria-label={`${p.severity}: ${p.entry ? `${p.entry}: ` : ''}${p.message} at ${p.path || '/'}`}
            onClick={() => (tab === 'schema' ? onSchemaProblem(p) : onDataProblem(p))}
            onKeyDown={(e) => {

              if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {

                e.preventDefault(); (tab === 'schema' ? onSchemaProblem : onDataProblem)(p);

              }

            }}>
            {p.severity === 'error' ? <CircleX size={15} /> : <AlertTriangle size={15} />}
            <span className="msg">{p.entry && <strong className="entry">{p.entry}</strong>}{p.message}</span>
            <code className="path">{p.path || '/'}</code>
            {p.schemaPath && (
              <button className="rule" title={`Show the rule in the schema: ${p.schemaPath}`} onClick={(e) => {

                e.stopPropagation(); onShowRule(p);

              }}>
                <Crosshair size={13} /> rule
              </button>
            )}
            {p.keyword && getKeyword(p.keyword) && (
              <button className="rule" title={`What "${p.keyword}" means`} onClick={(e) => {

                e.stopPropagation(); onExplain(p.keyword!);

              }}>
                <BookOpen size={13} /> explain
              </button>
            )}
          </div>
        ))}
        {visible.length < list.length && <button className="small more" onClick={() => setShown(shown + PAGE)}>Show more ({list.length - visible.length})</button>}
        {tab === 'data' && visible.length === list.length && result.dataErrors > list.length && <div className="problems-sum">Showing the first {list.length} of {result.dataErrors} errors</div>}
      </div>}
    </div>
  );

}

const Count = ({ n, err }: { n: number; err: boolean }) => (n ? <span className={`count ${err ? 'err' : 'warn'}`}>{n}</span> : null);

function Empty({ tab, result, hasData }: { tab: string; result: ValidationResult; hasData: boolean }) {

  if (tab === 'schema') {

    return <div className="empty ok"><CircleCheck size={16} /> The schema is valid</div>;

  }

  if (!hasData) {

    return <div className="empty">Paste, open or drop a JSON document in the Data pane to validate it against the schema.</div>;

  }

  if (result.loadingRefs) {

    return <div className="empty">Loading referenced schemas…</div>;

  }

  if (!result.schemaUsable) {

    return <div className="empty">Fix the schema errors first, then the data will be validated.</div>;

  }

  return <div className="empty ok"><CircleCheck size={16} /> {result.entries ? `All ${result.entries.total} entries are valid against the schema` : 'The data is valid against the schema'}</div>;

}
