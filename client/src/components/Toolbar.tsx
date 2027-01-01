// ----------------------------------------------------------------------------------
//  Name:    Toolbar.tsx
//  Author:  Mark Casey
//
//  Purpose: The top bar: the name and version of the app, pages, menus, and the open data file and schema.
//
//  Exported API:
//   • ToolbarProps                 → interface
//   • OpenFile                     → interface
//   • Toolbar()                    → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import logoDark from '../../images/ApplicationLogo-DarkMode.png';
import logoLight from '../../images/ApplicationLogo-LightMode.png';
import { Braces, CircleHelp, Eye, File, FileJson, Moon, PanelRight, Search, Settings, Sun, Wrench, type LucideIcon } from 'lucide-react';
import type { Page } from '../hooks/use-layout';
import { BUILD, buildText } from '../lib/app-version';
import { MenuButton, type MenuItem } from './MenuButton';

// ── Types ──────────────────────────────────────────────────
export interface OpenFile {
  name:   string;
  path?:  string;                  // where it is, for the tooltip
  dirty:  boolean;
}

export interface ToolbarProps {
  page:          Page;
  registryDirty: boolean;
  active:        'data' | 'schema';               // the panel in use, which Ctrl+S works on
  data:          OpenFile;
  schema:        OpenFile;
  menus:         { file: MenuItem[][]; view: MenuItem[][]; tools: MenuItem[][]; settings: MenuItem[][] };
  sideOpen:      boolean;
  theme:         'dark' | 'light';
  onPage(p: Page): void;
  onFocus(panel: 'data' | 'schema'): void;
  onToggleSide(): void;
  onToggleTheme(): void;
  onPalette(): void;
  note?:         { open: boolean; toggle(): void };      // the note about this page
}

// ── Component ──────────────────────────────────────────────
export function Toolbar(p: ToolbarProps) {

  const open = (kind: 'data' | 'schema', f: OpenFile, Icon: LucideIcon) => (
    <button className={`open-file ${p.active === kind ? 'on' : ''}`} aria-pressed={p.active === kind} onClick={() => p.onFocus(kind)}
      title={`${kind === 'data' ? 'Data' : 'Schema'}: ${f.path ?? f.name}${f.dirty ? ' · unsaved changes' : ''}`}>
      <Icon size={14} /><span>{f.name}</span>{f.dirty && <span className="dot" role="img" aria-label="Unsaved changes" />}
    </button>
  );

  return (
    <header className="toolbar">
      <button className="brand" onClick={() => p.onPage('start')} title={`Start page\nVersion ${BUILD.version} · ${buildText(BUILD)}`} aria-label={`Viasat Schema Hub v${BUILD.version}, start page`}><img className="logo" src={p.theme === 'dark' ? logoDark : logoLight} width={46} height={32} alt="" /><span className="lbl">Viasat Schema Hub<span className="app-version">v{BUILD.version}</span></span></button>
      <nav className="pages" aria-label="Pages">
        <button aria-current={p.page === 'work' ? 'page' : undefined} className={p.page === 'work' ? 'on' : ''} onClick={() => p.onPage('work')}>Workspace</button>
        <button aria-current={p.page === 'airlines' ? 'page' : undefined} className={p.page === 'airlines' ? 'on' : ''} onClick={() => p.onPage('airlines')}>Airline files</button>
        <button aria-current={p.page === 'registry' ? 'page' : undefined} className={p.page === 'registry' ? 'on' : ''} onClick={() => p.onPage('registry')}>Registry{p.registryDirty && <span className="dot" title="Unsaved changes" />}</button>
        <button aria-current={p.page === 'candidates' ? 'page' : undefined} className={p.page === 'candidates' ? 'on' : ''} onClick={() => p.onPage('candidates')}>Change requests</button>
      </nav>

      {p.page === 'work' && (
        <>
          <MenuButton label="File" icon={<File size={15} />} sections={p.menus.file} />
          <MenuButton label="View" icon={<Eye size={15} />} sections={p.menus.view} />
          <MenuButton label="Tools" icon={<Wrench size={15} />} sections={p.menus.tools} />
          <div className="open-files" role="group" aria-label="Open files">
            {open('data', p.data, FileJson)}
            {open('schema', p.schema, Braces)}
          </div>
        </>
      )}

      <div className="spacer" />
      <button className="palette-btn" onClick={p.onPalette} title="Command palette (Ctrl+K)" aria-label="Command palette"><Search size={14} /><span>Ctrl K</span></button>
      {p.page === 'work' && <button className={`icon ${p.sideOpen ? 'on' : ''}`} onClick={p.onToggleSide} aria-pressed={p.sideOpen} title="Sidebar: files, inspector, help and git" aria-label="Sidebar"><PanelRight size={17} /></button>}
      {p.note && <button className={`icon ${p.note.open ? 'on' : ''}`} aria-expanded={p.note.open} title="About this page" aria-label="About this page" onClick={p.note.toggle}><CircleHelp size={17} /></button>}
      <MenuButton compact label="Settings" icon={<Settings size={17} />} sections={p.menus.settings} />
      <button className="icon" onClick={p.onToggleTheme} title="Toggle theme" aria-label="Toggle theme">{p.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
    </header>
  );

}
