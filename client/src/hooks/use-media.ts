// ----------------------------------------------------------------------------------
//  Name:    use-media.ts
//  Author:  Mark Casey
//
//  Purpose: Follows a CSS media query, for layouts that CSS alone cannot make.
//
//  Exported API:
//   • useMedia()                   → boolean
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useState } from 'react';

// ── Hook ───────────────────────────────────────────────────
export function useMedia(query: string): boolean {

  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {

    const m = window.matchMedia(query);
    const update = () => setMatches(m.matches);
    update();
    m.addEventListener('change', update);

    return () => m.removeEventListener('change', update);

  }, [query]);

  return matches;

}
