// ----------------------------------------------------------------------------------
//  Name:    use-autosave.ts
//  Author:  Mark Casey
//
//  Purpose: Saves the session to localStorage shortly after it changes.
//
//  Exported API:
//   • useAutosave()                 → hook
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef } from 'react';
import { saveSession, type Session } from '../lib/session';

//
// @param session - everything to restore on reload
// @param onFull  - called once if storage is full and only the schema could be kept
//
export function useAutosave(session: Session, onFull: () => void): void {

  const warned = useRef(false);
  const latest = useRef(onFull);
  latest.current = onFull;

  useEffect(() => {

    const t = setTimeout(() => {

      if (saveSession(session) !== 'ok' && !warned.current) {

        warned.current = true;
        latest.current();

      }

    }, 400);

    return () => clearTimeout(t);

  }, Object.values(session));

}
