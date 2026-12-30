// ----------------------------------------------------------------------------------
//  Name:    splash.ts
//  Author:  Mark Casey
//
//  Purpose: Takes away the splash screen of index.html once the app is ready.
//
//  Exported API:
//   • endSplash()                  → void
// ----------------------------------------------------------------------------------

// ── Constants ──────────────────────────────────────────────
const MIN_MS = 2000;            // it is shown at least this long
const LEAVE_MS = 300;           // the fade, as in index.html

//
// Call when the app is on screen. Does nothing when the splash screen was not shown.
//
export function endSplash(): void {

  const splash = document.getElementById('splash');

  if (!splash || splash.classList.contains('ready')) {

    return;

  }

  const shown = performance.now() - Number(splash.dataset.start);
  splash.classList.remove('failed');
  splash.classList.add('ready');

  window.setTimeout(() => {

    splash.classList.add('leaving');
    window.setTimeout(() => splash.remove(), LEAVE_MS);

    try {

      sessionStorage.setItem('splash-seen', '1');

    } catch { /* storage is blocked: it shows again on the next load */ }

  }, Math.max(0, MIN_MS - shown));

}
