// ----------------------------------------------------------------------------------
//  Name:    Status.tsx
//  Author:  Mark Casey
//
//  Purpose: Toolbar/pane badge showing valid, warning or error state.
//
//  Exported API:
//   • Status()                      → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { AlertTriangle, CircleCheck, CircleX } from 'lucide-react';
import { count } from '../lib/text';

export function Status({ ok, warn = 0, okText, badText, onClick }: { ok: boolean; warn?: number; okText: string; badText: string; onClick(): void }) {

  return (
    <button className={`status ${ok ? (warn ? 'warn' : 'ok') : 'bad'}`} onClick={onClick}>
      {ok ? (warn ? <AlertTriangle size={13} /> : <CircleCheck size={13} />) : <CircleX size={13} />}
      {ok ? (warn ? `${okText} · ${count(warn, 'warning')}` : okText) : badText}
    </button>
  );

}
