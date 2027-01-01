// ----------------------------------------------------------------------------------
//  Name:    airline-results.ts
//  Author:  Mark Casey
//
//  Purpose: The result of checking data files, by airline: a file can hold hundreds of entries of many
//           airlines, and one airline can be in several files.
//
//  Exported API:
//   • AirlineCause, AirlineResult  → interfaces
//   • AirlineTally                 → class
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { airlineFinder, airlinePlaces } from './find-airlines';
import { decodePointer, encodePointer } from './json-paths';
import { groupProblems } from './problem-groups';
import type { ListEntry } from './sample-lists';
import type { Problem } from './validator';

// ── Types ──────────────────────────────────────────────────
export interface AirlineCause { key: string; message: string; where: string; errors: number }

export interface AirlineResult {
  airline: string;                     // its code; '' = nothing says which one
  total:   number;                     // its entries; in a file that is checked as a whole, the airline is one
  invalid: number;
  errors:  number;
  files:   string[];                   // those with errors in what is about it
  causes:  AirlineCause[];             // the one with most errors first
}

interface Found { total: number; invalid: number; files: Set<string>; problems: Problem[] }

// ── Counting ───────────────────────────────────────────────
export class AirlineTally {
  private readonly found = new Map<string, Found>();

  private of(airline: string): Found {

    const have = this.found.get(airline) ?? { total: 0, invalid: 0, files: new Set<string>(), problems: [] };
    this.found.set(airline, have);
    return have;

  }

  //
  // @param value    - the data; undefined when the file cannot be read
  // @param entries  - what was checked in it; none = the whole file
  // @param problems - every error in the file
  //
  add(file: string, value: unknown, entries: ListEntry[], problems: Problem[]): void {

    const airlineOf = airlineFinder(value, file);
    const places = entries.length ? entries.map((e) => e.path) : airlinePlaces(value);
    const airlines = new Map((places.length ? places : [[]]).map((path) => [encodePointer(path), airlineOf(path)]));
    const wrong = new Set<string>();                 // the entries with errors, or the airlines

    for (const p of problems) {

      const path = decodePointer(p.path);

      // The entry it is in.
      while (path.length && !airlines.has(encodePointer(path))) {

        path.pop();

      }

      const place = encodePointer(path), airline = airlines.get(place) ?? '', mine = this.of(airline);
      mine.problems.push(p); mine.files.add(file); wrong.add(entries.length ? place : airline);

    }

    if (entries.length) {

      airlines.forEach((airline, place) => {

        this.of(airline).total++;
        this.of(airline).invalid += wrong.has(place) ? 1 : 0;

      });

    } else {

      new Set(airlines.values()).forEach((airline) => {

        this.of(airline).total++;
        this.of(airline).invalid += wrong.has(airline) ? 1 : 0;

      });

    }

  }

  //
  // @returns the airline with most errors first; nothing when the files are not about several airlines, or
  //   when all errors are outside them, as then the schema is for something else
  //
  results(): AirlineResult[] {

    const known = [...this.found].filter(([airline]) => airline).map(([, f]) => f);

    if (known.length < 2 || (this.found.get('')?.problems.length && known.every((f) => !f.problems.length))) {

      return [];

    }

    return [...this.found].map(([airline, { total, invalid, files, problems }]): AirlineResult => ({
      airline, total, invalid, errors: problems.length, files: [...files],
      causes: groupProblems(problems).map((g) => ({ key: g.key, message: g.message, where: g.where, errors: g.problems.length })).sort((a, b) => b.errors - a.errors),
    })).sort((a, b) => b.errors - a.errors || a.airline.localeCompare(b.airline));

  }
}
