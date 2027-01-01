// ----------------------------------------------------------------------------------
//  Name:    use-commands.tsx
//  Author:  Mark Casey
//
//  Purpose: Everything the user can do, defined once: the command palette, the menus and
//           the keyboard shortcuts all take their entries from the same list.
//
//  Exported API:
//   • Commands                     → type
//   • useCommands()                → Commands
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect } from 'react';
import {
  ArrowRightLeft, BookOpen, ChevronLeft, ChevronRight, ClipboardCheck, Download, FilePlus2, Files, FlaskConical, FolderCog, FolderOpen, Gauge, GitBranch, GitCompare, KeyRound, Library, ListTree, Moon, Network,
  PackagePlus, PanelRight, ListChecks, Plane, Plus, Rocket, Save, SlidersHorizontal, Sun, WandSparkles, Workflow,
} from 'lucide-react';
import type { Command } from '../components/CommandPalette';
import type { MenuItem } from '../components/MenuButton';
import { DRAFTS, type Draft } from '../lib/drafts';
import { KEYWORDS } from '../lib/keywords';
import { addDefinition, addProperty } from '../lib/schema-edits';
import type { ExportKind } from '../lib/results-json';
import { typeInfo } from '../lib/schema-model';
import type { Documents } from './use-documents';
import type { Layout } from './use-layout';
import type { Navigation } from './use-navigation';
import type { Schema } from './use-schema';

// ── Types ──────────────────────────────────────────────────
export type Commands = ReturnType<typeof useCommands>;

interface Input {
  docs:   Documents;
  schema: Schema;
  layout: Layout;
  nav:    Navigation;
  hasErrors: boolean;                          // the data has errors to step through
  canExport: boolean;                          // the errors belong to the data as it is now
  exportErrors(kind: ExportKind): void;
  openFolder(): void;
  openPalette(): void;
  openRegistry(what?: 'registry' | 'promote' | 'add'): void;
  openAirlines(): void;
  openCandidates(): void;
  openCheck(): void;
  compareWithSaved(): void;
  makeSample(mode: 'all' | 'required'): void;
  changeDraft(d: Draft): void;
  askMigrate(): void;
}

interface Shortcut { key: string; mod?: boolean; shift?: boolean; alt?: boolean; everywhere?: boolean; run(): void }

// ── Hook ───────────────────────────────────────────────────
export function useCommands({ docs, schema, layout, nav, hasErrors, canExport, ...on }: Input) {

  const { active, designOpen, dataOpen, sideOpen, sideTab, theme } = layout;
  const { draft } = docs;
  const { selected, editors } = nav;
  const icon = (Icon: typeof Save) => <Icon size={14} />;
  const noData = !docs.data.text.trim();

  // ── the list ────────────────────────────────────────────
  const commands: Command[] = [
    { id: 'infer', group: 'File', label: 'Create schema from data…', icon: icon(WandSparkles), run: () => layout.setDialog('infer') },
    { id: 'airlines', group: 'File', label: 'Create schema from an airline file…', icon: icon(Plane), run: on.openAirlines },
    { id: 'check', group: 'File', label: 'Check data files…', icon: icon(ListChecks), run: on.openCheck },
    { id: 'new', group: 'File', label: 'Create schema from a template…', keys: 'Ctrl+Alt+N', icon: icon(FilePlus2), run: docs.newSchema },
    { id: 'open', group: 'File', label: 'Open a schema file…', keys: 'Ctrl+O', icon: icon(FolderOpen), run: () => docs.openFile('schema') },
    { id: 'open-data', group: 'File', label: 'Open a data file…', icon: icon(FolderOpen), run: () => docs.openFile('data') },
    { id: 'open-folder', group: 'File', label: 'Open folder…', keys: 'Ctrl+Shift+O', icon: icon(FolderOpen), run: on.openFolder },
    { id: 'files', group: 'File', label: 'Show folder files', icon: icon(Files), run: () => layout.showSide('files') },
    { id: 'save', group: 'File', label: `Save the ${active}`, keys: 'Ctrl+S', icon: icon(Save), run: () => docs.save(active) },
    { id: 'save-as', group: 'File', label: 'Save schema as…', icon: icon(Save), run: () => docs.askWhere('schema') },
    { id: 'save-data-as', group: 'File', label: 'Save data as…', icon: icon(Save), disabled: noData, run: () => docs.askWhere('data') },
    { id: 'download', group: 'File', label: 'Download schema', icon: icon(Download), run: () => docs.download('schema') },
    { id: 'export-csv', group: 'File', label: 'Export the errors as CSV, for Excel…', icon: icon(Download), disabled: !canExport, run: () => on.exportErrors('csv') },
    { id: 'export-json', group: 'File', label: 'Export the errors as JSON…', icon: icon(Download), disabled: !canExport, run: () => on.exportErrors('json') },
    { id: 'compare', group: 'File', label: 'Compare with the file on disk', icon: icon(GitCompare), disabled: !docs.schema.path, run: on.compareWithSaved },
    { id: 'design', group: 'View', label: designOpen ? 'Hide Design view' : 'Show Design view', keys: 'Ctrl+1', icon: icon(Network), run: layout.toggleDesign },
    { id: 'tree', group: 'View', label: 'Show design as a tree', icon: icon(ListTree), run: () => layout.showDesign('tree') },
    { id: 'diagram', group: 'View', label: 'Show design as a diagram', icon: icon(Workflow), run: () => layout.showDesign('diagram') },
    { id: 'data', group: 'View', label: dataOpen ? 'Hide the Data panel' : 'Show the Data panel', keys: 'Ctrl+2', icon: icon(FlaskConical), run: layout.toggleData },
    { id: 'form', group: 'View', label: 'Show data as form', icon: icon(FlaskConical), run: () => layout.showData('form') },
    { id: 'inspector', group: 'View', label: 'Show the inspector', icon: icon(SlidersHorizontal), run: () => layout.showSide('inspector') },
    { id: 'git', group: 'View', label: 'Show Git', icon: icon(GitBranch), run: () => layout.showSide('git') },
    { id: 'side', group: 'View', label: sideOpen ? 'Hide the sidebar' : 'Show the sidebar', icon: icon(PanelRight), run: () => layout.setSideOpen(!sideOpen) },
    { id: 'help', group: 'View', label: 'Keyword help', keys: 'F1', icon: icon(BookOpen), run: () => nav.openHelp() },
    { id: 'theme', group: 'View', label: theme === 'dark' ? 'Light theme' : 'Dark theme', icon: icon(theme === 'dark' ? Sun : Moon), run: layout.toggleTheme },
    { id: 'property', group: 'Edit', label: 'Add property to selection', keys: 'Ins', icon: icon(Plus), disabled: !schema.syntaxOk,
      run: () => nav.apply((t, v) => addProperty(t, v, selected.role === 'group' ? [] : selected.path)) },
    { id: 'definition', group: 'Edit', label: 'Add definition', icon: icon(PackagePlus), disabled: !schema.syntaxOk, run: () => nav.apply((t, v) => addDefinition(t, v, draft)) },
    { id: 'format', group: 'Edit', label: 'Format schema', icon: icon(WandSparkles), run: () => editors.schema.current?.format() },
    { id: 'format-data', group: 'Edit', label: 'Format data', icon: icon(WandSparkles), disabled: noData, run: () => editors.data.current?.format() },
    { id: 'next-error', group: 'Edit', label: 'Next data error', keys: 'Alt+F8', icon: icon(ChevronRight), disabled: !hasErrors, run: () => nav.goToError(1) },
    { id: 'previous-error', group: 'Edit', label: 'Previous data error', keys: 'Shift+Alt+F8', icon: icon(ChevronLeft), disabled: !hasErrors, run: () => nav.goToError(-1) },
    { id: 'sample', group: 'Tools', label: 'Generate sample data', icon: icon(FlaskConical), disabled: !schema.usable, run: () => on.makeSample('all') },
    { id: 'sample-required', group: 'Tools', label: 'Generate sample data (required only)', icon: icon(FlaskConical), disabled: !schema.usable, run: () => on.makeSample('required') },
    { id: 'optimise', group: 'Tools', label: 'Schema Optimiser', icon: icon(Gauge), disabled: !schema.usable, run: () => layout.setDialog('optimise') },
    { id: 'migrate', group: 'Tools', label: 'Migrate to another draft…', icon: icon(ArrowRightLeft), disabled: !schema.usable, run: on.askMigrate },
    { id: 'registry', group: 'Tools', label: 'ADF Registry', icon: icon(Library), run: () => on.openRegistry() },
    { id: 'candidates', group: 'Tools', label: 'Change candidates', icon: icon(ClipboardCheck), run: on.openCandidates },
    { id: 'promote', group: 'Tools', label: 'Promote schema to the registry…', icon: icon(Rocket), disabled: !schema.usable, run: () => on.openRegistry('promote') },
    { id: 'add-schema', group: 'Tools', label: 'Add this schema to the Registry…', icon: icon(Library), disabled: !schema.usable, run: () => on.openRegistry('add') },
    { id: 'settings', group: 'Settings', label: 'Folders and repository…', icon: icon(FolderCog), run: () => layout.setDialog('settings') },
    { id: 'git-settings', group: 'Settings', label: 'Git access token and name…', icon: icon(KeyRound), run: () => layout.setDialog('git-settings') },
    ...DRAFTS.filter((d) => d.id !== draft).map((d): Command => ({ id: `draft-${d.id}`, group: 'Draft', label: `Switch to ${d.label}`, icon: icon(ArrowRightLeft), run: () => on.changeDraft(d.id) })),
  ];

  // Found by typing only. Made when the palette opens, as there can be thousands.
  const lookups = (): Command[] => [
    ...[...schema.index.values()].filter((n) => n.role !== 'root').map((n): Command => ({
      id: `node-${n.id}`, group: 'Go to', label: n.label, detail: '#' + n.path.map((x) => '/' + x).join(''), searchOnly: true,
      icon: <span className={`tpill t-${n.role === 'group' ? 'group' : typeInfo(n.schema).kind}`} />, run: () => nav.selectPath(n.path),
    })),
    ...KEYWORDS.filter((k) => k.drafts.includes(draft)).map((k): Command => ({
      id: `kw-${k.name}`, group: 'Help', label: `Help: ${k.name}`, detail: k.summary, searchOnly: true, icon: icon(BookOpen), run: () => nav.openHelp(k.name),
    })),
  ];

  const find = (id: string) => commands.find((c) => c.id === id)!;

  // ── menus ───────────────────────────────────────────────
  // A command as a menu item.
  const item = (id: string, change: Partial<MenuItem> = {}): MenuItem => {

    const { label, keys, icon, disabled, run } = find(id);
    return { label, keys, icon, disabled, run, ...change };

  };

  // Something that is on or off, with a tick in front when it is on.
  const toggle = (id: string, label: string, checked: boolean, run = find(id).run) => item(id, { label, checked, icon: undefined, run });
  const side = (id: string, label: string, t = id as typeof sideTab) => toggle(id, label, sideOpen && sideTab === t, () => layout.toggleSide(t));

  // Each command is in one menu only; the pages are in the top bar.
  const menus = {
    file:  [[item('open-folder'), item('open-data'), item('open')], [item('check')], [item('infer'), item('airlines'), item('new')], [item('save'), item('save-data-as'), item('save-as')]],
    view:  [[toggle('data', 'Data panel', dataOpen)], [side('files', 'Files'), side('inspector', 'Inspector'), side('help', 'Keyword help'), side('git', 'Git')]],
    tools: [[toggle('design', 'Design view', designOpen)], [item('sample'), item('sample-required')], [item('optimise'), item('migrate')]],
    settings: [[item('settings'), item('git-settings')]],
    // The "…" menus in the panel headers.
    data:   [[item('format-data', { label: 'Format' })], [item('data', { label: 'Hide the Data panel' })]],
    schema: [[item('format', { label: 'Format' }), item('download', { label: 'Download' }), item('compare')], [item('add-schema')]],
  } satisfies Record<string, MenuItem[][]>;

  // ── keyboard ────────────────────────────────────────────
  const go = (id: string) => () => {

    const c = find(id);

    if (!c.disabled) {

      c.run();

    }

  };

  const toggleHelp = () => (sideOpen && sideTab === 'help' ? layout.setSideOpen(false) : nav.openHelp());
  const shortcuts: Shortcut[] = [
    { key: 'k', mod: true, everywhere: true, run: on.openPalette },
    { key: 'p', mod: true, shift: true, everywhere: true, run: on.openPalette },
    { key: 'o', mod: true, everywhere: true, run: go('open') },
    { key: 'o', mod: true, shift: true, everywhere: true, run: go('open-folder') },
    { key: 'n', mod: true, alt: true, everywhere: true, run: go('new') },
    { key: 's', mod: true, run: go('save') },
    { key: 's', mod: true, shift: true, run: go(active === 'data' ? 'save-data-as' : 'save-as') },
    { key: '1', mod: true, run: go('design') },
    { key: '2', mod: true, run: go('data') },
    { key: 'f1', run: toggleHelp },
    { key: 'f8', alt: true, run: go('next-error') },
    { key: 'f8', alt: true, shift: true, run: go('previous-error') },
  ];

  // Runs after every render, so the shortcuts always see the current state.
  useEffect(() => {

    const onKey = (e: KeyboardEvent) => {

      const s = shortcuts.find((x) => x.key === e.key.toLowerCase() && !!x.mod === (e.ctrlKey || e.metaKey) && !!x.shift === e.shiftKey && !!x.alt === e.altKey);

      // The other pages have their own keys, and use only those that open something.
      if (s && (layout.page === 'work' || s.everywhere)) {

        e.preventDefault(); s.run();

      }

    };

    // The editor takes some keys itself, and passes them on as events.
    window.addEventListener('keydown', onKey);
    window.addEventListener('se:palette', on.openPalette);
    window.addEventListener('se:help', toggleHelp);

    return () => {

      window.removeEventListener('keydown', onKey);
      window.removeEventListener('se:palette', on.openPalette);
      window.removeEventListener('se:help', toggleHelp);

    };

  });

  return { commands, lookups, menus, run: (id: string) => go(id)() };

}
