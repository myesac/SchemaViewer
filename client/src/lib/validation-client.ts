// ----------------------------------------------------------------------------------
//  Name:    validation-client.ts
//  Author:  Mark Casey
//
//  Purpose: Main-thread side of the validation worker. Sends the latest texts, keeps
//           only the newest answer, and falls back to validating in place if the worker
//           cannot start or stops. A check that fails is reported as a problem.
//
//  Exported API:
//   • ValidationRequest            → interface
//   • Checked                      → type
//   • createValidationClient()     → { validate, listAll, dispose }
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import ValidatorWorker from './validator.worker?worker';
import { validateAll, type ValidationResult } from './validator';
import type { Draft } from './drafts';
import type { External } from './refs';

// ── Types ──────────────────────────────────────────────────
export interface ValidationRequest {
  id:               number;
  schemaText:       string;
  dataText:         string;
  draft:            Draft;
  baseUri?:         string;
  listId?:          string;
  max?:             number;                     // how many data errors to list
  externalsVersion: number;
  externals?:       Record<string, External>;   // only when changed since the last request
}

// What a result is about: the arguments of the check.
export type Checked = Parameters<typeof validateAll>;

interface Reply { id: number; result?: ValidationResult; error?: string }

// ── Client ─────────────────────────────────────────────────
//
// Creates a validator. onResult receives the result of the newest request only, with what was checked.
// @param makeWorker - starts the worker; replaced in tests
//
export function createValidationClient(onResult: (r: ValidationResult, of: Checked) => void, makeWorker: () => Worker = () => new ValidatorWorker()) {

  let worker: Worker | null = null;
  let nextId = 0;
  let latest = -1;
  let sentExternals: Record<string, External> | null = null;
  let version = 0;

  let started = false;
  let last: Checked | null = null;      // the newest request
  const waiting = new Map<number, { resolve(r: ValidationResult): void; reject(e: Error): void }>();       // calls of listAll()

  const stopWaiting = () => {

    waiting.forEach((w) => w.reject(new Error('The check was stopped. Try again.')));
    waiting.clear();

  };

  // Never leaves the result of an earlier text on screen when a check fails.
  const failed = (message: string, of: Checked) => onResult({
    schemaProblems: [{ id: 'failed', severity: 'error', message: `Could not validate: ${message}`, path: '', offset: 0, length: 1 }],
    dataProblems: [], schemaUsable: false, dataValid: null, dataErrors: 0, entries: null, loadingRefs: false,
  }, of);

  const validateHere = (args: Checked) => {

    let result: ValidationResult;

    try {

      result = validateAll(...args);

    } catch (e) {

      failed((e as Error).message, args); return;

    }

    onResult(result, args);

  };

  // Started on first use, and again after dispose(): React's development mode unmounts and
  // remounts the app once, which must not leave it without a validator.
  const start = () => {

    started = true;
    sentExternals = null;

    try {

      worker = makeWorker();

      worker.onmessage = (e: MessageEvent<Reply>) => {

        const { id, result, error } = e.data, asked = waiting.get(id);

        if (asked) {

          waiting.delete(id);
          result ? asked.resolve(result) : asked.reject(new Error(error ?? 'unknown error')); return;

        }

        if (id !== latest || !last) {

          return;

        }

        if (result) {

          onResult(result, last);

        } else {

          failed(error ?? 'unknown error', last);

        }

      };

      // The worker's file could not be loaded, or it stopped: carry on without it.
      worker.onerror = (e) => {

        console.warn('Validation worker stopped, validating on the main thread:', e.message);
        worker?.terminate();
        worker = null;
        stopWaiting();

        if (last) {

          validateHere(last);

        }

      };

    } catch (err) {

      console.warn('Validation worker unavailable, validating on the main thread:', err);

    }

  };

  const validate = (schemaText: string, dataText: string, draft: Draft, externals: Record<string, External>, baseUri?: string, listId?: string) => {

    if (!started) {

      start();

    }

    last = [schemaText, dataText, draft, externals, baseUri, listId];

    if (!worker) {

      validateHere(last);
      return;

    }

    const changed = externals !== sentExternals;

    if (changed) {

      sentExternals = externals; version++;

    }

    latest = nextId++;
    const msg: ValidationRequest = { id: latest, schemaText, dataText, draft, baseUri, listId, externalsVersion: version, externals: changed ? externals : undefined };
    worker.postMessage(msg);

  };

  //
  // Checks the newest request once more and lists every error, however many there are.
  // @param otherData - check this data in place of the data in the request
  //
  const listAll = (otherData?: string) => new Promise<ValidationResult>((resolve, reject) => {

    if (!last) {

      reject(new Error('There is nothing to check')); return;

    }

    const [schemaText, lastData, draft, externals, baseUri, listId] = last, dataText = otherData ?? lastData;

    if (!worker) {

      resolve(validateAll(schemaText, dataText, draft, externals, baseUri, listId, Infinity)); return;

    }

    const id = nextId++;
    waiting.set(id, { resolve, reject });
    const msg: ValidationRequest = { id, schemaText, dataText, draft, baseUri, listId, max: Infinity, externalsVersion: version };
    worker.postMessage(msg);

  });

  const dispose = () => {

    stopWaiting();
    worker?.terminate();
    worker = null; started = false; last = null;

  };

  return { validate, listAll, dispose };

}
