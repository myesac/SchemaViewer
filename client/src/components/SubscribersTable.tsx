// ----------------------------------------------------------------------------------
//  Name:    SubscribersTable.tsx
//  Author:  Mark Casey
//
//  Purpose: Editable table of the people who follow a schema: add, change and remove
//           them, or copy them from another schema.
//
//  Exported API:
//   • SubscribersTable()           → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { isEmail, type CatalogSchema, type Subscriber } from '../lib/registry';

// ── Component ──────────────────────────────────────────────
//
// @param others - schemas whose subscribers can be copied
//
export function SubscribersTable({ value, onChange, others }: { value: Subscriber[]; onChange(v: Subscriber[]): void; others: CatalogSchema[] }) {

  const box = useRef<HTMLDivElement>(null);
  const adding = useRef(false);
  const set = (i: number, patch: Partial<Subscriber>) => onChange(value.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  const from = others.filter((s) => s.subscribers.length);

  // A new row is ready to type in.
  useEffect(() => {

    if (adding.current) {

      adding.current = false;
      const names = box.current?.querySelectorAll<HTMLInputElement>('.sub-name');
      names?.[names.length - 1]?.focus();

    }

  }, [value.length]);

  const add = () => {

    adding.current = true;
    onChange([...value, { name: '', email: '' }]);

  };

  const copyFrom = (id: string) => {

    const have = new Set(value.map((s) => s.email.toLowerCase()));
    const more = from.find((s) => s.id === id)?.subscribers.filter((s) => !have.has(s.email.toLowerCase())) ?? [];
    onChange([...value, ...more.map((s) => ({ ...s }))]);

  };

  return (
    <div className="subscribers" ref={box}>
      {value.length > 0 && (
        <table>
          <thead><tr><th>Name</th><th>Email</th><th aria-label="Remove" /></tr></thead>
          <tbody>
            {value.map((s, i) => (
              <tr key={i}>
                <td><input className="sub-name" aria-label={`Name of subscriber ${i + 1}`} value={s.name} onChange={(e) => set(i, { name: e.target.value })} /></td>
                <td>
                  <input type="email" aria-label={`Email of subscriber ${i + 1}`} aria-invalid={!isEmail(s.email)} value={s.email} onChange={(e) => set(i, { email: e.target.value.trim() })}
                    onKeyDown={(e) => {

                      if (e.key === 'Enter') {

                        e.preventDefault(); add();

                      }

                    }} />
                </td>
                <td><button type="button" className="icon" title="Remove" aria-label={`Remove ${s.name || `subscriber ${i + 1}`}`} onClick={() => onChange(value.filter((_, n) => n !== i))}><Trash2 size={14} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {value.length === 0 && <p className="hint">No subscribers yet.</p>}
      <div className="btn-row">
        <button type="button" onClick={add}><Plus size={14} /> Add subscriber</button>
        {from.length > 0 && (
          <select aria-label="Copy subscribers from another schema" value="" onChange={(e) => copyFrom(e.target.value)}>
            <option value="">Copy from another schema…</option>
            {from.map((s) => <option key={s.id} value={s.id}>{s.title} ({s.subscribers.length})</option>)}
          </select>
        )}
      </div>
    </div>
  );

}
