// ----------------------------------------------------------------------------------
//  Name:    index.ts
//  Author:  Mark Casey
//
//  Purpose: Express API for Schema Explorer: stores schemas and their version history in
//           SQLite and resolves external $ref targets against the library. Serves the built client in production.
//
//  All /api routes require "Authorization: Bearer <token>" (see Access token).
//
//  Exported API (HTTP):
//   • GET    /api/schemas               → schema summaries
//   • GET    /api/schemas/:id           → schema record
//   • POST   /api/schemas               → create schema
//   • PUT    /api/schemas/:id           → update schema (keeps previous version)
//   • DELETE /api/schemas/:id           → delete schema and history
//   • GET    /api/schemas/:id/versions  → version summaries
//   • GET    /api/versions/:id          → version record
//   • GET    /api/resolve?uri=          → library schema with a matching $id
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import express, { type Request, type Response } from 'express';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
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

// ── Access token ───────────────────────────────────────────
// Every /api request must carry this token. It comes from SCHEMA_EXPLORER_TOKEN,
// or is generated once and kept in data/access-token.txt.
const TOKEN_FILE = path.join(dataDir, 'access-token.txt');

function loadAccessToken(): string {

  const fromEnv = process.env.SCHEMA_EXPLORER_TOKEN?.trim();

  if (fromEnv) {

    return fromEnv;

  }

  if (fs.existsSync(TOKEN_FILE)) {

    const saved = fs.readFileSync(TOKEN_FILE, 'utf8').trim();

    if (saved) {

      return saved;

    }

  }

  const generated = crypto.randomBytes(24).toString('base64url');
  fs.writeFileSync(TOKEN_FILE, generated + '\n', { mode: 0o600 });
  return generated;

}

const ACCESS_TOKEN = loadAccessToken();

function isTokenValid(candidate: string): boolean {

  const a = Buffer.from(candidate);
  const b = Buffer.from(ACCESS_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);

}

const app = express();

const fail = (res: Response, status: number, message: string) => res.status(status).json({ error: message });

app.use('/api', (req, res, next) => {

  const header = req.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!isTokenValid(token)) {

    return fail(res, 401, 'Access token required');

  }

  next();

});

app.use(express.json({ limit: '20mb' }));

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

// Resolve an external $ref target to a library schema whose $id matches.
// Remote URLs are deliberately not fetched: the server is shared on a network,
// and fetching arbitrary URLs would let any client probe internal hosts.
const norm = (u: string) => u.replace(/#$/, '');
app.get('/api/resolve', (req, res) => {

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

  fail(res, 404, `No library schema has $id ${uri}. Save the referenced schema to the library to resolve it.`);

});

// Serve the built client in production.
const dist = path.resolve(root, '../client/dist');

if (fs.existsSync(dist)) {

  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

}

app.listen(PORT, HOST, () => {

  console.log(`Schema Explorer API on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} (listening on ${HOST})`);
  console.log(`Access token: ${process.env.SCHEMA_EXPLORER_TOKEN ? 'from SCHEMA_EXPLORER_TOKEN' : TOKEN_FILE}`);

});
