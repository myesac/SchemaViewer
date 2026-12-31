// ----------------------------------------------------------------------------------
//  Name:    cells.ts
//  Author:  Mark Casey
//
//  Purpose: Reads the cells of CSV text and of cells copied from a spreadsheet.
//
//  Exported API:
//   • cells()                      → string[][]
// ----------------------------------------------------------------------------------

// ── Reading ────────────────────────────────────────────────
//
// The cells of a CSV text, or of cells copied from a spreadsheet. Empty rows are left out.
// Quotes count only when a cell starts with one.
//
export function cells(text: string, separator: string): string[][] {

  const rows: string[][] = [[]];
  let cell = '', quoted = false;

  for (let i = 0; i < text.length; i++) {

    const c = text[i];

    if (quoted) {

      if (c === '"' && text[i + 1] === '"') {

        cell += c; i++;

      } else if (c === '"') {

        quoted = false;

      } else {

        cell += c;

      }

    } else if (c === '"' && !cell) {

      quoted = true;

    } else if (c === separator) {

      rows.at(-1)!.push(cell); cell = '';

    } else if (c === '\n') {

      rows.at(-1)!.push(cell); cell = '';
      rows.push([]);

    } else if (c !== '\r') {

      cell += c;

    }

  }

  rows.at(-1)!.push(cell);
  return rows.filter((r) => r.some(Boolean));

}
