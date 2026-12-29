// ----------------------------------------------------------------------------------
//  Name:    main.tsx
//  Author:  Mark Casey
//
//  Purpose: Client entry point: mounts the React application.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
