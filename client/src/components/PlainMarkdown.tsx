// ----------------------------------------------------------------------------------
//  Name:    PlainMarkdown.tsx
//  Author:  Mark Casey
//
//  Purpose: Shows a piece of Markdown for reading: paragraphs, lists, tables, code, bold, italic
//           and the text of links. Anything else is shown as it is written.
//
//  Exported API:
//   • PlainMarkdown()              → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { ReactNode } from 'react';
import { blocksOf, spansOf, type Block as BlockOf } from '../lib/plain-markdown';

// ── Inline ─────────────────────────────────────────────────
function inline(text: string): ReactNode[] {

  return spansOf(text).map((s, i) => (s.kind === 'code' ? <code key={i}>{s.text}</code> : s.kind === 'bold' ? <strong key={i}>{inline(s.text)}</strong> : s.kind === 'italic' ? <em key={i}>{inline(s.text)}</em> : s.text));

}

// ── Component ──────────────────────────────────────────────
export function PlainMarkdown({ text }: { text: string }) {

  return <div className="plain-md">{blocksOf(text).map((b, i) => <Block key={i} b={b} />)}</div>;

}

function Block({ b }: { b: BlockOf }) {

  if (b.kind === 'table') {

    const [head, ...rows] = b.rows;
    return <div className="plain-table"><table><thead><tr>{head.map((x, i) => <th key={i}>{inline(x)}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j}>{inline(x)}</td>)}</tr>)}</tbody></table></div>;

  }

  if (b.kind === 'text') {

    return <>{b.before && <p>{inline(b.before)}</p>}{b.items.length > 0 && <ul>{b.items.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>}</>;

  }

  return b.kind === 'code' ? <pre>{b.text}</pre> : <p><strong>{inline(b.text)}</strong></p>;

}
