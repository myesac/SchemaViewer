// ----------------------------------------------------------------------------------
//  Name:    app.ts
//  Author:  Mark Casey
//
//  Purpose: Builds the ADF Schema Manager Express app. Schemas and data live in the user's
//           own folder (opened in the browser), so the server only serves the built
//           client and relays git requests to GitHub. Kept free of process start-up so it can be tested.
//
//  Exported API:
//   • AppOptions                   → interface
//   • createApp()                  → express.Express
//
//  HTTP routes:
//   • GET    /api/health            → { ok: true }
//   • *      /git-proxy/github.com/… → relays git requests to GitHub (see git-proxy.ts)
//   • GET    /*                     → the built client (when clientDist exists), gzipped
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import express from 'express';
import compression from 'compression';
import { gitProxy } from './git-proxy.js';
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
  // Git traffic is already compressed and must stream untouched.
  app.use('/git-proxy', gitProxy());
  app.use(compression());

  app.get('/api/health', (_req, res) => {

    res.json({ ok: true });

  });

  // Serve the built client in production.
  if (options.clientDist && fs.existsSync(options.clientDist)) {

    const dist = options.clientDist;
    // Hashed build files never change, so browsers may keep them for a year; index.html is always revalidated.
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(dist, { maxAge: 0 }));
    app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

  }

  return app;

}
