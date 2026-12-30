// ----------------------------------------------------------------------------------
//  Name:    main.tsx
//  Author:  Mark Casey
//
//  Purpose: Client entry point: mounts the React application and ends the splash screen.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { endSplash } from './lib/splash';
import './styles.css';

// Last in the page, so its effect runs when everything before it is on screen, also if that
// is the error page.
function Ready() {

  useEffect(endSplash, []);
  return null;

}

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary><Ready /></StrictMode>);
