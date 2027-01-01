// ----------------------------------------------------------------------------------
//  Name:    PeopleTable.tsx
//  Author:  Mark Casey
//
//  Purpose: The subscribers of all schemas in one table: a row for each person, and a tick for each
//           schema they follow.
//
//  Exported API:
//   • PeopleTable()                → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { follow, peopleOf, type Person } from '../lib/people-table';
import { isEmail, type Catalog } from '../lib/registry';
import { count } from '../lib/text';

// ── Component ──────────────────────────────────────────────
export function PeopleTable({ catalog, onChange, onSelect }: { catalog: Catalog; onChange(c: Catalog): void; onSelect(schema: number): void }) {

  // Those without a tick stay on screen, so that a tick taken away by mistake can be put back.
  const [shown, setShown] = useState<Person[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [filter, setFilter] = useState('');
  const there = peopleOf(catalog), have = new Set(there.map((p) => p.key)), q = filter.trim().toLowerCase();
  const all = [...there, ...shown.filter((p) => !have.has(p.key)).map((p) => ({ ...p, follows: new Set<number>() }))].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  const rows = all.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(q)), none = all.filter((p) => !p.follows.size).length;
  const key = email.trim().toLowerCase(), known = all.some((p) => p.key === key);

  const keep = (p: Person) => setShown((list) => [...list.filter((x) => x.key !== p.key), p]);

  const tick = (p: Person, at: number, on: boolean) => {

    keep(p); onChange(follow(catalog, p, at, on));

  };

  return (
    <div className="reg-body people-page">
      <h1>Subscribers</h1>
      <p className="hint">Tick the schemas each person wants to hear about. They get an email only when you send one, with “Notify subscribers”.</p>
      <form className="people-add" onSubmit={(e) => {

        e.preventDefault(); keep({ key, name: name.trim(), email: email.trim(), follows: new Set() }); setName(''); setEmail(''); setFilter('');

      }}>
        <label>Name<input value={name} placeholder="e.g. Ada Byron" onChange={(e) => setName(e.target.value)} /></label>
        <label>Email<input type="email" value={email} placeholder="ada@example.com" onChange={(e) => setEmail(e.target.value)} /></label>
        <button disabled={!isEmail(email.trim()) || known}><Plus size={14} /> Add person</button>
        {known && <span className="hint" role="status">This person is in the table already.</span>}
      </form>
      {all.length > 8 && <label className="files-filter"><Search size={13} /><input placeholder="Filter by name or email" aria-label="Filter the subscribers" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>}
      {!all.length && <p>Nobody follows a schema yet. Add the first person above.</p>}
      {all.length > 0 && !rows.length && <p className="hint">Nobody matches the filter.</p>}
      {rows.length > 0 && (
        <div className="people-wrap">
          <table className="reg-table people-table">
            <thead><tr><th>Person</th>{catalog.schemas.map((s, i) => <th key={i}><button className="link" title="Open the list of this schema" onClick={() => onSelect(i)}>{s.title || s.id || 'New schema'}</button><span>{count(s.subscribers.length, 'subscriber')}</span></th>)}</tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.key}>
                  <th scope="row"><strong>{p.name || p.email}</strong>{p.name && <span>{p.email}</span>}</th>
                  {catalog.schemas.map((s, i) => <td key={i}><label><input type="checkbox" aria-label={`${p.name || p.email} follows ${s.title || s.id}`} checked={p.follows.has(i)} onChange={(e) => tick(p, i, e.target.checked)} /></label></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {none > 0 && <p className="hint" role="status">{none === 1 ? '1 person has' : `${none} people have`} no tick, so they are not saved.</p>}
    </div>
  );

}
