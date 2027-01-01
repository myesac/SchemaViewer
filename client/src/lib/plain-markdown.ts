// ----------------------------------------------------------------------------------
//  Name:    plain-markdown.ts
//  Author:  Mark Casey
//
//  Purpose: Reads a piece of Markdown as blocks for reading: paragraphs, lists, tables, code, bold,
//           italic and the text of links. Anything else stays as it is written.
//
//  Exported API:
//   • Span, Block                  → types
//   • spansOf()                    → Span[]
//   • blocksOf()                   → Block[]
//   • markdownHtml()               → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { esc } from './print-page';

// ── Types ──────────────────────────────────────────────────
export interface Span { kind: 'text' | 'code' | 'bold' | 'italic'; text: string }

export type Block =
  | { kind: 'code' | 'heading'; text: string }
  | { kind: 'text'; before: string; items: string[] }          // a paragraph, a list, or a list with a line before it
  | { kind: 'table'; rows: string[][] };                       // the first row has the names of the columns

// ── Reading ────────────────────────────────────────────────
const SPAN = /(`[^`]+`|\*\*[^*]+\*\*|(?<![\w*])\*[^*\s](?:[^*]*[^*\s])?\*(?![\w*]))/;

// Bold and italic text can have code in it, so read it again with this.
export function spansOf(text: string): Span[] {

  // Every second part is one that matched.
  return text.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').split(SPAN).map((part, i): Span => {

    if (i % 2 === 0) {

      return { kind: 'text', text: part };

    }

    return part.startsWith('`') ? { kind: 'code', text: part.slice(1, -1) } : part.startsWith('**') ? { kind: 'bold', text: part.slice(2, -2) } : { kind: 'italic', text: part.slice(1, -1) };

  }).filter((s) => s.text);

}

function blockOf(text: string): Block {

  if (/^\s*\|/.test(text)) {

    const lines = text.split('\n').map((l) => l.trim()), isTable = lines.length > 1 && /^\|[\s:|-]+\|$/.test(lines[1]) && lines.every((l) => l.startsWith('|'));
    const cells = (l: string) => l.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((x) => x.trim().replace(/\\\|/g, '|'));
    return isTable ? { kind: 'table', rows: lines.filter((_, i) => i !== 1).map(cells) } : { kind: 'code', text };

  }

  const heading = /^#+ +(.+)$/.exec(text);

  if (heading) {

    return { kind: 'heading', text: heading[1] };

  }

  // Lines that are indented belong to the item above.
  const [before, ...items] = `\n${text}`.split(/\n\s*(?:[-*]|\d+\.) +/);
  return { kind: 'text', before: before.trim(), items };

}

export function blocksOf(text: string): Block[] {

  // Code between ``` lines is every second part.
  return text.split(/^```.*$/m).flatMap((part, i): Block[] => (i % 2 ? [{ kind: 'code', text: part.replace(/^\n|\n$/g, '') }]
    : part.split(/\n\s*\n/).filter((x) => x.trim()).map((x) => blockOf(x.replace(/^\n+|\s+$/g, '')))));

}

// ── As HTML ────────────────────────────────────────────────
const TAGS = { code: 'code', bold: 'strong', italic: 'em' };

const inline = (text: string): string => spansOf(text).map((s) => (s.kind === 'text' ? esc(s.text) : `<${TAGS[s.kind]}>${s.kind === 'code' ? esc(s.text) : inline(s.text)}</${TAGS[s.kind]}>`)).join('');

// For a page to print. Nothing in the text can become part of the page itself.
export function markdownHtml(text: string): string {

  return blocksOf(text).map((b) => {

    if (b.kind === 'table') {

      const [head, ...rows] = b.rows, row = (cells: string[], tag: string) => `<tr>${cells.map((c) => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
      return `<table><thead>${row(head, 'th')}</thead><tbody>${rows.map((r) => row(r, 'td')).join('')}</tbody></table>`;

    }

    if (b.kind === 'text') {

      return `${b.before && `<p>${inline(b.before)}</p>`}${b.items.length ? `<ul>${b.items.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}`;

    }

    return b.kind === 'code' ? `<pre>${esc(b.text)}</pre>` : `<p><strong>${inline(b.text)}</strong></p>`;

  }).join('');

}
