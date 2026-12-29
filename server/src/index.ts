// ----------------------------------------------------------------------------------
//  Name:    index.ts
//  Author:  Mark Casey
//
//  Purpose: Express API for Schema Explorer: stores schemas and their version history in
//           SQLite and resolves external $ref targets. Serves the built client in production.
//
//  Exported API (HTTP):
//   • GET    /api/schemas               → schema summaries
//   • GET    /api/schemas/:id           → schema record
//   • POST   /api/schemas               → create schema
//   • PUT    /api/schemas/:id           → update schema (keeps previous version)
//   • DELETE /api/schemas/:id           → delete schema and history
//   • GET    /api/schemas/:id/versions  → version summaries
//   • GET    /api/versions/:id          → version record
//   • GET    /api/resolve?uri=          → external $ref document
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import express, { type Request, type Response } from 'express';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT ?? 3001);
const root = path.resolve(import.meta.dirname, '..');
const dataDir = path.join(root, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, 'schemas.db'));
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS schemas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    draft TEXT NOT NULL,
    content TEXT NOT NULL,
    sample TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    schema_id INTEGER NOT NULL REFERENCES schemas(id) ON DELETE CASCADE,
    draft TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const DRAFTS = new Set(['draft-07', '2019-09', '2020-12']);

interface SchemaBody { name?: unknown; draft?: unknown; content?: unknown; sample?: unknown }

function readBody(body: SchemaBody, partial = false) {

  const out: { name?: string; draft?: string; content?: string; sample?: string } = {};

  if (body.name !== undefined || !partial) {

    if (typeof body.name !== 'string' || !body.name.trim()) {

      throw new Error('name is required');

    }

    out.name = body.name.trim().slice(0, 200);

  }

  if (body.draft !== undefined || !partial) {

    if (typeof body.draft !== 'string' || !DRAFTS.has(body.draft)) {

      throw new Error('draft must be draft-07, 2019-09 or 2020-12');

    }

    out.draft = body.draft;

  }

  if (body.content !== undefined || !partial) {

    if (typeof body.content !== 'string') {

      throw new Error('content must be a string');

    }

    out.content = body.content;

  }

  if (body.sample !== undefined) {

    if (typeof body.sample !== 'string') {

      throw new Error('sample must be a string');

    }

    out.sample = body.sample;

  }

  return out;

}

const app = express();
app.use(express.json({ limit: '20mb' }));

const fail = (res: Response, status: number, message: string) => res.status(status).json({ error: message });

app.get('/api/schemas', (_req, res) => {

  res.json(db.prepare(
    `SELECT s.id, s.name, s.draft, s.updated_at, length(s.content) AS size,
            (SELECT count(*) FROM versions v WHERE v.schema_id = s.id) AS versions
     FROM schemas s ORDER BY s.updated_at DESC`).all());

});

app.get('/api/schemas/:id', (req, res) => {

  const row = db.prepare('SELECT * FROM schemas WHERE id = ?').get(Number(req.params.id));

  if (!row) {

    return fail(res, 404, 'Schema not found');

  }

  res.json(row);

});

app.post('/api/schemas', (req: Request, res) => {

  try {

    const b = readBody(req.body ?? {});
    const r = db.prepare('INSERT INTO schemas (name, draft, content, sample) VALUES (?, ?, ?, ?)')
      .run(b.name!, b.draft!, b.content!, b.sample ?? '');
    res.status(201).json(db.prepare('SELECT * FROM schemas WHERE id = ?').get(Number(r.lastInsertRowid)));

  } catch (e) {

    fail(res, 400, (e as Error).message);

  }

});

app.put('/api/schemas/:id', (req: Request, res) => {

  const id = Number(req.params.id);
  const current = db.prepare('SELECT * FROM schemas WHERE id = ?').get(id) as
    { content: string; draft: string; name: string; sample: string } | undefined;

  if (!current) {

    return fail(res, 404, 'Schema not found');

  }

  try {

    const b = readBody(req.body ?? {}, true);
    const next = { ...current, ...b };

    if (b.content !== undefined && b.content !== current.content) {

      db.prepare('INSERT INTO versions (schema_id, draft, content) VALUES (?, ?, ?)').run(id, current.draft, current.content);

    }

    db.prepare('UPDATE schemas SET name = ?, draft = ?, content = ?, sample = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(next.name, next.draft, next.content, next.sample, id);
    res.json(db.prepare('SELECT * FROM schemas WHERE id = ?').get(id));

  } catch (e) {

    fail(res, 400, (e as Error).message);

  }

});

app.delete('/api/schemas/:id', (req, res) => {

  const r = db.prepare('DELETE FROM schemas WHERE id = ?').run(Number(req.params.id));

  if (!r.changes) {

    return fail(res, 404, 'Schema not found');

  }

  res.status(204).end();

});

app.get('/api/schemas/:id/versions', (req, res) => {

  res.json(db.prepare(
    'SELECT id, draft, created_at, length(content) AS size FROM versions WHERE schema_id = ? ORDER BY id DESC')
    .all(Number(req.params.id)));

});

app.get('/api/versions/:id', (req, res) => {

  const row = db.prepare('SELECT * FROM versions WHERE id = ?').get(Number(req.params.id));

  if (!row) {

    return fail(res, 404, 'Version not found');

  }

  res.json(row);

});

// Resolve an external $ref target: first a library schema whose $id matches, then a remote http(s) fetch.
const norm = (u: string) => u.replace(/#$/, '');
const remoteCache = new Map<string, { at: number; content: string }>();
app.get('/api/resolve', async (req, res) => {

  const uri = typeof req.query.uri === 'string' ? norm(req.query.uri) : '';

  if (!uri) {

    return fail(res, 400, 'uri is required');

  }

  const rows = db.prepare('SELECT id, name, content FROM schemas ORDER BY updated_at DESC').all() as { id: number; name: string; content: string }[];

  for (const r of rows) {

    try {

      const v = JSON.parse(r.content);

      if (v && typeof v.$id === 'string' && norm(v.$id) === uri) {

        return res.json({ source: 'library', id: r.id, name: r.name, content: r.content });

      }

    } catch { /* skip unparsable */ }

  }

  let url: URL;

  try {

    url = new URL(uri);

  } catch {

    return fail(res, 404, `No library schema has $id ${uri}`);

  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {

    return fail(res, 404, `No library schema has $id ${uri}`);

  }

  const cached = remoteCache.get(uri);

  if (cached && Date.now() - cached.at < 10 * 60_000) {

    return res.json({ source: 'remote', content: cached.content });

  }

  try {

    const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/schema+json, application/json' } });

    if (!r.ok) {

      return fail(res, 502, `Fetching ${uri} failed (${r.status})`);

    }

    const content = await r.text();

    if (content.length > 5_000_000) {

      return fail(res, 502, 'Remote schema is too large');

    }

    JSON.parse(content);
    remoteCache.set(uri, { at: Date.now(), content });
    res.json({ source: 'remote', content });

  } catch (e) {

    fail(res, 502, `Could not load ${uri}: ${(e as Error).message}`);

  }

});

// Serve the built client in production.
const dist = path.resolve(root, '../client/dist');

if (fs.existsSync(dist)) {

  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

}

app.listen(PORT, () => console.log(`Schema Explorer API on http://localhost:${PORT}`));
