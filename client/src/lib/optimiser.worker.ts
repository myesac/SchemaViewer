// ----------------------------------------------------------------------------------
//  Name:    optimiser.worker.ts
//  Author:  Mark Casey
//
//  Purpose: Runs the Schema Optimiser off the main thread: first the review, then the test of
//           the optimised schema, which can take many seconds for a large one.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Draft } from './drafts';
import { reviewSchema, type Review } from './optimiser';
import { compareSchemas, type OptimiserCheck } from './optimiser-check';
import type { StepId } from './optimiser-steps';
import type { External } from './refs';
import { parseJson } from './validator';

// ── Types ──────────────────────────────────────────────────
export interface OptimiserRequest {
  schemaText: string;
  dataText:   string;
  listId:     string;
  draft:      Draft;
  externals:  Record<string, External>;
  baseUri?:   string;
  steps?:     StepId[];                    // undefined = the ones that are on by default
}

export type OptimiserReply = { review: Review } | { check: OptimiserCheck } | { error: string };

// ── Messages ───────────────────────────────────────────────
const reply = (r: OptimiserReply) => self.postMessage(r);

self.onmessage = (e: MessageEvent<OptimiserRequest>) => {

  const r = e.data;

  try {

    const review = reviewSchema(parseJson(r.schemaText).value, r.draft, r.steps);
    reply({ review });
    reply({ check: compareSchemas(r.schemaText, review.text, r) });

  } catch (err) {

    reply({ error: (err as Error).message });

  }

};
