// ----------------------------------------------------------------------------------
//  Name:    StartPage.tsx
//  Author:  Mark Casey
//
//  Purpose: The first screen: check a data file, create a schema from data, or open the
//           registry. Shown when nothing is open, and from the app name.
//
//  Exported API:
//   • StartPage()                  → function
//   • FolderGate(), OptionList(), fileOption() → shared with the Airline files page
//   • GateProps                    → interface
//   • SchemaChoice                 → type
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Braces, FileJson, FolderOpen, Library, ListChecks, Plane, Search, WandSparkles } from 'lucide-react';
import type { RegistryState } from '../hooks/use-registry';
import { otherVersion, type CatalogSchema, type CatalogVersion } from '../lib/registry';
import { MAX_FILES, type Workspace, type WorkspaceFile } from '../lib/workspace';

// ── Types ──────────────────────────────────────────────────
export type SchemaChoice = { file: WorkspaceFile } | { schema: CatalogSchema; version: CatalogVersion };

export interface GateProps {
  workspace:   Workspace | null;
  needsAccess: boolean;            // a remembered folder is waiting for the user to allow access
  supported:   boolean;            // the browser can open folders
  files:       WorkspaceFile[];
  onOpenFolder(): void;
  onReconnect(): void;
}

interface Props extends GateProps {
  registry:    RegistryState;
  current:     string;             // what is open now, to go back to; '' = nothing
  onAirlines(): void;
  onCheck(data: WorkspaceFile, schema: SchemaChoice): void;
  onCreate(data: WorkspaceFile): void;
  onSingleFile(create: boolean): void;
  onRegistry(): void;
  onSample(): void;
  onContinue(): void;
}

type Task = 'check' | 'create';

interface Option<T> { id: string; name: string; detail: string; value: T }

// ── Page ───────────────────────────────────────────────────
export function StartPage(p: Props) {

  const [task, setTask] = useState<Task | null>(null);

  // The folder question comes straight after the click, as the browser only allows it then.
  const begin = (t: Task) => {

    if (!p.supported) {

      return p.onSingleFile(t === 'create');

    }

    setTask(t);

    if (p.needsAccess) {

      p.onReconnect();

    } else if (!p.workspace) {

      p.onOpenFolder();

    }

  };

  if (task) {

    return <main className="start"><Pick {...p} key={task} task={task} onBack={() => setTask(null)} /></main>;

  }

  return (
    <main className="start">
      <div className="start-in">
        <h1>What do you want to do?</h1>
        <div className="start-cards">
          <Card icon={<ListChecks size={22} />} title="Check a data file" text="See which entries do not match a schema, and why." onClick={() => begin('check')} />
          <Card icon={<WandSparkles size={22} />} title="Create a schema from data" text="Let the app write the first version from a JSON file." onClick={() => begin('create')} />
          <Card icon={<Plane size={22} />} title="Schema from an airline file" text="Split a file by ICAO, make one schema for all airlines, and release them together." onClick={p.onAirlines} />
          <Card icon={<Library size={22} />} title="Open the ADF Registry" text="Released schemas, their versions and subscribers." onClick={p.onRegistry} />
        </div>
        <div className="start-more">
          {p.current && <button className="primary" onClick={p.onContinue}>Continue with {p.current} <ArrowRight size={14} /></button>}
          <button className="ghost" onClick={p.onSample}>Try it with an example</button>
        </div>
      </div>
    </main>
  );

}

function Card({ icon, title, text, onClick }: { icon: ReactNode; title: string; text: string; onClick(): void }) {

  return <button className="start-card" onClick={onClick}>{icon}<strong>{title}</strong><span>{text}</span></button>;

}

// Asks for the folder to work in, or for access to the remembered one.
export function FolderGate(p: GateProps) {

  return (
    <div className="gate">
      <p>{p.workspace ? `The browser needs your OK to use “${p.workspace.name}” again.` : 'Choose the folder with your JSON files. It is remembered for next time, and the files stay on your computer.'}</p>
      <div className="btn-row">
        {p.workspace && <button className="primary" onClick={p.onReconnect}><FolderOpen size={14} /> Reconnect “{p.workspace.name}”</button>}
        <button className={p.workspace ? '' : 'primary'} onClick={p.onOpenFolder}><FolderOpen size={14} /> Choose folder…</button>
      </div>
    </div>
  );

}

// ── Choosing files ─────────────────────────────────────────
export const fileOption = (f: WorkspaceFile): Option<WorkspaceFile> => {

  const cut = f.path.lastIndexOf('/');
  return { id: f.path, name: f.path.slice(cut + 1), detail: cut > 0 ? f.path.slice(0, cut) : '', value: f };

};

function Pick(p: Props & { task: Task; onBack(): void }) {

  const [data, setData] = useState<WorkspaceFile>();
  const [schema, setSchema] = useState<{ id: string; value: SchemaChoice }>();

  const released = (p.registry.file?.catalog.schemas ?? []).flatMap((s) => s.versions
    .filter((v) => v.source_path && !p.registry.missing.has(v.source_path) && !otherVersion(v))
    .map((v): Option<SchemaChoice> => ({ id: `${s.id}@${v.version}`, name: `${s.id} ${v.version}`, detail: `Released${v.version === s.latest_version ? ', latest' : ''}`, value: { schema: s, version: v } })));
  const schemas = [...p.files.filter((f) => f.kind === 'schema').map(fileOption).map((o): Option<SchemaChoice> => ({ ...o, value: { file: o.value } })), ...released];
  const ready = data && (p.task === 'create' || schema);

  const go = () => {

    if (data && p.task === 'create') {

      p.onCreate(data);

    } else if (data && schema) {

      p.onCheck(data, schema.value);

    }

  };

  return (
    <div className="start-in">
      <button className="ghost" onClick={p.onBack}><ArrowLeft size={14} /> Back</button>
      <h1>{p.task === 'check' ? 'Check a data file' : 'Create a schema from data'}</h1>
      {!p.workspace || p.needsAccess ? (
        <FolderGate {...p} />
      ) : (
        <>
          <p className="hint">Files in “{p.workspace.name}” · <button className="link" onClick={p.onOpenFolder}>use another folder</button>{p.workspace.truncated && ` · only the first ${MAX_FILES.toLocaleString()} JSON files are listed`}</p>
          <div className="start-lists">
            <OptionList title={p.task === 'check' ? '1. The data to check' : 'The data to start from'} icon={<FileJson size={14} />} options={p.files.filter((f) => f.kind === 'data').map(fileOption)} picked={data?.path}
              none="There are no data files in this folder." onPick={(o) => setData(o.value)} />
            {p.task === 'check' && <OptionList title="2. The schema to check it with" icon={<Braces size={14} />} options={schemas} picked={schema?.id}
              none="There are no schemas in this folder. Go back and create one from your data." onPick={setSchema} />}
          </div>
          <div className="actions"><button className="primary" disabled={!ready} onClick={go}>{p.task === 'check' ? 'Check the data' : 'Next: choose options'} <ArrowRight size={14} /></button></div>
        </>
      )}
    </div>
  );

}

export function OptionList<T>({ title, icon, options, picked, none, onPick }: { title: string; icon: ReactNode; options: Option<T>[]; picked?: string; none: string; onPick(o: Option<T>): void }) {

  const [filter, setFilter] = useState('');
  const q = filter.trim().toLowerCase();
  const shown = options.filter((o) => `${o.detail}/${o.name}`.toLowerCase().includes(q));

  return (
    <section className="start-list" aria-label={title}>
      <h2>{title}</h2>
      {options.length > 8 && <label className="files-filter"><Search size={13} /><input placeholder="Filter" aria-label={`Filter: ${title}`} value={filter} onChange={(e) => setFilter(e.target.value)} /></label>}
      <ul>
        {shown.map((o) => (
          <li key={o.id}>
            <button className={`file-row ${o.id === picked ? 'sel' : ''}`} aria-pressed={o.id === picked} onClick={() => onPick(o)}>
              {icon}<span className="file-text"><span className="file-name">{o.name}</span>{o.detail && <span className="file-dir">{o.detail}</span>}</span>
            </button>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="hint">{options.length ? 'Nothing matches the filter.' : none}</p>}
    </section>
  );

}
