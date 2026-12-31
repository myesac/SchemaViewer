// ----------------------------------------------------------------------------------
//  Name:    SaveButton.tsx
//  Author:  Mark Casey
//
//  Purpose: Saves the document of one panel. It can be used when there is something to save.
//
//  Exported API:
//   • SaveButton()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { Save } from 'lucide-react';
import type { Documents } from '../hooks/use-documents';

// ── Component ──────────────────────────────────────────────
export function SaveButton({ docs, kind }: { docs: Documents; kind: 'data' | 'schema' }) {

  const { path, text } = docs[kind];
  const changed = docs.dirty[kind];
  // Text that is in no file of the folder, such as a new schema, can be saved without a change.
  const unsaved = !path && !!text.trim();

  return (
    <button className={changed ? 'accent save-btn' : 'ghost save-btn'} disabled={!changed && !unsaved} aria-label={`Save ${kind}`} onClick={() => docs.save(kind)}
      title={changed || unsaved ? `Save the ${kind} (Ctrl+S)` : `The ${kind} has no unsaved changes`}>
      <Save size={14} /><span className="lbl">Save</span>
    </button>
  );

}
