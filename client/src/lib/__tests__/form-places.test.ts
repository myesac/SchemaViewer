// ----------------------------------------------------------------------------------
//  Name:    form-places.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests where errors belong in the form.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { nameOf, placeOfProblem, placesAbove, placesOf, renumber } from '../form-places';
import type { Problem } from '../validator';

const problem = (path: string, message: string, about?: string): Problem => ({ id: message, severity: 'error', message, path, about, offset: 0, length: 0 });

describe('placesOf', () => {

  const p = placesOf([problem('/log/1', 'no type', 'type'), problem('/log/1/date', 'bad date'), problem('', 'no a/b', 'a/b'), problem('/log', 'too few')]);

  it('puts an error about a property on that property', () => {

    expect([...p.messages]).toEqual([['/log/1/type', ['no type']], ['/log/1/date', ['bad date']], ['/a~1b', ['no a/b']], ['/log', ['too few']]]);
    expect([...p.about]).toEqual([['/log/1', ['type']], ['', ['a/b']]]);

  });

  it('counts the errors inside each section', () => {

    expect([p.counts.get(''), p.counts.get('/log'), p.counts.get('/log/1'), p.counts.get('/log/0')]).toEqual([4, 3, 2, undefined]);

  });

});

describe('placeOfProblem', () => {

  it('starts at the entry when a list is checked', () => {

    expect(placeOfProblem({ ...problem('/airlines/AAL/risks/0', 'x', 'a/b'), within: '/risks/0' })).toBe('/risks/0/a~1b');
    expect(placeOfProblem({ ...problem('/airlines/AAL', 'x'), within: '' })).toBe('');
    expect(placesAbove('/risks/0/a~1b')).toEqual(['', '/risks', '/risks/0', '/risks/0/a~1b']);

  });

});

describe('renumber', () => {

  const removeFirst = (i: number) => (i === 0 ? null : i - 1);

  it('follows the items of one list only', () => {

    expect(['/a/0/x', '/a/2/x/0', '/a/1', '/a', '/ab/1'].map((x) => renumber(x, '/a', removeFirst))).toEqual([null, '/a/1/x/0', '/a/0', '/a', '/ab/1']);

  });

});

describe('nameOf', () => {

  it('prefers a name, then the first text or number', () => {

    expect([{ date: 'x', name: 'Lounge' }, { date: '2026', on: true }, { on: true }, 'text', { name: ' ', id: 5 }].map(nameOf)).toEqual(['Lounge', '2026', '', '', '5']);

  });

});
