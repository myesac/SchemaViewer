// ----------------------------------------------------------------------------------
//  Name:    Splitter.tsx
//  Author:  Mark Casey
//
//  Purpose: Draggable divider used to resize panes.
//
//  Exported API:
//   • Splitter()                   → function
// ----------------------------------------------------------------------------------

//
// A draggable divider. Reports the pointer position (clientX for 'h', clientY for 'v').
//
export function Splitter({ dir, onDrag }: { dir: 'h' | 'v'; onDrag(pos: number): void }) {

  const start = (e: React.PointerEvent) => {

    const move = (ev: PointerEvent) => onDrag(dir === 'h' ? ev.clientX : ev.clientY);

    const up = () => {

      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('resizing', dir);

    };

    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    document.body.classList.add('resizing', dir);
    e.preventDefault();

  };

  return <div className={`splitter ${dir}`} onPointerDown={start} />;

}
