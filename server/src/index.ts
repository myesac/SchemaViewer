// ----------------------------------------------------------------------------------
//  Name:    index.ts
//  Author:  Mark Casey
//
//  Purpose: Starts the ADF Schema Manager server on HOST:PORT. Routes live in app.ts.
//
//  Environment:
//   • PORT                   → port to listen on (default 3001)
//   • HOST                   → interface to bind (default 0.0.0.0, all interfaces)
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import path from 'node:path';
import { createApp } from './app.js';

// ── Configuration ──────────────────────────────────────────
const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const ROOT = path.resolve(import.meta.dirname, '..');

// ── Start ──────────────────────────────────────────────────
const app = createApp({ clientDist: path.resolve(ROOT, '../client/dist') });

app.listen(PORT, HOST, () => {

  console.log(`ADF Schema Manager on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} (listening on ${HOST})`);

});
