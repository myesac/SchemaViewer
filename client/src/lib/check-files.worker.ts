// ----------------------------------------------------------------------------------
//  Name:    check-files.worker.ts
//  Author:  Mark Casey
//
//  Purpose: Runs checkDataFiles off the main thread, as a large schema or many files take long.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { checkDataFiles, type FilesToCheck } from './check-files';
import { answer } from './worker-run';

// ── Messages ───────────────────────────────────────────────
self.onmessage = (e: MessageEvent<FilesToCheck>) => answer((onProgress) => checkDataFiles(e.data, onProgress));
