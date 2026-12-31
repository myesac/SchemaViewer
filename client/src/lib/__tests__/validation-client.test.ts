// ----------------------------------------------------------------------------------
//  Name:    validation-client.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests that a validation failure is shown, and never leaves an old result.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it, vi } from 'vitest';
import { createValidationClient } from '../validation-client';
import type { ValidationResult } from '../validator';

// ── Helpers ────────────────────────────────────────────────
function setUp() {

  const worker = { postMessage: vi.fn(), terminate: vi.fn() } as unknown as Worker;
  const results: ValidationResult[] = [];
  const client = createValidationClient((r) => results.push(r), () => worker);
  return { worker, results, client };

}

// ── Tests ──────────────────────────────────────────────────
describe('validation client', () => {

  it('reports a check that failed in the worker', () => {

    const { worker, results, client } = setUp();
    client.validate('{}', '1', '2020-12', {});
    worker.onmessage!({ data: { id: 0, error: 'boom' } } as MessageEvent);
    expect(results[0]).toMatchObject({ schemaUsable: false, dataValid: null, schemaProblems: [{ message: 'Could not validate: boom' }] });

  });

  it('checks again on the main thread when the worker cannot load', () => {

    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { worker, results, client } = setUp();
    client.validate('{"type":"string"}', '1', '2020-12', {});
    worker.onerror!({ message: 'no file' } as ErrorEvent);
    expect(results).toHaveLength(1);
    expect(results[0].dataValid).toBe(false);

    client.validate('{"type":"number"}', '1', '2020-12', {});
    expect(results[1].dataValid).toBe(true);

  });

  it('says what the result is about', () => {

    const worker = { postMessage: vi.fn(), terminate: vi.fn() } as unknown as Worker;
    const onResult = vi.fn();
    const client = createValidationClient(onResult, () => worker);
    client.validate('{}', '1', '2020-12', {}, undefined, 'a');
    client.validate('{}', '2', '2020-12', {}, undefined, 'b');
    worker.onmessage!({ data: { id: 1, result: {} } } as MessageEvent);
    expect(onResult.mock.calls).toEqual([[{}, ['{}', '2', '2020-12', {}, undefined, 'b']]]);

  });

  it('ignores an answer to an earlier request', () => {

    const { worker, results, client } = setUp();
    client.validate('{}', '1', '2020-12', {});
    client.validate('{}', '2', '2020-12', {});
    worker.onmessage!({ data: { id: 0, error: 'old' } } as MessageEvent);
    expect(results).toHaveLength(0);

  });

});
