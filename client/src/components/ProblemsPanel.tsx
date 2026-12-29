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
}

export function ProblemsPanel({ result, tab, onTab, onSchemaProblem, onDataProblem, onShowRule, onExplain, hasData }: Props) {

  const list = tab === 'schema' ? result.schemaProblems : result.dataProblems;
  const errs = (l: Problem[]) => l.filter((p) => p.severity === 'error').length;
  return (
    <div className="problems">
      <div className="problems-tabs">
        <button className={tab === 'schema' ? 'active' : ''} onClick={() => onTab('schema')}>
          Schema problems <Count n={result.schemaProblems.length} err={errs(result.schemaProblems) > 0} />
        </button>
        <button className={tab === 'data' ? 'active' : ''} onClick={() => onTab('data')}>
          Data validation <Count n={result.dataProblems.length} err />
        </button>
      </div>
      <div className="problems-list">
        {list.length === 0 && <Empty tab={tab} result={result} hasData={hasData} />}
        {list.map((p) => (
          <div key={p.id} className={`problem ${p.severity}`} role="button" tabIndex={0} aria-label={`${p.severity}: ${p.message} at ${p.path || '/'}`}
            onClick={() => (tab === 'schema' ? onSchemaProblem(p) : onDataProblem(p))}
            onKeyDown={(e) => {

              if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {

                e.preventDefault(); (tab === 'schema' ? onSchemaProblem : onDataProblem)(p);

              }

            }}>
            {p.severity === 'error' ? <CircleX size={15} /> : <AlertTriangle size={15} />}
            <span className="msg">{p.message}</span>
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
      </div>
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

  return <div className="empty ok"><CircleCheck size={16} /> The data is valid against the schema</div>;

}
