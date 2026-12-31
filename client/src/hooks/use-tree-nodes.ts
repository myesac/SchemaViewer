// ----------------------------------------------------------------------------------
//  Name:    use-tree-nodes.ts
//  Author:  Mark Casey
//
//  Purpose: What the tree and the diagram share: which nodes are open, and the keys that
//           edit the selected node.
//
//  Exported API:
//   • openAbove()                  → Record<string, boolean>
//   • useOpenNodes()               → [Record<string, boolean>, setter]
//   • editKey()                    → boolean
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useState, type KeyboardEvent } from 'react';
import type { DesignProps } from '../components/DesignView';
import { addProperty, deleteNode, duplicateNode, moveNode } from '../lib/schema-edits';
import { canHaveProps, idOf, type Seg, type TreeNode } from '../lib/schema-model';

//
// The nodes above this one, as open.
//
export function openAbove(id: string): Record<string, boolean> {

  const path = JSON.parse(id) as Seg[];
  return Object.fromEntries(path.map((_, i) => [idOf(path.slice(0, i)), true]));

}

//
// Nodes the user opened or closed, by id. The ancestors of the selection are kept open, so it
// is always visible.
//
export function useOpenNodes(selectedId: string) {

  const [open, setOpen] = useState(() => openAbove(selectedId));

  useEffect(() => {

    const above = openAbove(selectedId);
    setOpen((o) => (Object.keys(above).some((id) => !o[id]) ? { ...o, ...above } : o));

  }, [selectedId]);

  return [open, setOpen] as const;

}

//
// Handles the editing keys: undo, redo, duplicate, move, rename, delete and insert.
// @returns {boolean} - whether the key was one of them
//
export function editKey(e: KeyboardEvent, node: TreeNode, { apply, readOnly, onUndo, onRedo, setRenaming }: DesignProps): boolean {

  const key = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  const edit = (allowed: boolean, run: () => void) => () => (allowed && !readOnly ? run() : undefined);
  const move = (dir: -1 | 1) => edit(true, () => apply((t, v) => moveNode(t, v, node, dir)));

  const withMod: Record<string, () => void> = {
    z: e.shiftKey ? onRedo : onUndo,
    y: onRedo,
    d: edit(true, () => apply((t, v) => duplicateNode(t, v, node))),
  };
  const withAlt: Record<string, () => void> = { arrowup: move(-1), arrowdown: move(1) };
  const alone: Record<string, () => void> = {
    f2: edit(!!node.mapPath, () => setRenaming(node.id)),
    delete: edit(node.role !== 'root', () => apply((t, v) => deleteNode(t, v, node))),
    insert: edit(canHaveProps(node.schema), () => apply((t, v) => addProperty(t, v, node.path))),
  };
  const run = (mod ? withMod[key] : undefined) ?? (e.altKey ? withAlt[key] : undefined) ?? alone[key];

  if (!run) {

    return false;

  }

  e.preventDefault();
  run();
  return true;

}
