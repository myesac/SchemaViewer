// ----------------------------------------------------------------------------------
//  Name:    CommandPalette.tsx
//  Author:  Mark Casey
//
//  Purpose: Ctrl+K command palette with fuzzy search over actions, nodes and keywords.
//
//  Exported API:
//   • Command                      → interface
//   • CommandPalette()             → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CornerDownLeft, Search } from 'lucide-react';
import { useFocusTrap } from '../lib/focus';

export interface Command {
  id: string;
  label: string;
  group: string;
  detail?: string;
  keys?: string;
  disabled?: boolean;
  icon?: ReactNode;
  //
  // Only shown once the user types something (e.g. node and keyword lookups).
  //
  searchOnly?: boolean;
  run(): void;
}

//
// Fuzzy subsequence score: higher is better, -1 means no match.
//
function score(q: string, text: string): number {

  if (!q) {

    return 0;

  }

  const t = text.toLowerCase();
  const idx = t.indexOf(q);

  if (idx >= 0) {

    return 1000 - idx * 2 - t.length * 0.1 + (idx === 0 || /\W/.test(t[idx - 1]) ? 200 : 0);

  }

  let ti = 0, s = 0, run = 0;

  for (const ch of q) {

    const f = t.indexOf(ch, ti);

    if (f < 0) {

      return -1;

    }

    run = f === ti ? run + 1 : 0;
    s += 10 + run * 5 - (f - ti);
    ti = f + 1;

  }

  return s;

}

export function CommandPalette({ commands, onClose }: { commands: Command[]; onClose(): void }) {

  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {

    const needle = q.trim().toLowerCase();
    const scored = commands
      .filter((c) => needle || !c.searchOnly)
      .map((c) => ({ c, s: Math.max(score(needle, c.label), score(needle, `${c.group} ${c.label}`) - 50, c.detail ? score(needle, c.detail) - 100 : -1) }))
      .filter((x) => x.s >= 0);

    if (needle) {

      scored.sort((a, b) => b.s - a.s || Number(!!a.c.searchOnly) - Number(!!b.c.searchOnly));

    }

    return scored.slice(0, 80).map((x) => x.c);

  }, [q, commands]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {

    list.current?.querySelector('.pal-item.active')?.scrollIntoView({ block: 'nearest' });

  }, [active]);

  const run = (c?: Command) => {

    if (!c || c.disabled) {

      return;

    }

    onClose(); setTimeout(c.run, 0);

  };

  const onKey = (e: React.KeyboardEvent) => {

    if (e.key === 'ArrowDown') {

      e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1));

    } else if (e.key === 'ArrowUp') {

      e.preventDefault(); setActive((a) => Math.max(0, a - 1));

    } else if (e.key === 'Enter') {

      e.preventDefault(); run(results[active]);

    } else if (e.key === 'Escape') {

      e.preventDefault(); onClose();

    }

  };

  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);

  // Group headings only when browsing; a ranked flat list when searching.
  let lastGroup = '';
  return (
    <div className="backdrop palette-backdrop" onMouseDown={onClose}>
      <div ref={box} className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="pal-input">
          <Search size={16} />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            placeholder="Type a command, a property name or a keyword…" spellCheck={false} aria-label="Search commands" />
          <kbd>Esc</kbd>
        </div>
        <div className="pal-list" ref={list}>
          {results.map((c, i) => {

            const head = !q.trim() && c.group !== lastGroup ? (lastGroup = c.group) : null;
            return (
              <div key={c.id}>
                {head && <div className="pal-group">{head}</div>}
                <button className={`pal-item ${i === active ? 'active' : ''}`} aria-disabled={c.disabled} onMouseMove={() => setActive(i)} onClick={() => run(c)}>
                  <span className="pal-icon">{c.icon}</span>
                  <span className="pal-label">{c.label}</span>
                  {c.detail && <span className="pal-detail">{c.detail}</span>}
                  {q.trim() && <span className="pal-tag">{c.group}</span>}
                  {c.keys && <kbd>{c.keys}</kbd>}
                  {i === active && <CornerDownLeft size={13} className="pal-enter" />}
                </button>
              </div>
            );

          })}
          {!results.length && <div className="empty">No matches for “{q}”.</div>}
        </div>
      </div>
    </div>
  );

}
