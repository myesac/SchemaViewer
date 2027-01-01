// ----------------------------------------------------------------------------------
//  Name:    SchemaPane.tsx
//  Author:  Mark Casey
//
//  Purpose: The Schema panel: the schema's JSON, its draft and state, where the cursor is,
//           and ways to get a first schema.
//
//  Exported API:
//   • SchemaPane()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { FolderOpen, MoreHorizontal, Rocket, WandSparkles } from 'lucide-react';
import type { Commands } from '../hooks/use-commands';
import type { Documents } from '../hooks/use-documents';
import type { Layout } from '../hooks/use-layout';
import type { Navigation } from '../hooks/use-navigation';
import type { Schema } from '../hooks/use-schema';
import type { Validation } from '../hooks/use-validation';
import { DRAFTS, type Draft } from '../lib/drafts';
import { SCHEMA_URI } from '../lib/monaco';
import { count } from '../lib/text';
import { JsonEditor } from './JsonEditor';
import { MenuButton } from './MenuButton';
import { Pane } from './Pane';
import { SaveButton } from './SaveButton';
import { Status } from './Status';

// ── Component ──────────────────────────────────────────────
export function SchemaPane({ docs, schema, check, layout, nav, commands, onDraft }: {
  docs: Documents; schema: Schema; check: Validation; layout: Layout; nav: Navigation; commands: Commands; onDraft(d: Draft): void;
}) {

  const { schemaErrors, schemaWarnings, result, checking } = check;
  const { crumb, selectPath } = nav;
  // Promote stands out when there is something new and correct to release, and the open data agrees.
  const canPromote = schema.usable && schemaErrors === 0 && !checking && result.dataValid !== false && (!docs.schema.released || docs.dirty.schema);

  return (
    <Pane title="Schema" dropHint="Drop to open schema" onDropFile={(f) => docs.dropFile('schema', f)} {...layout.paneProps('code')} head={
      <>
        {!schema.none && !checking && <Status ok={schemaErrors === 0} warn={schemaWarnings} okText="Valid schema" badText={count(schemaErrors, 'error')} onClick={() => layout.setTab('schema')} />}
        <select className="draft-select" aria-label="JSON Schema draft" title="JSON Schema draft" value={docs.draft} onChange={(e) => onDraft(e.target.value as Draft)}>
          {DRAFTS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
        <div className="pane-actions">
          <SaveButton docs={docs} kind="schema" />
          <button className={canPromote ? 'primary' : 'promote-btn'} onClick={() => commands.run('promote')} disabled={!schema.usable} title={result.dataValid === false ? 'Add this schema to the ADF Registry. The open data does not match it yet' : 'Add this schema to the ADF Registry'}><Rocket size={13} /> Promote</button>
          <MenuButton compact label="More for the schema" icon={<MoreHorizontal size={16} />} sections={commands.menus.schema} />
        </div>
      </>
    }>
      <nav className="crumbs" aria-label="Position in the schema">
        <span className="crumbs-label">Position</span>
        <button onClick={() => selectPath([], true)}>{crumb.length ? '#' : 'top of the schema'}</button>
        {crumb.map((c, i) => <span key={i}><span className="sep">/</span><button onClick={() => selectPath(crumb.slice(0, i + 1), true)}>{String(c)}</button></span>)}
      </nav>
      {docs.created && !schema.none && (
        <div className="banner add-offer">
          <span>This schema is not in the Registry yet.</span>
          <button onClick={() => commands.run('add-schema')}>Add it…</button>
          <button className="ghost" onClick={docs.stopOffer}>Not now</button>
        </div>
      )}
      {schema.none && (
        <div className="banner no-schema">
          <span>No schema yet.</span>
          <button className={docs.data.text.trim() ? 'primary' : ''} onClick={() => commands.run('infer')}><WandSparkles size={14} /> Create schema from data</button>
          <button onClick={() => commands.run('files')}><FolderOpen size={14} /> Open a file</button>
          <button onClick={() => commands.run('registry')}>Released version</button>
        </div>
      )}
      <JsonEditor ref={nav.editors.schema} label="Schema JSON" uri={SCHEMA_URI} value={docs.schema.text} onChange={(t) => docs.setText('schema', t)} problems={result.schemaProblems}
        theme={layout.theme} onCursor={nav.onSchemaCursor} />
    </Pane>
  );

}
