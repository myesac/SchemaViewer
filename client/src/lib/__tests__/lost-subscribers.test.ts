// ----------------------------------------------------------------------------------
//  Name:    lost-subscribers.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests when the app asks about subscribers who are removed.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { lostKey, manyLost, withThem } from '../lost-subscribers';
import type { Catalog, CatalogSchema, Subscriber } from '../registry';

// ── Fixtures ───────────────────────────────────────────────
const person = (name: string): Subscriber => ({ name, email: `${name.toLowerCase()}@example.com` });
const people = ['Ada', 'Bob', 'Cy', 'Dee', 'Eve'].map(person);
const schema = (subscribers: Subscriber[], patch: Partial<CatalogSchema> = {}): CatalogSchema => ({ id: 'venue', title: 'Venue', source_path: 'venue-schemas', subscribers, versions: [], ...patch });
const catalog = (...schemas: CatalogSchema[]): Catalog => ({ schemas });
const lost = (before: Subscriber[], after: Subscriber[]) => manyLost(catalog(schema(before)), catalog(schema(after))).map((l) => l.people.map((p) => p.name).join(' '));

// ── Tests ──────────────────────────────────────────────────
describe('subscribers who are removed', () => {

  it('asks about three or more, and about everyone', () => {

    expect(lost(people, people.slice(0, 2))).toEqual(['Cy Dee Eve']);
    expect(lost(people, people.slice(0, 3))).toEqual([]);
    expect(lost(people.slice(0, 2), [])).toEqual(['Ada Bob']);
    expect(lost(people.slice(0, 1), [])).toEqual([]);
    expect(lost(people, [...people, person('Flo')])).toEqual([]);

  });

  it('asks when they are replaced by others', () => {

    expect(lost(people, [person('Me')])).toEqual(['Ada Bob Cy Dee Eve']);

  });

  it('does not count a corrected address, a changed name or upper case', () => {

    expect(lost(people, people.map((p) => ({ ...p, email: p.email.replace('example.com', 'example.org') })))).toEqual([]);
    expect(lost(people, people.map((p) => ({ name: '', email: p.email.toUpperCase() })))).toEqual([]);

  });

  it('follows a schema whose id was changed, and leaves out one that was removed', () => {

    const before = catalog(schema(people));
    expect(manyLost(before, catalog(schema([], { id: 'venue-2', title: '' })))).toMatchObject([{ schema: 'venue-2', title: 'venue-2' }]);
    expect(manyLost(before, catalog())).toEqual([]);

  });

  it('puts them back where they were, and the key differs for other people', () => {

    const now = [people[0], { ...people[3], name: 'Dee D.' }, person('Flo')], [l] = manyLost(catalog(schema(people)), catalog(schema(now)));
    expect(withThem(now, l).map((p) => p.name)).toEqual(['Ada', 'Bob', 'Cy', 'Dee D.', 'Eve', 'Flo']);
    expect(lostKey([l])).not.toBe(lostKey([{ ...l, people: l.people.slice(1) }]));

  });

});
