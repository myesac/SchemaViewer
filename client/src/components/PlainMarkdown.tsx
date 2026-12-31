// ----------------------------------------------------------------------------------
//  Name:    PlainMarkdown.tsx
//  Author:  Mark Casey
//
//  Purpose: Shows a piece of Markdown for reading: paragraphs, lists, code, bold and the text of
//           links. Anything else is shown as it is written.
//
//  Exported API:
//   • PlainMarkdown()              → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { ReactNode } from 'react';

// ── Inline ─────────────────────────────────────────────────
function inline(text: string): ReactNode[] {

  return text.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((part, i) => (
    part.startsWith('`') && part.length > 2 ? <code key={i}>{part.slice(1, -1)}</code> : part.startsWith('**') && part.length > 4 ? <strong key={i}>{inline(part.slice(2, -2))}</strong> : part));

}

// ── Component ──────────────────────────────────────────────
export function PlainMarkdown({ text }: { text: string }) {

  // Code between ``` lines is every second part.
  const parts = text.split(/^```.*$/m);

  return (
    <div className="plain-md">
      {parts.map((part, i) => (i % 2 ? <pre key={i}>{part.replace(/^\n|\n$/g, '')}</pre> : part.split(/\n\s*\n/).filter((x) => x.trim()).map((block, j) => <Block key={`${i}-${j}`} text={block.replace(/^\n+|\s+$/g, '')} />)))}
    </div>
  );

}

function Block({ text }: { text: string }) {

  if (/^\s*\|/.test(text)) {

    return <pre>{text}</pre>;

  }

  const heading = /^#+ +(.+)$/.exec(text);

  if (heading) {

    return <p><strong>{inline(heading[1])}</strong></p>;

  }

  // A list, with perhaps a line before it. Lines that are indented belong to the item above.
  const [before, ...items] = `\n${text}`.split(/\n\s*(?:[-*]|\d+\.) +/);
  return <>{before.trim() && <p>{inline(before.trim())}</p>}{items.length > 0 && <ul>{items.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>}</>;

}
