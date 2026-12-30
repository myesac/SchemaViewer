// ----------------------------------------------------------------------------------
//  Name:    airline-check.worker.ts
//  Author:  Mark Casey
//
//  Purpose: Runs checkFiles off the main thread, as a schema made from large files can take
//           many seconds to prepare.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { checkFiles, type FileCheck, type SchemaToCheck, type SplitItem } from './airline-files';

// ── Types ──────────────────────────────────────────────────
export interface CheckRequest { items: SplitItem[]; schema: SchemaToCheck }
export type CheckReply = { progress: number } | { result: FileCheck } | { error: string };

// ── Messages ───────────────────────────────────────────────
const reply = (r: CheckReply) => self.postMessage(r);

self.onmessage = (e: MessageEvent<CheckRequest>) => {

  checkFiles(e.data.items, e.data.schema, (progress) => reply({ progress }))
    .then((result) => reply({ result }), (err: Error) => reply({ error: err.message }));

};
