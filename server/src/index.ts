// ----------------------------------------------------------------------------------
//  Name:    index.ts
//  Author:  Mark Casey
//
//  Purpose: Starts the Schema Explorer server: opens the database and
//           listens on HOST:PORT. Routes live in app.ts.
//
//  Environment:
//   • PORT                   → port to listen on (default 3001)
//   • HOST                   → interface to bind (default 0.0.0.0, all interfaces)
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import { createApp, openDatabase } from './app.js';

// ── Configuration ──────────────────────────────────────────
const PORT     = Number(process.env.PORT ?? 3001);
const HOST     = process.env.HOST ?? '0.0.0.0';
const ROOT     = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');

fs.mkdirSync(DATA_DIR, { recursive: true });

// ── Start ──────────────────────────────────────────────────
const app = createApp({
  db:         openDatabase(path.join(DATA_DIR, 'schemas.db')),
  clientDist: path.resolve(ROOT, '../client/dist'),
});

app.listen(PORT, HOST, () => {

  console.log(`Schema Explorer API on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} (listening on ${HOST})`);

});
