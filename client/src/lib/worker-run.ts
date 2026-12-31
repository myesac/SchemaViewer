// ----------------------------------------------------------------------------------
//  Name:    worker-run.ts
//  Author:  Mark Casey
//
//  Purpose: Gives a worker one job and waits for its result, and answers from inside the worker.
//
//  Exported API:
//   • WorkerReply                  → type
//   • runWorker()                  → Promise
//   • answer()                     → void
// ----------------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────
export type WorkerReply<T> = { progress: number } | { result: T } | { error: string };

// ── On the page ────────────────────────────────────────────
//
// @param worker - made for this job; it is stopped afterwards
// @param signal - stops the worker at once, and rejects
//
export const runWorker = <T>(worker: Worker, job: unknown, onProgress?: (done: number) => void, signal?: AbortSignal) => new Promise<T>((resolve, reject) => {

  const finish = (run: () => void) => {

    worker.terminate(); signal?.removeEventListener('abort', stop); run();

  };

  const stop = () => finish(() => reject(new Error('Cancelled')));

  signal?.addEventListener('abort', stop);

  if (signal?.aborted) {

    stop(); return;

  }

  worker.onerror = () => finish(() => reject(new Error('The check could not be run. Reload the page and try again.')));

  worker.onmessage = (e: MessageEvent<WorkerReply<T>>) => {

    const r = e.data;

    if ('progress' in r) {

      onProgress?.(r.progress);

    } else {

      finish(() => ('result' in r ? resolve(r.result) : reject(new Error(r.error))));

    }

  };

  worker.postMessage(job);

});

// ── In the worker ──────────────────────────────────────────
export function answer<T>(work: (onProgress: (done: number) => void) => Promise<T>): void {

  const reply = (r: WorkerReply<T>) => self.postMessage(r);
  work((progress) => reply({ progress })).then((result) => reply({ result }), (err: Error) => reply({ error: err.message }));

}
