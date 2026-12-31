// ----------------------------------------------------------------------------------
//  Name:    Splitter.tsx
//  Author:  Mark Casey
//
//  Purpose: Divider used to resize panes, with the mouse or the arrow keys.
//
//  Exported API:
//   • Splitter()                   → function
// ----------------------------------------------------------------------------------

// Pixels moved by one press of an arrow key.
const STEP = 24;

//
// Reports where the divider should be (clientX for 'h', clientY for 'v').
// @param share - the part of the space the resized panel has now, from 0 to 1
//
export function Splitter({ dir, label, share, onDrag }: { dir: 'h' | 'v'; label: string; share: number; onDrag(pos: number): void }) {

  const start = (e: React.PointerEvent) => {

    const move = (ev: PointerEvent) => onDrag(dir === 'h' ? ev.clientX : ev.clientY);

    const up = () => {

      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('resizing', dir);

    };

    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    document.body.classList.add('resizing', dir);
    e.preventDefault();

  };

  const key = (e: React.KeyboardEvent) => {

    const by = { [dir === 'h' ? 'ArrowLeft' : 'ArrowUp']: -STEP, [dir === 'h' ? 'ArrowRight' : 'ArrowDown']: STEP }[e.key];

    if (by) {

      const r = e.currentTarget.getBoundingClientRect();
      e.preventDefault(); onDrag((dir === 'h' ? r.left : r.top) + by);

    }

  };

  return <div className={`splitter ${dir}`} role="separator" tabIndex={0} aria-orientation={dir === 'h' ? 'vertical' : 'horizontal'} aria-label={label}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-valuetext={`${Math.round(share * 100)}%`} title="Drag, or use the arrow keys" onPointerDown={start} onKeyDown={key} />;

}
