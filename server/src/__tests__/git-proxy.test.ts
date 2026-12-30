// ----------------------------------------------------------------------------------
//  Name:    git-proxy.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the git relay: what it forwards, what it refuses, and that a broken
//           connection to GitHub does not stop the server. GitHub itself is replaced.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';

// ── Set-up ─────────────────────────────────────────────────
const realFetch = globalThis.fetch;
const github = vi.fn<typeof fetch>();
let server: http.Server;
let base = '';

beforeAll(async () => {

  vi.stubGlobal('fetch', github);
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

});

afterEach(() => github.mockReset());

afterAll(() => {

  vi.unstubAllGlobals();
  server.closeAllConnections();
  server.close();

});

const REFS = '/git-proxy/github.com/owner/repo.git/info/refs?service=git-upload-pack';

// ── Tests ──────────────────────────────────────────────────
describe('git relay', () => {

  it('forwards a git request with the token, and passes on the answer', async () => {

    github.mockResolvedValue(new Response('refs', { status: 200, headers: { 'content-type': 'text/plain', 'set-cookie': 'a=b' } }));
    const r = await realFetch(base + REFS, { headers: { authorization: 'Basic abc', cookie: 'secret=1' } });
    expect(await r.text()).toBe('refs');
    expect(r.headers.get('set-cookie')).toBeNull();

    const [url, init] = github.mock.calls[0];
    expect(url).toBe('https://github.com/owner/repo.git/info/refs?service=git-upload-pack');
    expect(init!.headers).toMatchObject({ authorization: 'Basic abc' });
    expect(init!.headers).not.toHaveProperty('cookie');

  });

  it('sends the body of a push', async () => {

    github.mockImplementation(async (_url, init) => new Response(await new Response(init!.body).text()));
    const r = await realFetch(`${base}/git-proxy/github.com/owner/repo.git/git-receive-pack`, { method: 'POST', body: 'pack' });
    expect(await r.text()).toBe('pack');

  });

  it.each([
    ['another host', '/git-proxy/example.com/owner/repo.git/info/refs?service=git-upload-pack', 'GET', 403],
    ['another GitHub page', '/git-proxy/github.com/owner/repo/settings', 'GET', 403],
    ['an unknown service', '/git-proxy/github.com/owner/repo.git/info/refs?service=other', 'GET', 400],
    ['the wrong method', '/git-proxy/github.com/owner/repo.git/git-upload-pack', 'GET', 400],
  ])('refuses %s', async (_name, path, method, status) => {

    expect((await realFetch(base + path, { method })).status).toBe(status);
    expect(github).not.toHaveBeenCalled();

  });

  it('refuses a request that is too large', async () => {

    const status = await new Promise((done, fail) => {

      const req = http.request(`${base}/git-proxy/github.com/owner/repo.git/git-receive-pack`, { method: 'POST', headers: { 'content-length': 201 * 1024 * 1024 } }, (r) => {

        done(r.statusCode); req.destroy();

      });
      req.on('error', fail);
      req.flushHeaders();

    });
    expect(status).toBe(413);

  });

  it('does not make the browser ask for a password', async () => {

    github.mockResolvedValue(new Response('', { status: 401, headers: { 'www-authenticate': 'Basic realm="GitHub"' } }));
    expect((await realFetch(base + REFS)).headers.get('www-authenticate')).toBe('x-Basic realm="GitHub"');

  });

  it('answers 502 when GitHub cannot be reached', async () => {

    github.mockRejectedValue(new TypeError('fetch failed'));
    expect((await realFetch(base + REFS)).status).toBe(502);

  });

  it('keeps running when GitHub drops the connection part way', async () => {

    github.mockResolvedValueOnce(new Response(new ReadableStream({ start(c) {

      c.enqueue(new TextEncoder().encode('part'));
      setTimeout(() => c.error(new Error('connection reset')), 50);

    } })));
    await expect(realFetch(base + REFS).then((r) => r.text())).rejects.toThrow();
    expect((await realFetch(`${base}/api/health`)).status).toBe(200);

  });

  it('stops the request to GitHub when the browser goes away', async () => {

    let signal: AbortSignal | undefined;
    github.mockImplementation((_url, init) => {

      signal = init!.signal!;
      return new Promise((_done, fail) => signal!.addEventListener('abort', () => fail(new Error('aborted'))));

    });
    const leave = new AbortController();
    const request = realFetch(base + REFS, { signal: leave.signal }).catch(() => 'left');
    await vi.waitFor(() => expect(signal).toBeDefined());
    leave.abort();
    await request;
    await vi.waitFor(() => expect(signal!.aborted).toBe(true));

  });

});
