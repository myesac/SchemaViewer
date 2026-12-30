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
// @param session - everything to restore on reload; objects in it must be the same ones while they are unchanged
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

    // The session is made anew on every render; its values say whether anything changed.

  }, Object.values(session));      // eslint-disable-line react-hooks/exhaustive-deps

}
