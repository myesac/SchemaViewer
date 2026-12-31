// ----------------------------------------------------------------------------------
//  Name:    Names.tsx
//  Author:  Mark Casey
//
//  Purpose: Some names, with the rest behind a button.
//
//  Exported API:
//   • Names()                      → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';

const MAX_NAMES = 12;

// ── Component ──────────────────────────────────────────────
//
// @param onPick - makes the names links; gets the place of the name in the list too
//
export function Names({ names, onPick }: { names: string[]; onPick?(name: string, i: number): void }) {

  const [all, setAll] = useState(false);
  const shown = all ? names : names.slice(0, MAX_NAMES);
  return (
    <span className="names">
      {shown.map((n, i) => <span key={i}>{onPick ? <button className="link" onClick={() => onPick(n, i)}>{n}</button> : n}{i < shown.length - 1 && ', '}</span>)}
      {shown.length < names.length && <> <button className="link" onClick={() => setAll(true)}>and {names.length - shown.length} more</button></>}
    </span>
  );

}
