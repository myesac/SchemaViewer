// ----------------------------------------------------------------------------------
//  Name:    Pane.tsx
//  Author:  Mark Casey
//
//  Purpose: The frame of a work panel: its title bar, its place in the layout, and dropping
//           a file on it.
//
//  Exported API:
//   • PanePlace                    → interface
//   • Pane()                       → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState, type DragEvent, type ReactNode } from 'react';
import { Upload } from 'lucide-react';

// ── Types ──────────────────────────────────────────────────
// From useLayout().paneProps().
export interface PanePlace {
  weight: number | null;                       // its share of the width; null = hidden
  inUse:  boolean;                             // marked, so it is clear where the user is
  onUse(): void;                               // clicked or focused
  boxRef(el: HTMLElement | null): void;
}

interface Props extends PanePlace {
  title:    string;
  dropHint: string;
  head:     ReactNode;
  children: ReactNode;
  onDropFile(f: File): void;
}

// ── Component ──────────────────────────────────────────────
export function Pane({ title, weight, inUse, onUse, boxRef, dropHint, head, children, onDropFile }: Props) {

  const [over, setOver] = useState(false);

  const onDragOver = (e: DragEvent) => {

    if (e.dataTransfer.types.includes('Files')) {

      e.preventDefault(); setOver(true);

    }

  };

  const onDrop = (e: DragEvent) => {

    const f = e.dataTransfer.files[0];
    setOver(false);

    if (f) {

      e.preventDefault(); onDropFile(f);

    }

  };

  return (
    <section className={`pane ${inUse ? 'in-use' : ''} ${over ? 'drop' : ''}`} style={weight === null ? { display: 'none' } : { flex: `${weight} 1 0` }} ref={boxRef}
      onPointerDownCapture={onUse} onFocusCapture={onUse} onDragOver={onDragOver} onDragLeave={() => setOver(false)} onDrop={onDrop}>
      <div className="pane-head"><h2 className="pane-title">{title}</h2>{head}</div>
      {children}
      {over && <div className="drop-hint"><Upload size={20} /> {dropHint}</div>}
    </section>
  );

}
