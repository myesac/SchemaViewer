// ----------------------------------------------------------------------------------
//  Name:    DiagramView.tsx
//  Author:  Mark Casey
//
//  Purpose: Boxes-and-arrows diagram of the schema with pan/zoom, collapsible nodes,
//           $ref arrows and a focus mode; shares selection and editing with the tree view.
//
//  Exported API:
//   • DiagramView()                → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Asterisk, ChevronsDownUp, Focus, ChevronsUpDown, Link2, ListTree, Layers, Maximize, Minus, Plus, Waypoints } from 'lucide-react';
import { COMBINATORS, facets, idOf, isObj, typeInfo, type Seg, type TreeNode } from '../lib/schema-model';
import { renameKey } from '../lib/schema-edits';
import { encodePointer, decodePointer } from '../lib/json-paths';
import { editKey, openAbove, useOpenNodes } from '../hooks/use-tree-nodes';
import { ICON, NodeMenu, RenameInput, type DesignProps } from './DesignView';

// Layout constants (px, unscaled).
const H = 46, GROUP_H = 30, VGAP = 14, HGAP = 64, PAD = 40;

// Culling: above CULL_MIN boxes only those near the viewport are rendered.
const CULL_MIN = 150, CULL_MARGIN = 200;
const FIRST_BOXES = 40;         // a large schema opens with fewer levels, to stay near this many boxes
const READABLE = 0.85;          // the smallest zoom to open at

// Whether path a is a prefix of path b (an ancestor of, or the same node as, b).
const isPrefix = (a: Seg[], b: Seg[]) => a.length <= b.length && a.every((seg, i) => seg === b[i]);

// How many levels to open at first: three, or fewer when that gives too many boxes.
function firstLevels(tree: TreeNode): number {

  let row = [tree], boxes = 1, levels = 0;

  while (levels < 3) {

    row = row.flatMap((n) => n.children);
    boxes += row.length;

    if (levels && boxes > FIRST_BOXES) {

      break;

    }

    levels++;

  }

  return levels;

}

interface LNode { node: TreeNode; x: number; y: number; w: number; h: number; depth: number; kids: LNode[]; hidden: number; parent?: LNode }

let ctx: CanvasRenderingContext2D | null = null;

function textW(s: string, font: string) {

  ctx ??= document.createElement('canvas').getContext('2d');

  if (!ctx) {

    return s.length * 7.5;

  }

  ctx.font = font;
  return ctx.measureText(s).width;

}

function boxWidth(n: TreeNode): number {

  if (n.role === 'group') {

    return Math.max(92, textW(n.label, '600 12px Inter, Segoe UI, sans-serif') + 64);

  }

  const info = typeInfo(n.schema);
  const top = 52 + textW(n.label, '600 13px Inter, Segoe UI, sans-serif') + (n.required ? 14 : 0) + (n.role === 'def' ? 58 : 0);
  const bottom = 12 + textW([info.label, ...facets(n.schema).slice(0, 2)].join('   '), '11.5px JetBrains Mono, Consolas, monospace');
  return Math.min(300, Math.max(140, top + 14, bottom + 14));

}

function layout(root: TreeNode, isOpen: (n: TreeNode, depth: number) => boolean, keep: (n: TreeNode) => boolean = () => true) {

  const colW: number[] = [];
  const all: LNode[] = [];

  const build = (n: TreeNode, depth: number, parent?: LNode): LNode => {

    const l: LNode = { node: n, x: 0, y: 0, w: boxWidth(n), h: n.role === 'group' ? GROUP_H : H, depth, kids: [], hidden: 0, parent };
    colW[depth] = Math.max(colW[depth] ?? 0, l.w);
    all.push(l);

    if (n.children.length) {

      if (isOpen(n, depth)) {

        l.kids = n.children.filter(keep).map((c) => build(c, depth + 1, l));

      } else {

        l.hidden = n.children.length;

      }

    }

    return l;

  };

  const root_ = build(root, 0);
  const colX: number[] = [];
  colW.forEach((_, i) => (colX[i] = i === 0 ? PAD : colX[i - 1] + colW[i - 1] + HGAP));
  let cursor = PAD;

  const place = (l: LNode) => {

    l.x = colX[l.depth];

    if (!l.kids.length) {

      l.y = cursor; cursor += l.h + VGAP; return;

    }

    l.kids.forEach(place);
    const first = l.kids[0], last = l.kids[l.kids.length - 1];
    l.y = (first.y + first.h / 2 + last.y + last.h / 2) / 2 - l.h / 2;

  };

  place(root_);
  const width = Math.max(...all.map((l) => l.x + l.w)) + PAD;
  const height = Math.max(...all.map((l) => l.y + l.h)) + PAD;
  return { all, root: root_, width, height };

}

const curve = (x1: number, y1: number, x2: number, y2: number) => {

  const dx = Math.max(24, Math.abs(x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

};

export function DiagramView(p: DesignProps) {

  const { tree, selectedId, onSelect, apply, draft, renaming, setRenaming } = p;
  const [open, setOpen] = useOpenNodes(selectedId);
  const [levels] = useState(() => firstLevels(tree));
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [showRefs, setShowRefs] = useState(true);
  const [menu, setMenu] = useState<{ x: number; y: number; node: TreeNode } | null>(null);
  const [focus, setFocus] = useState<Seg[] | null>(null);
  const [size, setSize] = useState({ w: 1200, h: 800 });
  const host = useRef<HTMLDivElement>(null);
  const fitted = useRef(false);

  // Focus mode shows only the focused node's ancestors and its own subtree.
  const isOpen = useCallback((n: TreeNode, depth: number) => open[n.id] ?? (focus ? true : depth < levels), [open, focus, levels]);
  const L = useMemo(() => layout(tree, isOpen, focus ? (n) => isPrefix(n.path, focus) || isPrefix(focus, n.path) : undefined), [tree, isOpen, focus]);
  const byId = useMemo(() => new Map(L.all.map((l) => [l.node.id, l])), [L]);
  const sel = byId.get(selectedId);

  const fit = () => {

    const r = host.current?.getBoundingClientRect();

    if (!r) {

      return;

    }

    const k = Math.min(1, Math.max(0.2, Math.min(r.width / L.width, r.height / L.height)));
    setView({ k, x: (r.width - L.width * k) / 2, y: Math.max(0, (r.height - L.height * k) / 2) });

  };

  //
  // Opens at a size that can be read. When all of it does not fit, it starts at the selected box,
  // with more room to its right, where the boxes inside it are.
  //
  const openView = () => {

    const r = host.current?.getBoundingClientRect();
    const at = sel ?? L.root;

    if (!r) {

      return;

    }

    if (Math.min(r.width / L.width, r.height / L.height) >= READABLE) {

      fit(); return;

    }

    const k = READABLE;
    setView({ k, x: Math.min(0, r.width / 4 - at.x * k), y: L.height * k <= r.height ? (r.height - L.height * k) / 2 : Math.min(0, r.height / 2 - (at.y + at.h / 2) * k) });

  };

  // Track the host size for culling.
  useEffect(() => {

    const el = host.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();

  }, []);

  // Leave focus mode if the focused node is deleted; place the view again when focus changes.
  useEffect(() => {

    if (focus && !byId.has(idOf(focus))) {

      setFocus(null);

    }

  }, [byId, focus]);

  // A selection made outside the focused branch (from the tree or a $ref) moves the focus.
  useEffect(() => {

    const path = JSON.parse(selectedId) as Seg[];

    if (focus && path.length && !isPrefix(focus, path) && !isPrefix(path, focus)) {

      setFocus(path);

    }

  }, [selectedId, focus]);
  useEffect(() => {

    fitted.current = false;

  }, [focus]);

  const toggleFocus = () => {

    const path = JSON.parse(selectedId) as Seg[];
    setFocus(focus || !path.length ? null : path);
    setOpen(openAbove(selectedId));

  };

  useLayoutEffect(() => {

    if (!fitted.current && host.current?.clientWidth) {

      fitted.current = true; openView();

    }

  });

  // Keep the selected box in view. Only a new selection or place counts, so panning away from it is possible.
  const { x: selX, y: selY, w: selW, h: selH } = sel ?? {};
  useEffect(() => {

    const r = host.current?.getBoundingClientRect();

    if (selX === undefined || selY === undefined || selW === undefined || selH === undefined || !r) {

      return;

    }

    setView((v) => {

      const x = selX * v.k + v.x, y = selY * v.k + v.y;
      const inside = x >= 0 && y >= 0 && x + selW * v.k <= r.width && y + selH * v.k <= r.height;
      return inside ? v : { ...v, x: r.width / 2 - (selX + selW / 2) * v.k, y: r.height / 2 - (selY + selH / 2) * v.k };

    });

  }, [selectedId, selX, selY, selW, selH]);

  // Wheel: scroll pans, Ctrl+wheel zooms around the pointer.
  useEffect(() => {

    const el = host.current!;

    const onWheel = (e: WheelEvent) => {

      e.preventDefault();

      if (e.ctrlKey || e.metaKey) {

        const r = el.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
        setView((v) => {

          const k = Math.min(2.5, Math.max(0.15, v.k * Math.exp(-e.deltaY * 0.0015)));
          return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k };

        });

      } else {

        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));

      }

    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);

  }, []);

  const startPan = (e: React.PointerEvent) => {

    if (e.button !== 0 || (e.target as HTMLElement).closest('.dnode, .dgtool, .dfocus')) {

      return;

    }

    const sx = e.clientX, sy = e.clientY, start = view;
    const move = (ev: PointerEvent) => setView({ ...start, x: start.x + ev.clientX - sx, y: start.y + ev.clientY - sy });

    const up = () => {

      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); host.current?.classList.remove('panning');

    };

    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    host.current?.classList.add('panning');

  };

  const zoom = (f: number) => {

    const r = host.current!.getBoundingClientRect(), mx = r.width / 2, my = r.height / 2;
    setView((v) => {

      const k = Math.min(2.5, Math.max(0.15, v.k * f)); return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k };

    });

  };

  const setAll = (on: boolean) => {

    const all: Record<string, boolean> = {};

    const walk = (n: TreeNode) => {

      if (n.children.length) {

        all[n.id] = on;

      }

      n.children.forEach(walk);

    };

    walk(tree);
    all[tree.id] = true; // the root always stays open
    setOpen(all);

  };

  const onKey = (e: React.KeyboardEvent) => {

    if (renaming || !sel) {

      return;

    }

    const n = sel.node, mod = e.ctrlKey || e.metaKey;
    const siblings = sel.parent?.kids ?? [sel], i = siblings.indexOf(sel);

    if (editKey(e, n, p)) {

      return;

    }

    if (e.key === 'Escape' && focus) {

      e.preventDefault(); setFocus(null); return;

    }

    if (e.key.toLowerCase() === 'f' && !mod && !e.altKey) {

      e.preventDefault(); toggleFocus(); return;

    }

    switch (e.key) {
      case 'ArrowLeft': e.preventDefault();

        if (sel.parent) {

          onSelect(sel.parent.node.path);

        }

        break;
      case 'ArrowRight': e.preventDefault();

        if (sel.kids.length) {

          onSelect(sel.kids[0].node.path);

        } else if (sel.hidden) {

          setOpen({ ...open, [n.id]: true });

        }

        break;
      case 'ArrowUp': e.preventDefault();

        if (i > 0) {

          onSelect(siblings[i - 1].node.path);

        }

        break;
      case 'ArrowDown': e.preventDefault();

        if (i < siblings.length - 1) {

          onSelect(siblings[i + 1].node.path);

        }

        break;
      case ' ': e.preventDefault();

        if (n.children.length) {

          setOpen({ ...open, [n.id]: !isOpen(n, sel.depth) });

        }

        break;
    }

  };

  // Visible area in canvas coordinates, widened by CULL_MARGIN.
  const cull = L.all.length > CULL_MIN;
  const vx0 = -view.x / view.k - CULL_MARGIN, vy0 = -view.y / view.k - CULL_MARGIN;
  const vx1 = (size.w - view.x) / view.k + CULL_MARGIN, vy1 = (size.h - view.y) / view.k + CULL_MARGIN;
  const inView = (x0: number, y0: number, x1: number, y1: number) => !cull || (x1 >= vx0 && x0 <= vx1 && y1 >= vy0 && y0 <= vy1);
  const boxIn = (l: LNode) => l.node.id === selectedId || l.node.id === renaming || inView(l.x, l.y, l.x + l.w, l.y + l.h);
  const spanIn = (a: LNode, b: LNode) => inView(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x + a.w, b.x + b.w), Math.max(a.y + a.h, b.y + b.h));

  // Reference arrows: from a $ref box to its target definition (when both are laid out).
  const refEdges = showRefs ? L.all.flatMap((l) => {

    const s = l.node.schema;
    const ref = isObj(s) && typeof s.$ref === 'string' && s.$ref.startsWith('#/') ? s.$ref : null;

    if (!ref) {

      return [];

    }

    const target = findTarget(byId, decodePointer(ref));
    return target && spanIn(l, target) ? [{ from: l, to: target }] : [];

  }) : [];

  return (
    <div className="diagram" ref={host} tabIndex={0} role="group" aria-label="Schema diagram" onKeyDown={onKey} onPointerDown={startPan}>
      <div className="dcanvas" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, width: L.width, height: L.height }}>
        <svg className="dedges" width={L.width} height={L.height}>
          <defs>
            <marker id="arrow-ref" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--t-ref)" />
            </marker>
          </defs>
          {L.all.map((l) => l.kids.filter((c) => spanIn(l, c)).map((c) => (
            <path key={c.node.id} d={curve(l.x + l.w, l.y + l.h / 2, c.x, c.y + c.h / 2)} className={`edge ${c.node.id === selectedId || l.node.id === selectedId ? 'hl' : ''}`} />
          )))}
          {refEdges.map(({ from, to }) => {

            const active = from.node.id === selectedId || to.node.id === selectedId;
            const x1 = from.x + from.w, y1 = from.y + from.h / 2, x2 = to.x, y2 = to.y + to.h / 2;
            const d = x2 > x1 + 20 ? curve(x1, y1, x2, y2)
              : `M ${x1} ${y1} C ${x1 + 80} ${y1}, ${x2 - 80} ${y2}, ${x2} ${y2}`;
            return <path key={`r${from.node.id}`} d={d} className={`refedge ${active ? 'hl' : ''}`} markerEnd="url(#arrow-ref)" />;

          })}
        </svg>
        {L.all.filter(boxIn).map((l) => (
          <Box key={l.node.id} l={l} p={p} selected={l.node.id === selectedId} open={isOpen(l.node, l.depth)}
            toggle={() => setOpen({ ...open, [l.node.id]: !isOpen(l.node, l.depth) })}
            onMenu={(x, y) => setMenu({ x, y, node: l.node })}
            renaming={renaming === l.node.id}
            onCommitRename={(name) => {

              setRenaming(null);

              if (name !== l.node.key) {

                apply((t, v) => renameKey(t, v, l.node, name));

              }

            }} />
        ))}
      </div>
      {focus && (
        <div className="dfocus" role="status">
          Focused on <b>{byId.get(idOf(focus))?.node.label ?? ''}</b>
          <button onClick={() => setFocus(null)} title="Show the whole schema (Esc)">Show all</button>
        </div>
      )}
      <div className="dgtool">
        <button className="icon" onClick={() => zoom(1 / 1.2)} title="Zoom out (Ctrl+wheel)"><Minus size={14} /></button>
        <button className="zoomlabel" onClick={() => setView((v) => ({ ...v, k: 1 }))} title="Reset to 100%">{Math.round(view.k * 100)}%</button>
        <button className="icon" onClick={() => zoom(1.2)} title="Zoom in"><Plus size={14} /></button>
        <span className="dsep" />
        <button className="icon" onClick={fit} title="Fit to view"><Maximize size={14} /></button>
        <button className="icon" onClick={() => setAll(true)} title="Expand all"><ChevronsUpDown size={14} /></button>
        <button className="icon" onClick={() => setAll(false)} title="Collapse all"><ChevronsDownUp size={14} /></button>
        <button className={`icon ${focus ? 'on' : ''}`} onClick={toggleFocus} title={focus ? 'Leave focus mode (F)' : 'Focus on the selected node (F)'} aria-pressed={!!focus}><Focus size={14} /></button>
        <button className={`icon ${showRefs ? 'on' : ''}`} onClick={() => setShowRefs(!showRefs)} title="Show $ref arrows"><Waypoints size={14} /></button>
      </div>
      {menu && <NodeMenu {...menu} p={p} draft={draft} close={() => setMenu(null)} />}
    </div>
  );

}

function findTarget(byId: Map<string, LNode>, segs: string[]): LNode | undefined {

  // Try numeric interpretations for array segments.
  const typed: Seg[] = segs.map((s) => (/^\d+$/.test(s) ? Number(s) : s));
  return byId.get(idOf(segs)) ?? byId.get(idOf(typed));

}

function Box({ l, p, selected, open, toggle, onMenu, renaming, onCommitRename }: {
  l: LNode; p: DesignProps; selected: boolean; open: boolean; toggle(): void; onMenu(x: number, y: number): void; renaming: boolean; onCommitRename(n: string): void;
}) {

  const n = l.node, s = n.schema;
  const mark = p.marks.get(n.id);
  const style = { left: l.x, top: l.y, width: l.w, height: l.h };
  const common = {
    'data-id': n.id,
    onClick: () => p.onSelect(n.path),
    onDoubleClick: () => (n.children.length ? toggle() : n.mapPath && !p.readOnly && p.setRenaming(n.id)),
    onContextMenu: (e: React.MouseEvent) => {

      e.preventDefault(); p.onSelect(n.path); onMenu(e.clientX, e.clientY);

    },
  };
  const expander = n.children.length > 0 && (
    <button className={`dexp ${open ? 'open' : ''}`} onClick={(e) => {

      e.stopPropagation(); toggle();

    }} title={open ? 'Collapse' : `Expand ${n.children.length}`}>
      {open ? '−' : n.children.length}
    </button>
  );

  if (n.role === 'group') {

    const comb = COMBINATORS.includes(n.keyword as never);
    return (
      <div className={`dnode dgroup ${selected ? 'sel' : ''} ${comb ? 'comb' : ''}`} style={style} {...common}>
        {n.keyword?.includes('def') ? <Layers size={12} /> : <ListTree size={12} />}
        <span>{n.label}</span><span className="dcount">{n.children.length}</span>
        {expander}
      </div>
    );

  }

  const info = typeInfo(s);
  const ref = isObj(s) && typeof s.$ref === 'string' ? s.$ref : null;
  const uses = n.role === 'def' ? p.usages.get('#' + encodePointer(n.path)) ?? 0 : null;
  return (
    <div className={`dnode t-${info.kind} role-${n.role} ${selected ? 'sel' : ''} ${ref ? 'isref' : ''}`} style={style} {...common}>
      <div className="dtop">
        <span className={`tpill t-${info.kind}`}>{ICON[info.kind] ?? '*'}</span>
        {renaming ? <RenameInput initial={n.key ?? ''} onDone={onCommitRename} onCancel={() => p.setRenaming(null)} />
          : <span className={`dname ${n.role}`}>{n.label}</span>}
        {n.required && <Asterisk size={11} className="req" />}
        {uses !== null && <span className={`uses ${uses ? '' : 'none'}`}>{uses ? `${uses}×` : 'unused'}</span>}
        {mark && <span className={`mark ${mark}`} />}
      </div>
      <div className="dbottom">
        {ref
          ? <button className="reflink" onClick={(e) => {

            e.stopPropagation(); p.onGoToRef(ref);

          }}><Link2 size={10} />{info.label}</button>
          : <span className={`tlabel t-${info.kind}`}>{info.label}</span>}
        {facets(s).slice(0, 2).map((f) => <span key={f} className="dfacet">{f}</span>)}
      </div>
      {expander}
    </div>
  );

}
