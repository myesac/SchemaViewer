// ----------------------------------------------------------------------------------
//  Name:    api.ts
//  Author:  Mark Casey
//
//  Purpose: Typed client for the schema library REST API.
//
//  Exported API:
//   • SchemaSummary                → interface
//   • SchemaRecord                 → interface
//   • VersionSummary               → interface
//   • VersionRecord                → interface
//   • api                          → constant
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Draft } from './drafts';

export interface SchemaSummary { id: number; name: string; draft: Draft; updated_at: string; size: number; versions: number }
export interface SchemaRecord { id: number; name: string; draft: Draft; content: string; sample: string; created_at: string; updated_at: string }
export interface VersionSummary { id: number; draft: Draft; created_at: string; size: number }
export interface VersionRecord extends VersionSummary { content: string; schema_id: number }

// ── Access token ───────────────────────────────────────────
const TOKEN_KEY = 'schema-explorer.token';

let askForToken: ((rejected: boolean) => Promise<string | null>) | null = null;
let pendingAsk: Promise<string | null> | null = null;

// A shared link may carry the token as ?token=…; keep it and clean the address bar.
(function adoptTokenFromUrl() {

  const url = new URL(window.location.href);
  const t = url.searchParams.get('token');

  if (t) {

    localStorage.setItem(TOKEN_KEY, t);
    url.searchParams.delete('token');
    window.history.replaceState(null, '', url.toString());

  }

})();

const getToken = () => localStorage.getItem(TOKEN_KEY) ?? '';

//
// Registers the UI that asks the user for an access token. It resolves to the
// token, or null if the user cancels. "rejected" is true when a token was refused.
//
export function setTokenPrompt(fn: (rejected: boolean) => Promise<string | null>): void {

  askForToken = fn;

}

// Concurrent requests that all get 401 share one prompt.
function promptForToken(rejected: boolean): Promise<string | null> {

  if (!askForToken) {

    return Promise.resolve(null);

  }

  pendingAsk ??= askForToken(rejected).finally(() => (pendingAsk = null));
  return pendingAsk;

}

async function req<T>(url: string, init?: RequestInit, attempt = 0): Promise<T> {

  let res: Response;

  try {

    res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}`, ...init?.headers } });

  } catch {

    throw new Error('Cannot reach the server. Is it running? (npm run dev)');

  }

  if (res.status === 401 && attempt < 3) {

    const token = await promptForToken(attempt > 0 || getToken() !== '');

    if (token) {

      localStorage.setItem(TOKEN_KEY, token.trim());
      return req<T>(url, init, attempt + 1);

    }

  }

  if (!res.ok) {

    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${res.status})`);

  }

  return res.status === 204 ? (undefined as T) : res.json();

}

export interface ResolvedRef { source: 'library'; id: number; name: string; content: string }

export const api = {
  resolve: (uri: string) => req<ResolvedRef>(`/api/resolve?uri=${encodeURIComponent(uri)}`),
  list: () => req<SchemaSummary[]>('/api/schemas'),
  get: (id: number) => req<SchemaRecord>(`/api/schemas/${id}`),
  create: (b: { name: string; draft: Draft; content: string; sample: string }) => req<SchemaRecord>('/api/schemas', { method: 'POST', body: JSON.stringify(b) }),
  update: (id: number, b: Partial<{ name: string; draft: Draft; content: string; sample: string }>) =>
    req<SchemaRecord>(`/api/schemas/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  remove: (id: number) => req<void>(`/api/schemas/${id}`, { method: 'DELETE' }),
  versions: (id: number) => req<VersionSummary[]>(`/api/schemas/${id}/versions`),
  version: (id: number) => req<VersionRecord>(`/api/versions/${id}`),
};
