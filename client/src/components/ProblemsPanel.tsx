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
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BookOpen, ChevronDown, ChevronRight, CircleCheck, CircleX, Crosshair } from 'lucide-react';
import { getKeyword } from '../lib/keywords';
import { groupProblems } from '../lib/problem-groups';
import type { Problem, ValidationResult } from '../lib/validator';
import { count } from '../lib/text';

interface Props {
  result: ValidationResult;
  tab: 'schema' | 'data';
  onTab(t: 'schema' | 'data'): void;
  onSchemaProblem(p: Problem): void;
  onDataProblem(p: Problem): void;
  onShowRule(p: Problem): void;
  onExplain(keyword: string): void;
  onForget(): void;                // no data problem is the current one any more
  hasData: boolean;
  noSchema: boolean;               // no schema has been chosen yet
  listName?: string;               // the list whose entries are checked
  compact?: boolean;               // nothing to list: show the result beside the tabs
  current?: string;                // id of the data problem last jumped to
}

// Rows shown at first; the rest are added on request, to keep a long list quick.
const PAGE = 200;

export function ProblemsPanel({ result, tab, onTab, onSchemaProblem, onDataProblem, onShowRule, onExplain, onForget, hasData, noSchema, listName, compact, current }: Props) {

  const [shown, setShown] = useState(PAGE);
  const box = useRef<HTMLDivElement>(null);

  const list = tab === 'schema' ? result.schemaProblems : result.dataProblems;
  const at = tab === 'data' ? list.findIndex((p) => p.id === current) : -1;
  const visible = list.slice(0, Math.max(shown, at + 1));
  const { entries } = result;
  const groups = useMemo(() => groupProblems(result.dataProblems), [result.dataProblems]);
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {

    setShown(PAGE);

  }, [result, tab]);
  useEffect(() => {

    box.current?.querySelector('.problem.current')?.scrollIntoView({ block: 'nearest' });

  }, [current]);

  const toggle = (key: string, isOpen: boolean) => {

    const next = new Set(open);
    isOpen ? next.delete(key) : next.add(key);
    setOpen(next);

    // The group of the current error is open because of it, so closing that lets go of the error.
    if (isOpen && groups.some((g) => g.key === key && g.problems.some((p) => p.id === current))) {

      onForget();

    }

  };

  const row = (p: Problem) => (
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
  );

  const errs = (l: Problem[]) => l.filter((p) => p.severity === 'error').length;
  return (
    <div className="problems">
      <div className="problems-tabs">
        <div className="problems-tablist" role="tablist" aria-label="Results">
          <button role="tab" aria-selected={tab === 'schema'} className={tab === 'schema' ? 'active' : ''} onClick={() => onTab('schema')}>
            Schema problems <Count n={result.schemaProblems.length} err={errs(result.schemaProblems) > 0} />
          </button>
          <button role="tab" aria-selected={tab === 'data'} className={tab === 'data' ? 'active' : ''} onClick={() => onTab('data')}>
            Data validation <Count n={result.dataErrors} err />
          </button>
        </div>
        {compact && list.length === 0 && <Empty tab={tab} result={result} hasData={hasData} noSchema={noSchema} />}
      </div>
      {!compact && <div className="problems-list" role="tabpanel" aria-label={tab === 'schema' ? 'Schema problems' : 'Data validation'} ref={box}>
        {tab === 'data' && entries && entries.invalid > 0 && (
          <div className="pass-bar">
            <div className="bar" aria-hidden="true"><i style={{ width: `${((entries.total - entries.invalid) / entries.total) * 100}%` }} /></div>
            <span><strong>{entries.invalid} of {entries.total}</strong> entries{listName ? ` in “${listName}”` : ''} do not match the schema{groups.length > 0 && result.dataErrors <= list.length ? ` · ${count(groups.length, 'cause')}` : ''}</span>
          </div>
        )}
        {list.length === 0 && <Empty tab={tab} result={result} hasData={hasData} noSchema={noSchema} />}
        {tab === 'schema' && visible.map(row)}
        {tab === 'data' && groups.slice(0, shown).map((g) => {

          if (g.problems.length === 1) {

            return row(g.problems[0]);

          }

          const isOpen = open.has(g.key) || g.problems.some((p) => p.id === current);
          return (
            <div key={g.key} className="problem-group">
              <button className="problem-cause" aria-expanded={isOpen} onClick={() => toggle(g.key, isOpen)}>
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <strong>{g.message}</strong>
                {g.where && <code>{g.where}</code>}
                <span className="who">{g.names.length > 1 ? `${g.names.length} entries: ${g.names.slice(0, 6).join(', ')}${g.names.length > 6 ? '…' : ''}` : `${g.problems.length} times${g.names[0] ? ` in ${g.names[0]}` : ''}`}</span>
              </button>
              {isOpen && g.problems.map(row)}
            </div>
          );

        })}
        {tab === 'schema' && visible.length < list.length && <button className="small more" onClick={() => setShown(shown + PAGE)}>Show more ({list.length - visible.length})</button>}
        {tab === 'data' && shown < groups.length && <button className="small more" onClick={() => setShown(shown + PAGE)}>Show more ({groups.length - shown})</button>}
        {tab === 'data' && result.dataErrors > list.length && <div className="problems-sum">Showing the first {list.length} of {result.dataErrors} errors</div>}
      </div>}
    </div>
  );

}

const Count = ({ n, err }: { n: number; err: boolean }) => (n ? <span className={`count ${err ? 'err' : 'warn'}`}>{n}</span> : null);

function Empty({ tab, result, hasData, noSchema }: { tab: string; result: ValidationResult; hasData: boolean; noSchema: boolean }) {

  if (noSchema && !result.dataProblems.length) {

    return <div className="empty">There is no schema yet. Choose or create one to check the data.</div>;

  }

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
