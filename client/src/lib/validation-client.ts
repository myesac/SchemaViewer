// ----------------------------------------------------------------------------------
//  Name:    validation-client.ts
//  Author:  Mark Casey
//
//  Purpose: Main-thread side of the validation worker. Sends the latest texts, keeps
//           only the newest answer, and falls back to validating in place if workers
//           are unavailable.
//
//  Exported API:
//   • ValidationRequest            → interface
//   • createValidationClient()     → { validate, dispose }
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
  externalsVersion: number;
  externals?:       Record<string, External>;   // only when changed since the last request
}

interface Reply { id: number; result?: ValidationResult; error?: string }

// ── Client ─────────────────────────────────────────────────
//
// Creates a validator. onResult receives the result of the newest request only.
//
export function createValidationClient(onResult: (r: ValidationResult) => void) {

  let worker: Worker | null = null;
  let nextId = 0;
  let latest = -1;
  let sentExternals: Record<string, External> | null = null;
  let version = 0;

  let started = false;

  // Started on first use, and again after dispose(): React's development mode unmounts and
  // remounts the app once, which must not leave it without a validator.
  const start = () => {

    started = true;
    sentExternals = null;

    try {

      worker = new ValidatorWorker();

      worker.onmessage = (e: MessageEvent<Reply>) => {

        if (e.data.id !== latest) {

          return;

        }

        if (e.data.result) {

          onResult(e.data.result);

        } else {

          console.error('Validation failed:', e.data.error);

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

    if (!worker) {

      onResult(validateAll(schemaText, dataText, draft, externals, baseUri, listId));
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

  const dispose = () => {

    worker?.terminate();
    worker = null; started = false;

  };

  return { validate, dispose };

}
