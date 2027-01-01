// ----------------------------------------------------------------------------------
//  Name:    LostSubscribers.tsx
//  Author:  Mark Casey
//
//  Purpose: Asks before many subscribers of a schema are removed: who they are, a box to tick, and a
//           button to keep them. The registry page and the Promote window show it.
//
//  Exported API:
//   • LostSubscribers()            → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { AlertTriangle, Undo2 } from 'lucide-react';
import type { Lost } from '../lib/lost-subscribers';
import { count } from '../lib/text';
import { Names } from './Names';

interface Props {
  lost:  Lost[];
  sure:  boolean;                      // the box is ticked
  onSure(sure: boolean): void;
  onKeep(lost: Lost): void;            // puts them back in the list
}

// ── Component ──────────────────────────────────────────────
export function LostSubscribers({ lost, sure, onSure, onKeep }: Props) {

  const total = lost.reduce((n, l) => n + l.people.length, 0);

  return !lost.length ? null : (
    <div className="lost-people" role="group" aria-label="Subscribers who are removed">
      {lost.map((l) => (
        <div key={l.schema} className="lost-from">
          <AlertTriangle size={14} />
          <p><strong>This removes {l.people.length === l.all.length ? `all ${l.all.length} subscribers` : `${l.people.length} of the ${l.all.length} subscribers`} of {l.title}:</strong> <Names names={l.people.map((p) => p.name || p.email)} /></p>
          <button type="button" className="small" onClick={() => onKeep(l)}><Undo2 size={13} /> Keep them</button>
        </div>
      ))}
      <label className="check"><input type="checkbox" checked={sure} onChange={(e) => onSure(e.target.checked)} />Remove {count(total, 'subscriber')}. They will not be told about new versions</label>
    </div>
  );

}
