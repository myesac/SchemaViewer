// ----------------------------------------------------------------------------------
//  Name:    edit-history.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests undo and redo for the form.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { emptyHistory, record, redo, undo } from '../edit-history';

describe('edit history', () => {

  it('goes back and forward through every text', () => {

    const texts = ['{"a":1}', '{"a":12}', '{}', '{"b":"aaa"}', '{"b":"aa"}', ''];
    let h = texts.slice(1).reduce((x, t) => record(x, t), emptyHistory(texts[0]));

    for (const t of [...texts].reverse().slice(1)) {

      h = undo(h)!;
      expect(h.text).toBe(t);

    }

    expect(undo(h)).toBeNull();

    for (const t of texts.slice(1)) {

      h = redo(h)!;
      expect(h.text).toBe(t);

    }

    expect(redo(h)).toBeNull();

  });

  it('undoes a typed word in one go, and forgets what was undone after a new change', () => {

    let h = ['x', 'xy', 'xyz'].reduce((x, t, i) => record(x, t, i > 0), emptyHistory(''));
    h = undo(h)!;
    expect(h.text).toBe('');
    // The next letter does not go on with a change that was undone.
    h = record(h, 'q', true);
    expect(redo(h)).toBeNull();
    expect(undo(h)!.text).toBe('');

  });

});
