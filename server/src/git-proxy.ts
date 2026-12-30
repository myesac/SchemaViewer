// ----------------------------------------------------------------------------------
//  Name:    git-proxy.ts
//  Author:  Mark Casey
//
//  Purpose: Relays the browser's git requests to GitHub, which does not allow
//           cross-site git traffic. Only GitHub's smart-HTTP git endpoints are
//           forwarded; nothing is stored or logged (requests carry the user's token).
//
//  Exported API:
//   • gitProxy()                   → express.RequestHandler
//
//  HTTP routes (mounted at /git-proxy):
//   • GET  /github.com/<owner>/<repo>[.git]/info/refs?service=git-(upload|receive)-pack
//   • POST /github.com/<owner>/<repo>[.git]/git-(upload|receive)-pack
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Request, RequestHandler, Response } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// ── Constants ──────────────────────────────────────────────
const ALLOWED_HOSTS = new Set(['github.com']);
const PATH = /^\/([^/]+)\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(\.git)?\/(info\/refs|git-upload-pack|git-receive-pack)$/;
const FORWARD_REQUEST = ['authorization', 'content-type', 'accept', 'git-protocol', 'content-length'];
const FORWARD_RESPONSE = ['content-type', 'cache-control', 'www-authenticate'];
const MAX_BODY = 200 * 1024 * 1024;

// ── Handler ────────────────────────────────────────────────
export function gitProxy(): RequestHandler {

  return async (req: Request, res: Response) => {

    const m = PATH.exec(req.path);
    const service = req.query.service;

    if (!m || !ALLOWED_HOSTS.has(m[1])) {

      res.status(403).json({ error: 'Only GitHub git requests are relayed' });
      return;

    }

    const isRefs = m[5] === 'info/refs';

    if ((isRefs && (req.method !== 'GET' || (service !== 'git-upload-pack' && service !== 'git-receive-pack'))) || (!isRefs && req.method !== 'POST')) {

      res.status(400).json({ error: 'Not a git smart-HTTP request' });
      return;

    }

    if (Number(req.get('content-length') ?? 0) > MAX_BODY) {

      res.status(413).json({ error: 'Request too large' });
      return;

    }

    const target = `https://${m[1]}/${m[2]}/${m[3]}.git/${m[5]}${isRefs ? `?service=${service}` : ''}`;
    const headers: Record<string, string> = { 'user-agent': 'git/schema-explorer' };

    for (const h of FORWARD_REQUEST) {

      const v = req.get(h);

      if (v) {

        headers[h] = v;

      }

    }

    // Stops the request to GitHub when the browser goes away.
    const gone = new AbortController();
    res.on('close', () => gone.abort());

    try {

      const upstream = await fetch(target, {
        signal:   gone.signal,
        method:   req.method,
        headers,
        body:     isRefs ? undefined : (Readable.toWeb(req) as ReadableStream),
        redirect: 'manual',
        // Required by Node's fetch when streaming a request body.
        ...(isRefs ? {} : { duplex: 'half' }),
      } as RequestInit);

      res.status(upstream.status);

      for (const h of FORWARD_RESPONSE) {

        const v = upstream.headers.get(h);

        if (v) {

          // A Basic challenge would make the browser show its own login box.
          res.set(h, h === 'www-authenticate' ? v.replace(/^Basic/i, 'x-Basic') : v);

        }

      }

      if (upstream.body) {

        await pipeline(Readable.fromWeb(upstream.body as never), res);

      } else {

        res.end();

      }

    } catch {

      // Part of the answer may be sent already: cut the connection, so git sees a failure.
      if (res.headersSent || res.destroyed) {

        res.destroy();

      } else {

        res.status(502).json({ error: 'Could not reach GitHub' });

      }

    }

  };

}
