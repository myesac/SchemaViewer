// ----------------------------------------------------------------------------------
//  Name:    airline-check.ts
//  Author:  Mark Casey
//
//  Purpose: Starts airline-check.worker for one check and waits for its result.
//
//  Exported API:
//   • checkInWorker()              → Promise<FileCheck>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { CheckRequest } from './airline-check.worker';
import type { CheckFiles, FileCheck } from './airline-files';
import { runWorker } from './worker-run';

// The same as checkFiles(), without holding up the page.
export const checkInWorker: CheckFiles = (items, schema, onProgress) =>
  runWorker<FileCheck>(new Worker(new URL('./airline-check.worker.ts', import.meta.url), { type: 'module' }), { items, schema } satisfies CheckRequest, onProgress);
