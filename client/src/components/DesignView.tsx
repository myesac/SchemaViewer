// ----------------------------------------------------------------------------------
//  Name:    DesignView.tsx
//  Author:  Mark Casey
//
//  Purpose: Indented tree view of the schema with inline rename, drag-and-drop reordering,
//           keyboard navigation and the shared node context menu.
//
//  Exported API:
//   • Op                           → type
//   • DesignProps                  → interface
//   • ICON                         → constant
//   • canHaveProps                 → constant
//   • DesignView()                 → function
//   • RenameInput()                → function
//   • NodeMenu()                   → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ChevronRight, Plus, MoreHorizontal, ArrowUp, ArrowDown, Copy, Trash2, Pencil, Asterisk, Link2, Layers, Braces, Brackets, PackagePlus, ListTree, CornerDownRight,
  Search,
} from 'lucide-react';
import { encodePointer } from '../lib/json-paths';
import { COMBINATORS, facets, idOf, typeInfo, typesOf, isObj, type Seg, type TreeNode } from '../lib/schema-model';
import {
  addBranch, addDefinition, addPatternProperty, addProperty, addTupleItem, deleteNode, duplicateNode, extractToDefs, moveBefore, moveNode, renameKey,
  setItems, setRequired, wrapIn, type EditResult,
} from '../lib/schema-edits';
import type { Draft } from '../lib/drafts';
import { menuKeyDown } from '../lib/focus';

export type Op = (text: string, value: unknown) => string | EditResult | { error: string } | null;

export interface DesignProps {
  tree: TreeNode;
  draft: Draft;
  selectedId: string;
  onSelect(path: Seg[]): void;
  apply(op: Op): void;
  marks: Map<string, 'error' | 'warning'>;
  renaming: string | null;
  setRenaming(id: string | null): void;
  onGoToRef(ref: string): void;
  onUndo(): void;
  onRedo(): void;
  readOnly: boolean;
  usages: Map<string, number>;
}

export const ICON: Record<string, string> = {
  object: '{ }', array: '[ ]', string: 'Aa', number: '#', integer: '1', boolean: '✓', null: '∅', ref: '↗', combo: '⋔', any: '*', never: '⊘', multi: '|', const: '=',
};

//
// Whether a schema accepts properties (object type or untyped).
//
export const canHaveProps = (s: unknown) => s === true || (isObj(s) && !s.$ref && (typesOf(s).length === 0 || typesOf(s).includes('object')));
const canHaveItems = (s: unknown) => isObj(s) && !s.$ref && (typesOf(s).length === 0 || typesOf(s).includes('array'));

// Row windowing: above VIRTUAL_MIN rows only the rows on screen (plus OVERSCAN) are rendered.
// ROW_H and LIST_PAD must match .row height and .design top padding in styles.css.
const ROW_H = 28, LIST_PAD = 6, OVERSCAN = 20, VIRTUAL_MIN = 300;

export function DesignView(p: DesignProps) {

  const { tree, selectedId, onSelect, apply, draft, renaming, setRenaming, readOnly } = p;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState<{ x: number; y: number; node: TreeNode } | null>(null);
  const [drag, setDrag] = useState<{ node: TreeNode; over?: string } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [find, setFind] = useState('');
  const [port, setPort] = useState({ top: 0, h: 800 });
  const q = find.trim().toLowerCase();

  // While finding: the nodes that match (name, title or $ref) and their ancestors.
  const keep = useMemo(() => {

    if (!q) {

      return null;

    }

    const ids = new Set<string>();
    let count = 0;

    const matches = (n: TreeNode) => {

      const s = n.schema;
      const text = [n.key, isObj(s) && s.title, isObj(s) && s.$ref].filter((x) => typeof x === 'string').join(' ').toLowerCase();
      return text.includes(q);

    };

    const visit = (n: TreeNode): boolean => {

      let any = n.role !== 'root' && matches(n);
      count += any ? 1 : 0;

      for (const c of n.children) {

        any = visit(c) || any;

      }

      if (any) {

        ids.add(n.id);

      }

      return any;

    };

    visit(tree);
    return Object.assign(ids, { count });

  }, [tree, q]);

  const isOpen = (n: TreeNode, level: number) => (keep ? true : open[n.id] ?? level < 4);
  const rows = useMemo(() => {

    const out: { node: TreeNode; level: number; guides: boolean[] }[] = [];

    const visit = (n: TreeNode, level: number, guides: boolean[]) => {

      out.push({ node: n, level, guides });
      const kids = keep ? n.children.filter((c) => keep.has(c.id)) : n.children;

      if (kids.length && isOpen(n, level)) {

        kids.forEach((c, i) => visit(c, level + 1, [...guides, i < kids.length - 1]));

      }

    };

    visit(tree, 0, []);
    return out;

  }, [tree, open, keep]);

  const virtual = rows.length > VIRTUAL_MIN;

  // Track the list's height so the window covers the screen.
  useEffect(() => {

    const el = listRef.current!;
    const ro = new ResizeObserver(() => setPort((v) => ({ ...v, h: el.clientHeight })));
    ro.observe(el);
    return () => ro.disconnect();

  }, []);

  // Keep the selected row in view and make sure its ancestors are open.
  useEffect(() => {

    const list = listRef.current;
    const i = rows.findIndex((r) => r.node.id === selectedId);

    if (!list || i < 0) {

      return;

    }

    if (virtual) {

      const y = LIST_PAD + i * ROW_H;

      if (y < list.scrollTop) {

        list.scrollTop = y;

      } else if (y + ROW_H > list.scrollTop + list.clientHeight) {

        list.scrollTop = y + ROW_H - list.clientHeight;

      }

      return;

    }

    list.querySelector(`[data-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: 'nearest' });

  }, [selectedId, rows]);
  useEffect(() => {

    const path = JSON.parse(selectedId) as Seg[];
    setOpen((o) => {

      let changed = false; const next = { ...o };

      for (let i = 0; i < path.length; i++) {

        const id = idOf(path.slice(0, i));

        if (next[id] === false) {

          next[id] = true; changed = true;

        }

      }

      return changed ? next : o;

    });

  }, [selectedId]);

  const selIndex = rows.findIndex((r) => r.node.id === selectedId);
  const first = virtual ? Math.max(0, Math.floor((port.top - LIST_PAD) / ROW_H) - OVERSCAN) : 0;
  const last = virtual ? Math.min(rows.length, Math.ceil((port.top + port.h) / ROW_H) + OVERSCAN) : rows.length;
  const shown = first <= selIndex && selIndex < last;
  const sel = rows[selIndex]?.node;

  const onKey = (e: React.KeyboardEvent) => {

    if (renaming || !sel) {

      return;

    }

    const mod = e.ctrlKey || e.metaKey;

    const go = (i: number) => {

      const r = rows[Math.max(0, Math.min(rows.length - 1, i))];

      if (r) {

        onSelect(r.node.path);

      }

    };

    if (mod && e.key.toLowerCase() === 'z') {

      e.preventDefault(); e.shiftKey ? p.onRedo() : p.onUndo(); return;

    }

    if (mod && e.key.toLowerCase() === 'y') {

      e.preventDefault(); p.onRedo(); return;

    }

    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {

      e.preventDefault();

      if (!readOnly) {

        apply((t, v) => moveNode(t, v, sel, e.key === 'ArrowUp' ? -1 : 1));

      }

      return;

    }

    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); go(selIndex + 1); break;
      case 'ArrowUp': e.preventDefault(); go(selIndex - 1); break;
      case 'Home': e.preventDefault(); go(0); break;
      case 'End': e.preventDefault(); go(rows.length - 1); break;
      case 'ArrowRight':
        e.preventDefault();

        if (sel.children.length && !isOpen(sel, rows[selIndex].level)) {

          setOpen({ ...open, [sel.id]: true });

        } else if (sel.children.length) {

          go(selIndex + 1);

        }

        break;

      case 'ArrowLeft': {

        e.preventDefault();

        if (sel.children.length && isOpen(sel, rows[selIndex].level)) {

          setOpen({ ...open, [sel.id]: false });

        } else {

          const lvl = rows[selIndex].level;

          for (let i = selIndex - 1; i >= 0; i--) {

            if (rows[i].level < lvl) {

              go(i); break;

            }

          }

        }

        break;

      }

      case 'F2': e.preventDefault();

        if (sel.mapPath && !readOnly) {

          setRenaming(sel.id);

        }

        break;
      case 'Delete': e.preventDefault();

        if (!readOnly && sel.role !== 'root') {

          apply((t, v) => deleteNode(t, v, sel));

        }

        break;
      case 'Insert': e.preventDefault();

        if (!readOnly && canHaveProps(sel.schema)) {

          apply((t, v) => addProperty(t, v, sel.path));

        }

        break;

      case 'ContextMenu': {

        e.preventDefault(); const r = listRef.current?.querySelector(`[data-id="${CSS.escape(sel.id)}"]`)?.getBoundingClientRect();

        if (r) {

          setMenu({ x: r.left + 40, y: r.bottom, node: sel });

        }

        break;

      }
    }

    if (mod && e.key.toLowerCase() === 'd' && !readOnly) {

      e.preventDefault(); apply((t, v) => duplicateNode(t, v, sel));

    }

  };

  return (
    <div className="design-wrap">
      <label className="tree-find">
        <Search size={13} />
        <input placeholder="Find in schema (name, title, $ref)" value={find} aria-label="Find in schema"
          onChange={(e) => setFind(e.target.value)}
          onKeyDown={(e) => {

            if (e.key === 'Escape') {

              setFind('');

            } else if (e.key === 'Enter' || e.key === 'ArrowDown') {

              e.preventDefault();
              const first = rows.find((r) => r.level > 0 && keep?.has(r.node.id) && !r.node.children.some((c) => keep.has(c.id)));

              if (first) {

                onSelect(first.node.path);

              }

              listRef.current?.focus();

            }

          }} />
        {q && <span className="find-count" aria-live="polite">{keep?.count ?? 0} found</span>}
      </label>
      <div className="design" tabIndex={0} onKeyDown={onKey} ref={listRef}
        role="tree" aria-label="Schema structure" aria-activedescendant={selIndex >= 0 && shown ? `tn-${selIndex}` : undefined}
        onScroll={virtual ? (e) => setPort({ top: e.currentTarget.scrollTop, h: e.currentTarget.clientHeight }) : undefined}>
        {first > 0 && <div style={{ height: first * ROW_H }} aria-hidden />}
        {rows.slice(first, last).map(({ node, level, guides }, j) => (
          <Row key={node.id} domId={`tn-${first + j}`} node={node} level={level} guides={guides} p={p}
            selected={node.id === selectedId}
            open={isOpen(node, level)}
            toggle={() => setOpen({ ...open, [node.id]: !isOpen(node, level) })}
            onMenu={(x, y) => setMenu({ x, y, node })}
            drag={drag} setDrag={setDrag}
            onCommitRename={(name) => {

              setRenaming(null);

              if (name !== node.key) {

                apply((t, v) => renameKey(t, v, node, name));

              }

            }}
            renaming={renaming === node.id} />
        ))}
        {last < rows.length && <div style={{ height: (rows.length - last) * ROW_H }} aria-hidden />}
        {menu && <NodeMenu {...menu} p={p} draft={draft} close={() => {

          setMenu(null); listRef.current?.focus();

        }} />}
      </div>
    </div>
  );

}

function Row({ domId, node, level, guides, selected, open, toggle, onMenu, renaming, onCommitRename, p, drag, setDrag }: {
  domId: string; node: TreeNode; level: number; guides: boolean[]; selected: boolean; open: boolean; toggle(): void; onMenu(x: number, y: number): void;
  renaming: boolean; onCommitRename(name: string): void; p: DesignProps;
  drag: { node: TreeNode; over?: string } | null; setDrag(d: { node: TreeNode; over?: string } | null): void;
}) {

  const s = node.schema;
  const info = node.role === 'group' ? null : typeInfo(s);
  const mark = p.marks.get(node.id);
  const desc = isObj(s) && typeof s.description === 'string' ? s.description : undefined;
  const sameMap = (a?: Seg[], b?: Seg[]) => !!a && !!b && idOf(a) === idOf(b);
  const draggable = !p.readOnly && !!node.mapPath && !renaming;
  const dropOk = drag && drag.node.id !== node.id && sameMap(drag.node.mapPath, node.mapPath);

  const groupLabel = node.role === 'group' && COMBINATORS.includes(node.keyword as never)
    ? { oneOf: 'exactly one of', anyOf: 'any of', allOf: 'all of' }[node.keyword as 'oneOf'] : null;

  return (
    <div
      data-id={node.id}
      id={domId}
      role="treeitem"
      aria-level={level + 1}
      aria-selected={selected}
      aria-expanded={node.children.length ? open : undefined}
      className={`row role-${node.role} ${selected ? 'sel' : ''} ${drag?.over === node.id && dropOk ? 'drop-before' : ''}`}
      onClick={() => p.onSelect(node.path)}
      onDoubleClick={() => node.children.length ? toggle() : node.mapPath && !p.readOnly && p.setRenaming(node.id)}
      onContextMenu={(e) => {

        e.preventDefault(); p.onSelect(node.path); onMenu(e.clientX, e.clientY);

      }}
      draggable={draggable}
      onDragStart={(e) => {

        e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', node.id); setDrag({ node });

      }}
      onDragEnd={() => setDrag(null)}
      onDragOver={(e) => {

        if (dropOk) {

          e.preventDefault();

          if (drag.over !== node.id) {

            setDrag({ ...drag, over: node.id });

          }

        }

      }}
      onDrop={(e) => {

        e.preventDefault();

        if (dropOk) {

          const d = drag.node; p.apply((t, v) => moveBefore(t, v, d, node.key!));

        }

        setDrag(null);

      }}
    >
      <div className="indent">
        {guides.slice(1).map((g, i) => <span key={i} className={`guide ${g ? 'line' : ''}`} />)}
        {level > 0 && <span className="guide elbow" />}
      </div>
      <button className={`chev ${node.children.length ? '' : 'none'} ${open ? 'open' : ''}`} tabIndex={-1} aria-label={open ? 'Collapse' : 'Expand'}
        onClick={(e) => {

          e.stopPropagation(); toggle();

        }}><ChevronRight size={13} /></button>

      {info ? <span className={`tpill t-${info.kind}`} title={info.label}>{ICON[info.kind] ?? '*'}</span>
        : <span className="tpill t-group">{node.keyword?.includes('def') ? <Layers size={11} /> : <ListTree size={11} />}</span>}

      {renaming ? <RenameInput initial={node.key ?? ''} onDone={onCommitRename} onCancel={() => p.setRenaming(null)} />
        : <span className={`name ${node.role}`}>{node.label}</span>}
      {node.required && <Asterisk size={11} className="req" aria-label="required" />}

      {info && node.role !== 'root' && (
        info.kind === 'ref'
          ? <button className="reflink" onMouseDown={(e) => e.stopPropagation()} onClick={() => p.onGoToRef(String((s as { $ref: string }).$ref))} title="Go to definition"><Link2 size={11} />{info.label}</button>
          : <span className={`tlabel t-${info.kind}`}>{info.label}</span>
      )}
      {node.role === 'root' && info && <span className={`tlabel t-${info.kind}`}>{info.label}</span>}
      {groupLabel && <span className="muted-label">{groupLabel} · {node.children.length}</span>}
      {node.role === 'group' && !groupLabel && <span className="muted-label">{node.children.length}</span>}
      {node.role === 'def' && (() => {

        const n = p.usages.get('#' + encodePointer(node.path)) ?? 0; return <span className={`uses ${n ? '' : 'none'}`} title="References to this definition">{n ? `${n} use${n === 1 ? '' : 's'}` : 'unused'}</span>;

      })()}
      {facets(s).slice(0, 4).map((f) => <span key={f} className="facet">{f}</span>)}
      {desc && <span className="desc" title={desc}>{desc}</span>}
      <span className="row-fill" />
      {mark && <span className={`mark ${mark}`} title={mark === 'error' ? 'Has problems' : 'Has warnings'} />}
      {!p.readOnly && (
        <span className="row-actions">
          {canHaveProps(s) && node.role !== 'group' && (
            <button title="Add property (Insert)" onMouseDown={(e) => e.stopPropagation()} onClick={() => p.apply((t, v) => addProperty(t, v, node.path))}><Plus size={13} /></button>
          )}
          {node.role === 'group' && COMBINATORS.includes(node.keyword as never) && (
            <button title="Add option" onMouseDown={(e) => e.stopPropagation()} onClick={() => p.apply((t, v) => addBranch(t, v, node.path))}><Plus size={13} /></button>
          )}
          <button title="More actions" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => {

            p.onSelect(node.path); onMenu(e.clientX, e.clientY);

          }}><MoreHorizontal size={13} /></button>
        </span>
      )}
    </div>
  );

}

export function RenameInput({ initial, onDone, onCancel }: { initial: string; onDone(v: string): void; onCancel(): void }) {

  const [v, setV] = useState(initial);
  const done = useRef(false);
  return (
    <input className="rename" autoFocus value={v} spellCheck={false}
      onFocus={(e) => e.target.select()}
      onMouseDown={(e) => e.stopPropagation()}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {

        e.stopPropagation();

        if (e.key === 'Enter') {

          done.current = true; onDone(v.trim());

        }

        if (e.key === 'Escape') {

          done.current = true; onCancel();

        }

      }}
      onBlur={() => {

        if (!done.current) {

          onDone(v.trim());

        }

      }} />
  );

}

interface MenuItem { label: string; icon?: ReactNode; keys?: string; run(): void; danger?: boolean; disabled?: boolean }

export function NodeMenu({ x, y, node, p, draft, close }: { x: number; y: number; node: TreeNode; p: DesignProps; draft: Draft; close(): void }) {

  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  useEffect(() => {

    const r = ref.current!.getBoundingClientRect();
    setPos({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.min(y, window.innerHeight - r.height - 8) });
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('mousedown', off); window.addEventListener('keydown', esc);
    ref.current!.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();

    return () => {

      window.removeEventListener('mousedown', off); window.removeEventListener('keydown', esc);

    };

  }, []);

  const s = node.schema;

  const a = (op: Op) => () => {

    p.apply(op); close();

  };

  const sections: MenuItem[][] = [];
  const add: MenuItem[] = [];

  if (canHaveProps(s) && node.role !== 'group') {

    add.push({ label: 'Add property', icon: <Plus size={14} />, keys: 'Ins', run: a((t, v) => addProperty(t, v, node.path)) });
    add.push({ label: 'Add pattern property', icon: <Braces size={14} />, run: a((t, v) => addPatternProperty(t, v, node.path)) });

  }

  if (canHaveItems(s)) {

    if (!isObj(s) || !('items' in s)) {

      add.push({ label: 'Add items schema', icon: <Brackets size={14} />, run: a((t, v) => setItems(t, v, node.path)) });

    }

    add.push({ label: 'Add tuple item', icon: <Brackets size={14} />, run: a((t, v) => addTupleItem(t, v, node.path, draft)) });

  }

  if (node.role === 'group' && COMBINATORS.includes(node.keyword as never)) {

    add.push({ label: 'Add option', icon: <Plus size={14} />, run: a((t, v) => addBranch(t, v, node.path)) });

  }

  if (node.role === 'branch' && node.arrayPath) {

    add.push({ label: 'Add another option', icon: <Plus size={14} />, run: a((t, v) => addBranch(t, v, node.arrayPath!)) });

  }

  if (node.role === 'root' || (node.role === 'group' && node.keyword?.includes('def'))) {

    add.push({ label: 'Add definition', icon: <PackagePlus size={14} />, run: a((t, v) => addDefinition(t, v, draft)) });

  }

  sections.push(add);

  if (node.role !== 'group') {

    sections.push(COMBINATORS.map((c) => ({ label: `Wrap in ${c}`, icon: <CornerDownRight size={14} />, run: a((t, v) => wrapIn(t, v, node.path, c)) })));
    const ref = isObj(s) && typeof s.$ref === 'string' ? s.$ref : null;
    const more: MenuItem[] = [];

    if (ref) {

      more.push({ label: 'Go to definition', icon: <Link2 size={14} />, run: () => {

        p.onGoToRef(ref); close();

      } });

    }

    if (node.role !== 'root' && node.role !== 'def' && !ref) {

      more.push({ label: 'Extract to definition', icon: <PackagePlus size={14} />, run: a((t, v) => extractToDefs(t, v, node.path, node.key ?? 'extracted', draft)) });

    }

    if (node.role === 'property') {

      more.push({ label: node.required ? 'Make optional' : 'Make required', icon: <Asterisk size={14} />, run: a((t, v) => setRequired(t, v, node, !node.required)) });

    }

    sections.push(more);

  }

  const edit: MenuItem[] = [];

  if (node.mapPath) {

    edit.push({ label: 'Rename', icon: <Pencil size={14} />, keys: 'F2', run: () => {

      p.setRenaming(node.id); close();

    } });

  }

  if (node.mapPath || node.arrayPath) {

    edit.push({ label: 'Duplicate', icon: <Copy size={14} />, keys: 'Ctrl+D', run: a((t, v) => duplicateNode(t, v, node)) });
    edit.push({ label: 'Move up', icon: <ArrowUp size={14} />, keys: 'Alt+↑', run: a((t, v) => moveNode(t, v, node, -1)) });
    edit.push({ label: 'Move down', icon: <ArrowDown size={14} />, keys: 'Alt+↓', run: a((t, v) => moveNode(t, v, node, 1)) });

  }

  if (node.role !== 'root') {

    edit.push({ label: 'Delete', icon: <Trash2 size={14} />, keys: 'Del', danger: true, run: a((t, v) => deleteNode(t, v, node)) });

  }

  sections.push(edit);

  return (
    <div className="menu" ref={ref} style={{ left: pos.x, top: pos.y }} role="menu" aria-label={`Actions for ${node.key ?? 'root'}`} onKeyDown={(e) => menuKeyDown(e, close)}>
      {sections.filter((x) => x.length).map((items, i) => (
        <div key={i} className="menu-section">
          {items.map((it) => (
            <button key={it.label} role="menuitem" tabIndex={-1} className={it.danger ? 'danger' : ''} disabled={it.disabled} onClick={it.run}>
              <span className="mi">{it.icon}</span>{it.label}{it.keys && <kbd>{it.keys}</kbd>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );

}
