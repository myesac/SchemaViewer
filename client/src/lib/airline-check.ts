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
import type { CheckReply, CheckRequest } from './airline-check.worker';
import type { CheckFiles } from './airline-files';

// The same as checkFiles(), without holding up the page.
export const checkInWorker: CheckFiles = (items, schema, onProgress) => new Promise((resolve, reject) => {

  const worker = new Worker(new URL('./airline-check.worker.ts', import.meta.url), { type: 'module' });

  const finish = (run: () => void) => {

    worker.terminate(); run();

  };

  worker.onerror = () => finish(() => reject(new Error('The check could not be run. Reload the page and try again.')));

  worker.onmessage = (e: MessageEvent<CheckReply>) => {

    const r = e.data;

    if ('progress' in r) {

      onProgress?.(r.progress);

    } else {

      finish(() => ('result' in r ? resolve(r.result) : reject(new Error(r.error))));

    }

  };

  worker.postMessage({ items, schema } satisfies CheckRequest);

});
