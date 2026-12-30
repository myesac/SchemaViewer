// ----------------------------------------------------------------------------------
//  Name:    focus.ts
//  Author:  Mark Casey
//
//  Purpose: Keyboard focus helpers for dialogs and menus: keep Tab inside a dialog,
//           give focus back when it closes, and move through menu items with arrows.
//
//  Exported API:
//   • useFocusTrap()               → hook
//   • useEscape()                  → hook
//   • menuKeyDown()                → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusables = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);

// ── Dialogs ────────────────────────────────────────────────
//
// Moves focus into the element when it mounts (unless something inside already has it),
// keeps Tab and Shift+Tab inside it, and restores the previous focus on unmount.
//
export function useFocusTrap(ref: RefObject<HTMLElement | null>): void {

  useEffect(() => {

    const root = ref.current;

    if (!root) {

      return;

    }

    const previous = document.activeElement as HTMLElement | null;

    if (!root.contains(document.activeElement)) {

      (root.querySelector<HTMLElement>('[autofocus]') ?? focusables(root)[0] ?? root).focus();

    }

    const onKey = (e: globalThis.KeyboardEvent) => {

      if (e.key !== 'Tab') {

        return;

      }

      const items = focusables(root);

      if (!items.length) {

        e.preventDefault(); return;

      }

      const first = items[0], last = items[items.length - 1];

      if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {

        e.preventDefault(); last.focus();

      } else if (!e.shiftKey && document.activeElement === last) {

        e.preventDefault(); first.focus();

      }

    };

    root.addEventListener('keydown', onKey);

    return () => {

      root.removeEventListener('keydown', onKey);

      if (previous && document.contains(previous)) {

        previous.focus();

      }

    };

  }, [ref]);

}

// The open dialogs, innermost last.
const open: object[] = [];

//
// Calls onClose on Escape, but only for the dialog on top when several are open.
//
export function useEscape(onClose: () => void): void {

  const latest = useRef(onClose);
  latest.current = onClose;

  useEffect(() => {

    const me = {};
    open.push(me);
    const k = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && open[open.length - 1] === me && latest.current();
    window.addEventListener('keydown', k);

    return () => {

      open.splice(open.indexOf(me), 1);
      window.removeEventListener('keydown', k);

    };

  }, []);

}

// ── Menus ──────────────────────────────────────────────────
//
// Arrow Up/Down, Home and End move between the menu's enabled items (wrapping round);
// Tab closes it.
//
export function menuKeyDown(e: KeyboardEvent<HTMLElement>, close: () => void): void {

  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])')];
  const at = items.indexOf(document.activeElement as HTMLElement);

  const move = (i: number) => {

    e.preventDefault(); items[(i + items.length) % items.length]?.focus();

  };

  switch (e.key) {
    case 'ArrowDown': move(at + 1); break;
    case 'ArrowUp': move(at < 0 ? -1 : at - 1); break;
    case 'Home': move(0); break;
    case 'End': move(-1); break;
    case 'Tab': e.preventDefault(); close(); break;
  }

}
