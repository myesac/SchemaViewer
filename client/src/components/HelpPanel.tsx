// ----------------------------------------------------------------------------------
//  Name:    HelpPanel.tsx
//  Author:  Mark Casey
//
//  Purpose: Searchable keyword reference for the selected draft.
//
//  Exported API:
//   • HelpPanel()                  → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Search, X } from 'lucide-react';
import { CATEGORIES, KEYWORDS, exampleFor, type Keyword } from '../lib/keywords';
import { DRAFTS, draftLabel, type Draft } from '../lib/drafts';

interface Props { draft: Draft; focus?: string; onClose(): void }

export function HelpPanel({ draft, focus, onClose }: Props) {

  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<string | undefined>(focus);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {

    if (focus) {

      setOpen(focus);

    }

  }, [focus]);
  useEffect(() => {

    if (open) {

      listRef.current?.querySelector(`[data-kw="${CSS.escape(open)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

    }

  }, [open]);

  const filtered = useMemo(() => {

    const needle = q.trim().toLowerCase();
    return KEYWORDS.filter((k) => (showAll || k.drafts.includes(draft) || k.name === open) &&
      (!needle || k.name.toLowerCase().includes(needle) || k.summary.toLowerCase().includes(needle)));

  }, [q, showAll, draft, open]);

  return (
    <aside className="help">
      <header>
        <div>
          <h2>Keyword reference</h2>
          <p>{draftLabel(draft)} · {KEYWORDS.filter((k) => k.drafts.includes(draft)).length} keywords</p>
        </div>
        <button className="icon" onClick={onClose} title="Close help (F1)"><X size={16} /></button>
      </header>
      <div className="help-search">
        <Search size={14} />
        <input placeholder="Search keywords…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <label className="help-toggle">
        <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Include keywords from other drafts
      </label>
      <div className="help-hint">Tip: put the cursor on a keyword in the schema to look it up here.</div>
      <div className="help-list" ref={listRef}>
        {CATEGORIES.map((cat) => {

          const items = filtered.filter((k) => k.category === cat);

          if (!items.length) {

            return null;

          }

          return (
            <section key={cat}>
              <h3>{cat}</h3>
              {items.map((k) => <KeywordCard key={k.name} k={k} draft={draft} open={open === k.name} onToggle={() => setOpen(open === k.name ? undefined : k.name)} />)}
            </section>
          );

        })}
        {!filtered.length && <div className="empty">No keywords match “{q}”.</div>}
      </div>
    </aside>
  );

}

function KeywordCard({ k, draft, open, onToggle }: { k: Keyword; draft: Draft; open: boolean; onToggle(): void }) {

  const available = k.drafts.includes(draft);
  const [copied, setCopied] = useState(false);
  const ex = exampleFor(k, draft);
  return (
    <div className={`kw ${open ? 'open' : ''} ${available ? '' : 'unavailable'}`} data-kw={k.name}>
      <button className="kw-head" onClick={onToggle}>
        <code>{k.name}</code>
        <span className="kw-summary">{k.summary}</span>
      </button>
      {open && (
        <div className="kw-body">
          <p>{k.summary}</p>
          {!available && <p className="warn-note">Not available in {draftLabel(draft)}.{k.replacedBy && <> Use <code>{k.replacedBy}</code> instead.</>}</p>}
          {k.notes?.[draft] && <p className="note"><strong>{draftLabel(draft)}:</strong> {k.notes[draft]}</p>}
          <div className="example">
            <pre>{ex}</pre>
            <button className="icon" title="Copy example" onClick={() => {

              navigator.clipboard.writeText(ex); setCopied(true); setTimeout(() => setCopied(false), 1200);

            }}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
          <div className="drafts">
            {DRAFTS.map((d) => <span key={d.id} className={`badge ${k.drafts.includes(d.id) ? 'yes' : 'no'}`}>{d.label}</span>)}
          </div>
        </div>
      )}
    </div>
  );

}
