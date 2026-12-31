// ----------------------------------------------------------------------------------
//  Name:    DesignPane.tsx
//  Author:  Mark Casey
//
//  Purpose: The Design panel: the schema's structure as a tree or a diagram.
//
//  Exported API:
//   • DesignPane()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { AlertTriangle, ListTree, PackagePlus, Plus, Workflow } from 'lucide-react';
import type { Commands } from '../hooks/use-commands';
import type { Documents } from '../hooks/use-documents';
import type { Layout } from '../hooks/use-layout';
import type { Navigation } from '../hooks/use-navigation';
import type { Schema } from '../hooks/use-schema';
import { DesignView, type DesignProps } from './DesignView';
import { DiagramView } from './DiagramView';
import { Pane } from './Pane';

// ── Component ──────────────────────────────────────────────
export function DesignPane({ docs, schema, layout, nav, commands, marks }: {
  docs: Documents; schema: Schema; layout: Layout; nav: Navigation; commands: Commands; marks: DesignProps['marks'];
}) {

  const { designView, setDesignView } = layout;
  const editor = nav.editors.schema;
  const View = designView === 'diagram' ? DiagramView : DesignView;

  return (
    <Pane title="Design" dropHint="Drop to open schema" onDropFile={(f) => docs.dropFile('schema', f)} {...layout.paneProps('design')} head={
      <>
        <div className="seg mini" role="group" aria-label="Show the design as">
          <button aria-pressed={designView === 'tree'} className={designView === 'tree' ? 'on' : ''} onClick={() => setDesignView('tree')} title="Indented tree"><ListTree size={12} /> Tree</button>
          <button aria-pressed={designView === 'diagram'} className={designView === 'diagram' ? 'on' : ''} onClick={() => setDesignView('diagram')} title="Boxes and arrows"><Workflow size={12} /> Diagram</button>
        </div>
        {schema.syntaxOk && (
          <div className="pane-actions">
            <button className="ghost" onClick={() => commands.run('property')} title="Add a property to the selected object (Insert)"><Plus size={14} /><span className="lbl">Property</span></button>
            <button className="ghost" onClick={() => commands.run('definition')} title="Add a reusable definition"><PackagePlus size={14} /><span className="lbl">Definition</span></button>
          </div>
        )}
      </>
    }>
      {!schema.syntaxOk && <div className="banner warn"><AlertTriangle size={14} /> The schema has JSON syntax errors, so this is the last valid structure (read-only). Fix the errors in the code.</div>}
      <View key={`${docs.schema.path ?? docs.schema.released?.path ?? ''} ${schema.none}`} usages={schema.usages} tree={schema.tree} draft={docs.draft} selectedId={nav.selected.id} onSelect={(path) => nav.selectPath(path)} apply={nav.apply} marks={marks}
        renaming={nav.renaming} setRenaming={nav.setRenaming} onGoToRef={nav.goToRef} readOnly={!schema.syntaxOk}
        onUndo={() => editor.current?.undo()} onRedo={() => editor.current?.redo()} />
    </Pane>
  );

}
