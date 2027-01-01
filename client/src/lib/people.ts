// ----------------------------------------------------------------------------------
//  Name:    people.ts
//  Author:  Mark Casey
//
//  Purpose: Reads names and email addresses from text that was pasted, such as the recipients of an
//           Outlook message or two columns of a sheet.
//
//  Exported API:
//   • peopleIn()                   → Subscriber[]
//   • nameFrom()                   → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Subscriber } from './registry';

// ── Constants ──────────────────────────────────────────────
const EMAIL = /[^\s@<>()[\]"',;:|]+@[^\s@<>()[\]"',;:|]+\.[^\s@<>()[\]"',;:|]+/g;

// ── Functions ──────────────────────────────────────────────
//
// A name from an address: "daniel.tomkins@…" → "Daniel Tomkins", "c_raul.lukacs@…" → "Raul Lukacs".
//
export function nameFrom(email: string): string {

  return email.split('@')[0].replace(/^c_/i, '').split(/[._-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

}

// What is left of a name without the signs around it; "Casey, Mark" → "Mark Casey".
function tidy(text: string): string {

  const name = text.replace(/mailto:/gi, ' ').replace(/[<>()[\]"|;:\t]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
  const turned = /^([^,]+), ([^,]+)$/.exec(name);
  return turned ? `${turned[2]} ${turned[1]}` : name;

}

//
// Everyone in the text, each address once. Text without an address is skipped.
//
export function peopleIn(text: string): Subscriber[] {

  const out = new Map<string, Subscriber>();

  for (const line of text.split(/[\r\n;]+/)) {

    const found = [...line.matchAll(EMAIL)];

    found.forEach((m, i) => {

      const email = m[0].replace(/\.+$/, ''), key = email.toLowerCase();
      // Alone on its line, the name can be on either side; else it is before the address.
      const around = found.length === 1 ? `${line.slice(0, m.index)} ${line.slice(m.index + m[0].length)}`
        : line.slice(i ? found[i - 1].index + found[i - 1][0].length : 0, m.index);

      if (!out.has(key)) {

        out.set(key, { name: tidy(around) || nameFrom(email), email });

      }

    });

  }

  return [...out.values()];

}
