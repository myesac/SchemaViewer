// ----------------------------------------------------------------------------------
//  Name:    DataPane.tsx
//  Author:  Mark Casey
//
//  Purpose: The Data panel: the document to check, as JSON or a form, with a choice of what
//           to check and against which schema, and stepping through the errors.
//
//  Exported API:
//   • DataPane()                   → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { ChevronLeft, ChevronRight, FolderOpen, MoreHorizontal } from 'lucide-react';
import type { Commands } from '../hooks/use-commands';
import type { DataHistory } from '../hooks/use-data-history';
import type { Documents } from '../hooks/use-documents';
import type { Layout } from '../hooks/use-layout';
import type { Navigation } from '../hooks/use-navigation';
import type { RegistryState } from '../hooks/use-registry';
import type { Schema } from '../hooks/use-schema';
import type { Validation } from '../hooks/use-validation';
import { DATA_URI } from '../lib/monaco';
import { otherVersion } from '../lib/registry';
import type { SampleList } from '../lib/sample-lists';
import { EntryForm } from './EntryForm';
import { JsonEditor } from './JsonEditor';
import { MenuButton } from './MenuButton';
import { Pane } from './Pane';
import { SaveButton } from './SaveButton';

// ── Types ──────────────────────────────────────────────────
interface Props {
  docs:       Documents;
  schema:     Schema;
  schemaName: string;
  check:      Validation;
  history:    DataHistory;
  layout:     Layout;
  nav:        Navigation;
  commands:   Commands;
  registry:   RegistryState;
  folderName: string | undefined;
  onOpenRegistry(): void;
}

// ── Helpers ────────────────────────────────────────────────
// A list as the end of "Check …", e.g. "each entry in: airlines (95)".
const listOption = ({ label, samples }: SampleList) =>
  `${label.startsWith('Each') ? label.replace(/^E/, 'e') : `each item in: ${label.replace(/^Inner array: /, '')}`} (${samples.length})`;

// ── Component ──────────────────────────────────────────────
export function DataPane({ docs, schema, schemaName, check, history, layout, nav, commands, registry, folderName, onOpenRegistry }: Props) {

  const { result, list, lists } = check;
  const { data, setText, reloadPath } = docs;
  const { released } = docs.schema;
  const { dataView, setDataView, theme } = layout;
  const catalog = registry.file?.catalog;
  const problems = result.dataProblems;

  const pickSchema = (value: string) => {

    const [id, version] = value.split('@');
    const s = catalog?.schemas.find((x) => x.id === id);
    const v = s?.versions.find((x) => x.version === version);

    if (s && v) {

      docs.openVersion(s, v);

    } else if (value === '+') {

      onOpenRegistry();

    }

  };

  return (
    <Pane title="Data" dropHint="Drop to validate this file" onDropFile={(f) => docs.dropFile('data', f)} {...layout.paneProps('data')} head={
      <>
        <div className="seg mini" role="group" aria-label="Show the data as">
          <button aria-pressed={dataView === 'json'} className={dataView === 'json' ? 'on' : ''} onClick={nav.showJson}>JSON</button>
          <button aria-pressed={dataView === 'form'} className={dataView === 'form' ? 'on' : ''} onClick={() => setDataView('form')}>Form</button>
        </div>
        <div className="pane-actions">
          <button className="ghost" onClick={() => commands.run('open-data')} title="Open data file"><FolderOpen size={14} /> Open</button>
          <SaveButton docs={docs} kind="data" />
          <MenuButton compact label="More for the data" icon={<MoreHorizontal size={16} />} sections={commands.menus.data} />
        </div>
      </>
    }>
      <div className="check-bar">
        <label>Check
          <select value={list?.id ?? ''} onChange={(e) => docs.chooseList(e.target.value)} title="What the schema describes: the whole file, or each entry of a list in it">
            <option value="">the whole file</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{listOption(l)}</option>)}
          </select>
        </label>
        <label>against
          <select value={released ? `${released.schema}@${released.version}` : ''} title="The schema to check the data with" onChange={(e) => pickSchema(e.target.value)}>
            {!released && <option value="">{schema.none ? 'no schema yet' : schemaName}</option>}
            {released && !catalog && <option value={`${released.schema}@${released.version}`}>{schemaName}</option>}
            {catalog?.schemas.map((s) => (
              <optgroup key={s.id} label={s.title}>
                {s.versions.map((v) => (
                  <option key={v.version} value={`${s.id}@${v.version}`} disabled={!v.source_path || registry.missing.has(v.source_path) || !!otherVersion(v)}>{s.id} {v.version}{v.version === s.latest_version ? ' (latest)' : ''}</option>
                ))}
              </optgroup>
            ))}
            {!catalog && <option value="+">Released versions: open the registry…</option>}
          </select>
        </label>
        {problems.length > 0 && (
          <div className="error-nav">
            <button className="icon" onClick={() => nav.goToError(-1)} title="Previous error (Shift+Alt+F8)" aria-label="Previous error"><ChevronLeft size={14} /></button>
            <span>{nav.errorAt < 0 ? 'Go to error' : `Error ${nav.errorAt + 1} of ${problems.length}`}</span>
            <button className="icon" onClick={() => nav.goToError(1)} title="Next error (Alt+F8)" aria-label="Next error"><ChevronRight size={14} /></button>
          </div>
        )}
      </div>
      {reloadPath && !data.text && <div className="banner">{folderName ?? 'The folder'} needs to be reconnected to load {reloadPath} again.</div>}
      {dataView === 'form' && <EntryForm key={`${data.path ?? ''} ${docs.schema.path ?? schemaName}`} current={check.current} wrongEntries={result.entries?.wrong} target={nav.formTarget} onTargetShown={nav.formTargetShown} schema={schema.value} text={data.text} listId={list?.id ?? ''} problems={problems} history={history} />}
      <div className={dataView === 'form' ? 'hidden-editor' : 'editor-wrap'}>
        <JsonEditor ref={nav.editors.data} label="Data JSON" uri={DATA_URI} value={data.text} onChange={(t) => setText('data', t)} problems={problems} theme={theme}
          placeholder="Paste or drop a JSON document here to validate it…" />
      </div>
    </Pane>
  );

}
