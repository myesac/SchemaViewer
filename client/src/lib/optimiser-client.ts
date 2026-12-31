// ----------------------------------------------------------------------------------
//  Name:    optimiser-client.ts
//  Author:  Mark Casey
//
//  Purpose: Starts optimiser.worker for one review and passes on what it finds.
//
//  Exported API:
//   • startOptimiser()             → function that stops it
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { OptimiserReply, OptimiserRequest } from './optimiser.worker';

//
// onReply is called with the review, then with the result of the test, or with an error.
//
export function startOptimiser(request: OptimiserRequest, onReply: (r: OptimiserReply) => void): () => void {

  const worker = new Worker(new URL('./optimiser.worker.ts', import.meta.url), { type: 'module' });
  worker.onerror = () => onReply({ error: 'The review could not be run. Reload the page and try again.' });
  worker.onmessage = (e: MessageEvent<OptimiserReply>) => onReply(e.data);
  worker.postMessage(request);
  return () => worker.terminate();

}
