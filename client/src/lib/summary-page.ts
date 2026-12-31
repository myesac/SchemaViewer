// ----------------------------------------------------------------------------------
//  Name:    summary-page.ts
//  Author:  Mark Casey
//
//  Purpose: A short summary of a check, for people who do not use the app: a page to print or to save as
//           PDF. It holds no values from the data.
//
//  Exported API:
//   • Summary                      → interface
//   • summaryHtml()                → string
//   • summaryName()                → string
//   • printPage()                  → void
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { FileResult, FilesCheck } from './check-files';
import type { Since } from './last-results';
import { count, fileName } from './text';

// ── Types ──────────────────────────────────────────────────
export interface Summary {
  folder: string;
  schema: string;
  at:     number;
  files:  FileResult[];
  causes: Pick<FilesCheck['causes'][number], 'message' | 'where' | 'names' | 'errors'>[];
  since:  Since | null;
}

// ── Constants ──────────────────────────────────────────────
// What fits on one A4 or Letter page.
const MAX_CAUSES = 7;
const MAX_FILES = 10;

const STYLE = `
@page { margin: 14mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 10.5pt/1.4 'Segoe UI', system-ui, sans-serif; color: #1a1c23; }
h1 { margin: 0 0 1mm; font-size: 17pt; }
h2 { margin: 6mm 0 1.5mm; font-size: 12pt; }
p { margin: 0; }
.sub, .more { color: #555a68; }
.verdict { margin: 5mm 0 4mm; font-size: 13pt; font-weight: 600; }
.verdict.bad { color: #b3261e; }
.verdict.ok { color: #1b6e3c; }
.facts { display: flex; gap: 4mm; }
.facts div { flex: 1; padding: 2.5mm 3.5mm; border: 1px solid #c9ccd6; border-radius: 2mm; }
.facts strong { display: block; font-size: 15pt; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 1.2mm 2mm; border-bottom: 1px solid #dcdee5; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
th { font-size: 9pt; color: #555a68; }
th.n, td.n { width: 28mm; text-align: right; white-space: nowrap; }
tr { break-inside: avoid; }
.place { color: #555a68; }
.more { margin-top: 1.5mm; font-size: 9.5pt; }
`;

// ── Text ───────────────────────────────────────────────────
// Names and messages come from files, so nothing in them may become part of the page itself.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number) => n.toLocaleString('en');
const when = (t: number) => new Date(t).toLocaleString([], { dateStyle: 'long', timeStyle: 'short' });

const table = (heads: string[], rows: string[][]) => {

  const cls = (i: number) => (i ? ' class="n"' : '');
  return `<table><thead><tr>${heads.map((h, i) => `<th${cls(i)}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${cls(i)}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

};

// The most common messages in everyday words.
const inWords = (message: string) => message
  .replace(/^Missing required property "(.+)"$/, '“$1” is missing')
  .replace(/^Property "(.+)" is not allowed.*$/, '“$1” should not be there');

const more = (n: number, what: string) => (n > 0 ? `<p class="more">and ${count(n, what)}</p>` : '');

//
// @returns {string} - e.g. "Data check main 2026-12-31", which becomes the name of the PDF
//
export function summaryName({ folder, at }: Pick<Summary, 'folder' | 'at'>): string {

  const d = new Date(at), two = (n: number) => String(n).padStart(2, '0');
  return `Data check ${folder} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

}

// ── The page ───────────────────────────────────────────────
export function summaryHtml(s: Summary): string {

  const wrong = s.files.filter((f) => !f.ok).sort((a, b) => b.errors - a.errors);
  const good = s.files.length - wrong.length;
  const errors = s.files.reduce((n, f) => n + f.errors, 0);
  const twice = new Set(s.files.map((f) => fileName(f.path)).filter((n, i, all) => all.indexOf(n) !== i));
  const label = (path: string) => esc(twice.has(fileName(path)) ? path : fileName(path));
  const entries = s.files.reduce((n, f) => ({ total: n.total + (f.entries?.total ?? 0), wrong: n.wrong + (f.entries?.invalid ?? 0) }), { total: 0, wrong: 0 });
  const fact = (value: string, text: string) => `<div><strong>${value}</strong>${text}</div>`;
  const causes = [...s.causes].sort((a, b) => b.errors - a.errors);

  const body = [
    `<h1>Data check: ${esc(s.folder)}</h1>`,
    `<p class="sub">${esc(when(s.at))} · checked against ${esc(s.schema)}</p>`,
    wrong.length ? `<p class="verdict bad">${wrong.length} of ${count(s.files.length, 'file')} ${wrong.length === 1 ? 'needs' : 'need'} correcting</p>` : `<p class="verdict ok">${s.files.length === 1 ? 'The file is correct' : `All ${s.files.length} files are correct`}</p>`,
    `<div class="facts">${fact(`${num(good)} of ${num(s.files.length)}`, 'files are correct')}${entries.total ? fact(`${num(entries.total - entries.wrong)} of ${num(entries.total)}`, 'entries are correct') : ''}${fact(num(errors), errors === 1 ? 'error' : 'errors')}</div>`,
  ];

  if (s.since) {

    const { parts, from, files } = s.since;
    body.push(`<h2>Since ${s.since.together ? 'the check of' : 'the last checks, from'} ${esc(when(from))}</h2>`,
      `<p>${num(parts.fixed.length)} fixed, ${num(parts.fresh.length)} new and ${num(parts.same.length)} still there${files < s.files.length ? `, in the ${count(files, 'file')} checked both times` : ''}.${s.since.schemaChanged ? ' The schema has changed as well.' : ''}</p>`);

  }

  if (causes.length) {

    body.push('<h2>Main causes</h2>', table(['What is wrong', 'Files', 'Errors'], causes.slice(0, MAX_CAUSES).map((c) => [`${esc(inWords(c.message))}${c.where ? ` <span class="place">in ${esc(c.where.replaceAll('[]', ''))}</span>` : ''}`, num(c.names.length), num(c.errors)])),
      more(causes.length - MAX_CAUSES, 'more cause'));

  }

  if (wrong.length) {

    body.push('<h2>Files to correct</h2>', table(['File', 'Entries wrong', 'Errors'], wrong.slice(0, MAX_FILES).map((f) => [`${label(f.path)}${f.note ? ` <span class="place">${esc(f.note)}</span>` : ''}`, f.entries ? `${num(f.entries.invalid)} of ${num(f.entries.total)}` : '–', num(f.errors)])),
      more(wrong.length - MAX_FILES, 'more file'));

  }

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(summaryName(s))}</title><style>${STYLE}</style></head><body>${body.join('\n')}</body></html>`;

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

    const w = frame.contentWindow!;

    w.onafterprint = () => {

      document.title = title; frame.remove();

    };

    document.title = name;                     // the browser takes the name of the PDF from here
    w.focus(); w.print();

  };

  frame.srcdoc = html;
  document.body.append(frame);

}
