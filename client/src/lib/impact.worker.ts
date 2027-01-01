// ----------------------------------------------------------------------------------
//  Name:    impact.worker.ts
//  Author:  Mark Casey
//
//  Purpose: Runs checkImpact off the main thread, as it prepares several large schemas.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { checkImpact, type ImpactJob } from './impact';
import { answer } from './worker-run';

// ── Messages ───────────────────────────────────────────────
self.onmessage = (e: MessageEvent<ImpactJob>) => answer((onProgress) => checkImpact(e.data, onProgress));
