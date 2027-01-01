// ----------------------------------------------------------------------------------
//  Name:    print-page.ts
//  Author:  Mark Casey
//
//  Purpose: Pages to print or to save as PDF: what they have in common, and the print window.
//
//  Exported API:
//   • esc()                        → string
//   • isoDay()                     → string
//   • pageHtml()                   → string
//   • printPage()                  → void
// ----------------------------------------------------------------------------------

// ── Constants ──────────────────────────────────────────────
const STYLE = `
@page { margin: 14mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 10.5pt/1.4 'Segoe UI', system-ui, sans-serif; color: #1a1c23; }
h1 { margin: 0 0 1mm; font-size: 17pt; }
h2 { margin: 6mm 0 1.5mm; font-size: 12pt; }
p { margin: 0; }
.sub, .more { color: #555a68; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 1.2mm 2mm; border-bottom: 1px solid #dcdee5; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
th { font-size: 9pt; color: #555a68; }
tr { break-inside: avoid; }
`;

// ── Text ───────────────────────────────────────────────────
// What comes from files may not become part of the page itself.
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// "2026-12-31", where the user is.
export function isoDay(at: number): string {

  const d = new Date(at), two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

}

//
// @param name  - what the PDF is called
// @param style - what only this page has
// @param body  - HTML
//
export function pageHtml(name: string, style: string, body: string[]): string {

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(name)}</title><style>${STYLE}${style}</style></head><body>${body.join('\n')}</body></html>`;

}

// ── Printing ───────────────────────────────────────────────
//
// Opens the print window of the browser, where it can be saved as PDF too.
// @param name - what the PDF is called
//
export function printPage(html: string, name: string): void {

  const frame = document.createElement('iframe'), title = document.title;
  frame.className = 'print-frame';
  frame.setAttribute('aria-hidden', 'true');

  frame.onload = () => {

    const w = frame.contentWindow!, before = document.activeElement as HTMLElement | null;

    w.onafterprint = () => {

      document.title = title; frame.remove(); before?.focus();

    };

    document.title = name;                     // the browser takes the name of the PDF from here
    w.focus(); w.print();

  };

  frame.srcdoc = html;
  document.body.append(frame);

}
