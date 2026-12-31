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
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { menuKeyDown } from '../lib/focus';

// ── Types ──────────────────────────────────────────────────
export interface MenuItem {
  label:     string;
  icon?:     ReactNode;
  keys?:     string;
  disabled?: boolean;
  checked?:  boolean;               // set for something that is on or off
  danger?:   boolean;
  run(): void;
}

interface Props {
  label:     string;
  icon:      ReactNode;
  sections:  MenuItem[][];
  title?:    string;
  compact?:  boolean;               // only the icon, for panel headers
  quiet?:    boolean;               // small and without a frame
  disabled?: boolean;
}

// ── Component ──────────────────────────────────────────────
export function MenuButton({ label, icon, sections, title, compact, quiet, disabled }: Props) {

  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const menuId = useId();

  const close = (refocus = true) => {

    setOpen(false);

    if (refocus) {

      button.current?.focus();

    }

  };

  // Placed against the window, because the toolbar scrolls sideways and would clip the menu.
  useLayoutEffect(() => {

    if (open && button.current && menu.current) {

      // Above the button when there is more room there than it needs below.
      const r = button.current.getBoundingClientRect(), height = menu.current.scrollHeight + 2;
      const below = window.innerHeight - r.bottom - 12, up = height > below && r.top - 12 > below;
      setPos({ top: up ? Math.max(8, r.top - 4 - height) : r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - menu.current.offsetWidth - 8)) });

    }

  }, [open]);

  useEffect(() => {

    if (!open) {

      return;

    }

    wrap.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')?.focus();
    const outside = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && close(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const moved = () => close(false);
    const scrolled = (e: Event) => (e.target as Node).contains(wrap.current) && close(false);
    window.addEventListener('mousedown', outside); window.addEventListener('keydown', esc);
    window.addEventListener('resize', moved); window.addEventListener('scroll', scrolled, true);

    return () => {

      window.removeEventListener('mousedown', outside); window.removeEventListener('keydown', esc);
      window.removeEventListener('resize', moved); window.removeEventListener('scroll', scrolled, true);

    };

  }, [open]);

  return (
    <div className="menu-button" ref={wrap}>
      <button ref={button} className={`${open ? 'on' : ''} ${compact || quiet ? 'ghost' : ''} ${quiet ? 'small' : ''}`} disabled={disabled} title={title ?? label} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {

          if (e.key === 'ArrowDown' && !open) {

            e.preventDefault(); setOpen(true);

          }

        }}>
        {icon}{!compact && <><span className="lbl">{label}</span><ChevronDown size={13} /></>}
      </button>
      {open && (
        <div ref={menu} id={menuId} className="menu drop-menu" style={{ ...pos, maxHeight: `calc(100vh - ${pos.top + 8}px)` }} role="menu" aria-label={label}
          onKeyDown={(e) => menuKeyDown(e, () => close())}>
          {sections.filter((s) => s.length).map((items, i) => (
            <div key={i} className="menu-section">
              {items.map((it) => (
                <button key={it.label} role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={it.checked} tabIndex={-1} disabled={it.disabled} onClick={() => {

                  close(); it.run();

                }}>
                  <span className="mi">{it.checked ? <Check size={14} /> : it.icon}</span>{it.label}{it.keys && <kbd>{it.keys}</kbd>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );

}
