// ----------------------------------------------------------------------------------
//  Name:    MenuButton.tsx
//  Author:  Mark Casey
//
//  Purpose: A toolbar button that opens a drop-down menu. Keyboard friendly: opens
//           with Enter, Space or Arrow Down, moves with arrows, closes on Esc, Tab or
//           a click outside, and gives focus back to the button.
//
//  Exported API:
//   • MenuItem                     → interface
//   • MenuButton()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { menuKeyDown } from '../lib/focus';

// ── Types ──────────────────────────────────────────────────
export interface MenuItem {
  label:     string;
  icon?:     ReactNode;
  keys?:     string;
  disabled?: boolean;
  run(): void;
}

interface Props {
  label:     string;
  icon:      ReactNode;
  sections:  MenuItem[][];
  title?:    string;
}

// ── Component ──────────────────────────────────────────────
export function MenuButton({ label, icon, sections, title }: Props) {

  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const close = (refocus = true) => {

    setOpen(false);

    if (refocus) {

      button.current?.focus();

    }

  };

  useEffect(() => {

    if (!open) {

      return;

    }

    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
    const outside = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && close(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('mousedown', outside); window.addEventListener('keydown', esc);

    return () => {

      window.removeEventListener('mousedown', outside); window.removeEventListener('keydown', esc);

    };

  }, [open]);

  return (
    <div className="menu-button" ref={wrap}>
      <button ref={button} className={open ? 'on' : ''} title={title ?? label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {

          if (e.key === 'ArrowDown' && !open) {

            e.preventDefault(); setOpen(true);

          }

        }}>
        {icon}<span className="lbl">{label}</span><ChevronDown size={13} />
      </button>
      {open && (
        <div id={menuId} className="menu drop-menu" role="menu" aria-label={label} onKeyDown={(e) => menuKeyDown(e, () => close())}>
          {sections.filter((s) => s.length).map((items, i) => (
            <div key={i} className="menu-section">
              {items.map((it) => (
                <button key={it.label} role="menuitem" tabIndex={-1} disabled={it.disabled} onClick={() => {

                  close(); it.run();

                }}>
                  <span className="mi">{it.icon}</span>{it.label}{it.keys && <kbd>{it.keys}</kbd>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );

}
