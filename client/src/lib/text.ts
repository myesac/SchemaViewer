// ----------------------------------------------------------------------------------
//  Name:    text.ts
//  Author:  Mark Casey
//
//  Purpose: Small text helpers used across the app.
//
//  Exported API:
//   • plain()                      → string
//   • pretty()                     → string
//   • count()                      → string
//   • fileName()                   → string
// ----------------------------------------------------------------------------------

// Text as the editors hold it, with \n line endings.
export const plain = (t: string) => t.replace(/\r\n/g, '\n');

// A value as indented JSON.
export const pretty = (v: unknown) => JSON.stringify(v, null, 2);

// A number with its noun: "1 error", "2 errors".
export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

// The last part of a path.
export const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
