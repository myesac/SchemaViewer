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
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, BookOpen, ChevronDown, ChevronRight, CircleCheck, CircleX, Crosshair, Download, GitCompare, WandSparkles } from 'lucide-react';
import { canFixAll } from '../lib/fix-all';
import { getKeyword } from '../lib/keywords';
import type { ProblemGroup } from '../lib/problem-groups';
import type { Problem, ValidationResult } from '../lib/validator';

interface Props {
  result: ValidationResult;
  checking: boolean;               // the result is not for what is open now
  tab: 'schema' | 'data';
  onTab(t: 'schema' | 'data'): void;
  onSchemaProblem(p: Problem): void;
  onDataProblem(p: Problem): void;
  onShowRule(p: Problem): void;
  onExplain(keyword: string): void;
  onForget(): void;                // no data problem is the current one any more
  hasData: boolean;
  noSchema: boolean;               // no schema has been chosen yet
  groups: ProblemGroup[];          // the data problems by cause
  compact?: boolean;               // nothing to list: show the result beside the tabs
  onExport(): void;
  onCompare(): void;
  onFixAll(g: ProblemGroup): void;
  canExport: boolean;              // the data errors belong to the data as it is now
  current?: string;                // id of the data problem last jumped to
}

// Rows shown at first; the rest are added on request, to keep a long list quick.
const PAGE = 200;

export function ProblemsPanel({ result, checking, tab, onTab, onSchemaProblem, onDataProblem, onShowRule, onExplain, onForget, hasData, noSchema, groups, compact, onExport, onCompare, onFixAll, canExport, current }: Props) {

  const [shown, setShown] = useState(PAGE);
  const box = useRef<HTMLDivElement>(null);

  const list = tab === 'schema' ? result.schemaProblems : result.dataProblems;
  const at = tab === 'data' ? list.findIndex((p) => p.id === current) : -1;
  const visible = list.slice(0, Math.max(shown, at + 1));
  const { entries } = result;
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
    <li key={p.id} className={`problem ${p.severity} ${tab === 'data' && p.id === current ? 'current' : ''}`}>
      <button className="problem-go" aria-current={(tab === 'data' && p.id === current) || undefined} onClick={() => (tab === 'schema' ? onSchemaProblem(p) : onDataProblem(p))}>
        {p.severity === 'error' ? <CircleX size={15} aria-label="Error:" /> : <AlertTriangle size={15} aria-label="Warning:" />}
        <span className="msg">{p.entry && <strong className="entry">{p.entry}</strong>}{p.entry && ' '}{p.message}</span>
        <span className="sr-only"> at </span><code className="path">{p.path || '/'}</code>
      </button>
      {p.schemaPath && (
        <button className="rule" title={`Show the rule in the schema: ${p.schemaPath}`} onClick={() => onShowRule(p)}>
          <Crosshair size={13} /> rule
        </button>
      )}
      {p.keyword && getKeyword(p.keyword) && (
        <button className="rule" title={`What "${p.keyword}" means`} onClick={() => onExplain(p.keyword!)}>
          <BookOpen size={13} /> explain
        </button>
      )}
    </li>
  );

  // The arrow keys go from row to row, past the small buttons.
  const onKey = (e: KeyboardEvent<HTMLElement>) => {

    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('.problem-go, .problem-cause')];
    const i = rows.indexOf((e.target as HTMLElement).closest('li')?.querySelector<HTMLElement>('.problem-go, .problem-cause') ?? rows[0]);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[e.key];

    if (to !== undefined && rows[to]) {

      e.preventDefault(); rows[to].focus();

    }

  };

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
        {tab === 'data' && hasData && result.dataValid !== null && <button className="ghost small compare-btn" disabled={checking} title="See what is fixed, new or still there since an earlier version" onClick={onCompare}><GitCompare size={13} /> Compare…</button>}
        {tab === 'data' && result.dataProblems.length > 0 && <button className="ghost small export" disabled={!canExport} title="Save the errors as a JSON file, to share or to compare with later" onClick={onExport}><Download size={13} /> Export JSON</button>}
        {compact && list.length === 0 && <Empty checking={checking} tab={tab} result={result} hasData={hasData} noSchema={noSchema} />}
      </div>
      {!compact && <div className="problems-list" role="tabpanel" aria-label={tab === 'schema' ? 'Schema problems' : 'Data validation'} ref={box}>
        {list.length === 0 && <Empty checking={checking} tab={tab} result={result} hasData={hasData} noSchema={noSchema} />}
        {list.length > 0 && <ul onKeyDown={onKey}>
          {tab === 'schema' && visible.map(row)}
          {tab === 'data' && groups.slice(0, shown).map((g) => {

            if (g.problems.length === 1) {

              return row(g.problems[0]);

            }

            const isOpen = open.has(g.key) || g.problems.some((p) => p.id === current);
            return (
              <li key={g.key} className="problem-group">
                <div className="cause-row">
                  <button className="problem-cause" aria-expanded={isOpen} onClick={() => toggle(g.key, isOpen)}>
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <strong>{g.message}</strong>
                    {g.where && <code>{g.where}</code>}
                    {entries && g.names.length > 0 && <span className="share" aria-hidden="true"><i style={{ width: `${(g.names.length / entries.total) * 100}%` }} /></span>}
                    <span className="who">{g.names.length > 1 ? `${g.names.length} entries: ${g.names.slice(0, 6).join(', ')}${g.names.length > 6 ? '…' : ''}` : `${g.problems.length} times${g.names[0] ? ` in ${g.names[0]}` : ''}`}</span>
                  </button>
                  {canFixAll(g) && <button className="small fix" disabled={!canExport} aria-label={`Fix all: ${g.message}`} title="Correct this in every place at once" onClick={() => onFixAll(g)}><WandSparkles size={13} /> Fix all…</button>}
                </div>
                {isOpen && <ul>{g.problems.map(row)}</ul>}
              </li>
            );

          })}
        </ul>}
        {tab === 'schema' && visible.length < list.length && <button className="small more" onClick={() => setShown(shown + PAGE)}>Show more ({list.length - visible.length})</button>}
        {tab === 'data' && shown < groups.length && <button className="small more" onClick={() => setShown(shown + PAGE)}>Show more ({groups.length - shown})</button>}
        {tab === 'data' && result.dataErrors > list.length && <div className="problems-sum">Showing the first {list.length} of {result.dataErrors} errors</div>}
      </div>}
    </div>
  );

}

const Count = ({ n, err }: { n: number; err: boolean }) => (n ? <span className={`count ${err ? 'err' : 'warn'}`}>{n}</span> : null);

function Empty({ checking, tab, result, hasData, noSchema }: { checking: boolean; tab: string; result: ValidationResult; hasData: boolean; noSchema: boolean }) {

  if (noSchema && !result.dataProblems.length) {

    return <div className="empty">There is no schema yet. Choose or create one to check the data.</div>;

  }

  if (checking) {

    return <div className="empty">Checking…</div>;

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
