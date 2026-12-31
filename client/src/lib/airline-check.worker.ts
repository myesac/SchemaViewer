// ----------------------------------------------------------------------------------
//  Name:    airline-check.worker.ts
//  Author:  Mark Casey
//
//  Purpose: Runs checkFiles off the main thread, as a schema made from large files can take
//           many seconds to prepare.
//
//  Exported API:
//   • CheckRequest                 → interface
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { checkFiles, type SchemaToCheck, type SplitItem } from './airline-files';
import { answer } from './worker-run';

// ── Types ──────────────────────────────────────────────────
export interface CheckRequest { items: SplitItem[]; schema: SchemaToCheck }

// ── Messages ───────────────────────────────────────────────
self.onmessage = (e: MessageEvent<CheckRequest>) => answer((onProgress) => checkFiles(e.data.items, e.data.schema, onProgress));
