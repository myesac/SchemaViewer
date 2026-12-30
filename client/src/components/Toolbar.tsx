// ----------------------------------------------------------------------------------
//  Name:    Toolbar.tsx
//  Author:  Mark Casey
//
//  Purpose: The application toolbar: File and Tools menus, Save, the document name,
//           data and draft switches, and sidebar/theme toggles. Labels collapse to
//           icons on narrow screens (see styles.css, Toolbar).
//
//  Exported API:
//   • ToolbarProps                 → interface
//   • Toolbar()                    → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import {
  Search, Download, File, FilePlus2, Files, FlaskConical, FolderOpen, GitCompare, Moon, Network, PanelRight, Save, Sun, Wrench,
} from 'lucide-react';
import { MenuButton } from './MenuButton';
import { DRAFTS, type Draft } from '../lib/drafts';
import type { Doc } from '../lib/session';

// ── Types ──────────────────────────────────────────────────
export interface ToolbarProps {
  doc:          Doc;
  folderName?:  string;
  dirty:        boolean;
  anyDirty:     boolean;
  designOpen:   boolean;
  draft:        Draft;
  dataOpen:     boolean;
  sideOpen:     boolean;
  theme:        'dark' | 'light';
  canUseSchema: boolean;          // the schema parses, so tools that read it can run
  onRename(name: string): void;
  onNew(): void;
  onOpenFile(): void;
  onOpenFolder(): void;
  onShowFiles(): void;
  onSave(): void;
  onSaveAs(): void;
  onDownload(): void;
  onCompare(): void;
  onInfer(): void;
  onSample(mode: 'all' | 'required'): void;
  onMigrate(): void;
  onRegistry(): void;
  page:         'start' | 'work' | 'registry';
  registryDirty: boolean;
  onPage(p: 'start' | 'work' | 'registry'): void;
  onToggleDesign(): void;
  onPromote(): void;
  onDraft(d: Draft): void;
  onToggleData(): void;
  onToggleSide(): void;
  onToggleTheme(): void;
  onPalette(): void;
}

// ── Component ──────────────────────────────────────────────
export function Toolbar(p: ToolbarProps) {

  return (
    <header className="toolbar">
      <button className="brand" onClick={() => p.onPage('start')} title="Start page"><span className="logo">{'{ }'}</span><span className="lbl">Schema Explorer</span></button>

      <nav className="pages" aria-label="Pages">
        <button aria-current={p.page === 'work' ? 'page' : undefined} className={p.page === 'work' ? 'on' : ''} onClick={() => p.onPage('work')}>Workspace</button>
        <button aria-current={p.page === 'registry' ? 'page' : undefined} className={p.page === 'registry' ? 'on' : ''} onClick={() => p.onPage('registry')}>Registry{p.registryDirty && <span className="dot" title="Unsaved changes" />}</button>
      </nav>

      <MenuButton label="File" icon={<File size={15} />} sections={[
        [
          { label: 'New schema…', icon: <FilePlus2 size={14} />, keys: 'Ctrl+Alt+N', run: p.onNew },
          { label: 'Open folder…', icon: <FolderOpen size={14} />, keys: 'Ctrl+Shift+O', run: p.onOpenFolder },
          { label: 'Show folder files', icon: <Files size={14} />, run: p.onShowFiles },
          { label: 'Open a single file…', icon: <FolderOpen size={14} />, keys: 'Ctrl+O', run: p.onOpenFile },
        ],
        [
          { label: 'Save schema as…', icon: <Save size={14} />, keys: 'Ctrl+Shift+S', run: p.onSaveAs },
          { label: 'Download schema', icon: <Download size={14} />, run: p.onDownload },
          { label: 'Compare with file on disk', icon: <GitCompare size={14} />, disabled: !p.doc.path, run: p.onCompare },
        ],
      ]} />
      <button onClick={p.onSave} title="Save (Ctrl+S)" className={p.anyDirty ? 'accent' : ''}><Save size={16} /><span className="lbl">Save</span></button>

      <div className="doc-name">
        {p.doc.path
          ? <button className="doc-path" title={`${p.folderName ?? ''}/${p.doc.path} · click to save as`} onClick={p.onSaveAs}>{p.doc.path.split('/').pop()}</button>
          : <input value={p.doc.name} onChange={(e) => p.onRename(e.target.value)} spellCheck={false} aria-label="Document name" />}
        {p.dirty && <span className="dot" title="Unsaved changes" />}
      </div>

      <div className="spacer" />

      <MenuButton label="Tools" icon={<Wrench size={15} />} sections={[
        [{ label: p.designOpen ? 'Hide Design view' : 'Show Design view', icon: <Network size={14} />, keys: 'Ctrl+1', run: p.onToggleDesign }],
        [
          { label: 'Generate schema from JSON…', run: p.onInfer },
          { label: 'Generate sample data', disabled: !p.canUseSchema, run: () => p.onSample('all') },
          { label: 'Generate sample data (required only)', disabled: !p.canUseSchema, run: () => p.onSample('required') },
        ],
        [{ label: 'Migrate to another draft…', disabled: !p.canUseSchema, run: p.onMigrate }],
        [
          { label: 'ADF Registry', run: p.onRegistry },
          { label: 'Promote schema to the registry…', disabled: !p.canUseSchema, run: p.onPromote },
        ],
      ]} />
      <button className={`toggle-btn ${p.dataOpen ? 'on' : ''}`} onClick={p.onToggleData} aria-pressed={p.dataOpen}
        title="Show or hide the Data panel (Ctrl+2)"><FlaskConical size={15} /><span className="lbl">Data</span></button>
      <div className="seg-ctl drafts" role="radiogroup" aria-label="JSON Schema draft">
        {DRAFTS.map((d) => (
          <button key={d.id} role="radio" aria-checked={p.draft === d.id} className={p.draft === d.id ? 'on' : ''} onClick={() => p.onDraft(d.id)}>{d.label}</button>
        ))}
      </div>
      <button className="palette-btn" onClick={p.onPalette} title="Command palette (Ctrl+K)" aria-label="Command palette"><Search size={14} /><span>Ctrl K</span></button>
      <button className={`icon ${p.sideOpen ? 'on' : ''}`} onClick={p.onToggleSide} aria-pressed={p.sideOpen} title="Sidebar: inspector, help and files" aria-label="Sidebar"><PanelRight size={17} /></button>
      <button className="icon" onClick={p.onToggleTheme} title="Toggle theme" aria-label="Toggle theme">{p.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
    </header>
  );

}
