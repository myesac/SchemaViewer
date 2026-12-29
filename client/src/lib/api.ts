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

async function req<T>(url: string, init?: RequestInit): Promise<T> {

  let res: Response;

  try {

    res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });

  } catch {

    throw new Error('Cannot reach the server. Is it running? (npm run dev)');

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
