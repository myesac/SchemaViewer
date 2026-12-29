// ----------------------------------------------------------------------------------
//  Name:    app.ts
//  Author:  Mark Casey
//
//  Purpose: Builds the Schema Explorer Express app. Schemas and data live in the user's
//           own folder (opened in the browser), so the server only serves the built
//           client. Kept free of process start-up so it can be tested.
//
//  Exported API:
//   • AppOptions                   → interface
//   • createApp()                  → express.Express
//
//  HTTP routes:
//   • GET    /api/health            → { ok: true }
//   • GET    /*                     → the built client (when clientDist exists)
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

// ── Types ──────────────────────────────────────────────────
export interface AppOptions {
  clientDist?: string;
}

// ── App ────────────────────────────────────────────────────
//
// Creates the Express app.
// @param options - optional built client folder to serve
// @returns {express.Express}
//
export function createApp(options: AppOptions = {}): express.Express {

  const app = express();

  app.get('/api/health', (_req, res) => {

    res.json({ ok: true });

  });

  // Serve the built client in production.
  if (options.clientDist && fs.existsSync(options.clientDist)) {

    const dist = options.clientDist;
    app.use(express.static(dist));
    app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

  }

  return app;

}
