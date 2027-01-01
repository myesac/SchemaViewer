// ----------------------------------------------------------------------------------
//  Name:    use-new-version.ts
//  Author:  Mark Casey
//
//  Purpose: Notices that the server has another version of the app than this tab, as people keep it open
//           for days. It only says so: the app never reloads by itself.
//
//  Exported API:
//   • useNewVersion()              → { ready, later }
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { BUILD, isOther, latestBuild, type BuildInfo } from '../lib/app-version';

// ── Constants ──────────────────────────────────────────────
const EVERY_MS = 30 * 60_000;
// Coming back to the tab asks again, but not more often than this.
const PAUSE_MS = 5 * 60_000;

// ── Hook ───────────────────────────────────────────────────
export function useNewVersion() {

  const [found, setFound] = useState<BuildInfo | null>(null);
  const [later, setLater] = useState('');                  // the one the user does not want yet, by its time

  useEffect(() => {

    // While developing, changes show by themselves.
    if (import.meta.env.DEV) {

      return;

    }

    let live = true, last = 0;

    const look = async () => {

      if (document.visibilityState !== 'visible' || Date.now() - last < PAUSE_MS) {

        return;

      }

      last = Date.now();
      const now = await latestBuild();

      // When the server cannot be reached, what was found before still holds.
      if (live && now) {

        setFound(isOther(BUILD, now) ? now : null);

      }

    };

    void look();
    const timer = window.setInterval(look, EVERY_MS);
    document.addEventListener('visibilitychange', look);

    return () => {

      live = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);

    };

  }, []);

  return { ready: found && found.built !== later ? found : null, later: () => setLater(found?.built ?? '') };

}
