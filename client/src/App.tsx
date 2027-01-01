// ----------------------------------------------------------------------------------
//  Name:    App.tsx
//  Author:  Mark Casey
//
//  Purpose: Main application shell: puts the toolbar, pages, panels, sidebar and dialogs
//           together. What they do is in the hooks:
//             use-documents    the schema and the data, opening and saving
//             use-schema       the schema's structure
//             use-validation   the result of checking
//             use-navigation   selection and jumping between the views
//             use-commands     commands, menus and shortcuts
//             use-layout       what is on screen
//             use-airlines     splitting a file by ICAO and keeping the schema in step
//             use-candidates   the change requests, and which are in their schema
//
//  Exported API:
//   • App()                        → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, X } from 'lucide-react';
import { AirlinePage } from './components/AirlinePage';
import { NewVersionBanner } from './components/AppVersion';
import { CommandPalette } from './components/CommandPalette';
import { AddSchemaDialog } from './components/AddSchemaDialog';
import { CandidatesPage } from './components/CandidatesPage';
import { CheckFilesPage } from './components/CheckFilesPage';
import { CompareDialog } from './components/CompareDialog';
import { DataPane } from './components/DataPane';
import { DesignPane } from './components/DesignPane';
import { ConfirmDialog, NewDialog, SaveDialog } from './components/Dialogs';
import { DiffDialog, type Side } from './components/DiffDialog';
import { FixAllDialog } from './components/FixAllDialog';
import { FilesPanel } from './components/FilesPanel';
import { GitPanel, GitSettingsDialog } from './components/GitPanel';
import { HelpPanel } from './components/HelpPanel';
import { Inspector } from './components/Inspector';
import { ProblemsPanel } from './components/ProblemsPanel';
import { PageNote, usePageNotes } from './components/PageNote';
import { PromoteDialog } from './components/PromoteDialog';
import { RegistryPage } from './components/RegistryPage';
import { ResultBanner } from './components/ResultBanner';
import { SchemaOptimiser } from './components/SchemaOptimiser';
import { SettingsDialog } from './components/SettingsDialog';
import { SchemaPane } from './components/SchemaPane';
import { Sidebar } from './components/Sidebar';
import { Splitter } from './components/Splitter';
import { StartPage } from './components/StartPage';
import { InferDialog, MigrateDialog } from './components/ToolDialogs';
import { Toolbar } from './components/Toolbar';
import { useAirlines } from './hooks/use-airlines';
import { useAutosave } from './hooks/use-autosave';
import { useCandidates } from './hooks/use-candidates';
import { useCheckFiles } from './hooks/use-check-files';
import { useCommands } from './hooks/use-commands';
import { useDataHistory } from './hooks/use-data-history';
import { listKey, useDocuments } from './hooks/use-documents';
import { useLayout, type PaneKey } from './hooks/use-layout';
import { useMessages } from './hooks/use-messages';
import { useNavigation } from './hooks/use-navigation';
import { useNewVersion } from './hooks/use-new-version';
import { usePlaces } from './hooks/use-places';
import { useRecent } from './hooks/use-recent';
import { useRegistry } from './hooks/use-registry';
import { useSchema } from './hooks/use-schema';
import { useValidation } from './hooks/use-validation';
import { useSchemaFolder } from './hooks/use-schema-folder';
import { useWorkspace } from './hooks/use-workspace';
import { lostOnReload } from './lib/app-version';
import { draftLabel, type Draft } from './lib/drafts';
import { DEFAULT_DATA_FOLDER } from './lib/config';
import { loadGitSettings, saveGitSettings } from './lib/git/git';
import { migrate } from './lib/migrate';
import { applyFixes, fixFor, type Fix } from './lib/fix-all';
import { saveLocalFile } from './lib/files';
import { groupProblems } from './lib/problem-groups';
import { exportedErrors, exportName, exportText, type ExportKind } from './lib/results-json';
import { usagesOf } from './lib/refs';
import { checkCatalog, needsAttention } from './lib/registry';
import { joinPath } from './lib/places';
import type { Seg } from './lib/schema-model';
import { generateSample } from './lib/sample';
import { loadSession, nothingOpen, rememberList, saveSession, type Session } from './lib/session';
import { count, fileName, pretty } from './lib/text';
import { parseJson } from './lib/validator';
import { isFolderAccessSupported } from './lib/workspace';

// ── Constants ──────────────────────────────────────────────
// The least room, in px, that dragging leaves for the results and for the panels above them.
const MIN_RESULTS = 80;
const MIN_WORK = 160;

// ── App ────────────────────────────────────────────────────
export default function App() {

  const initial = useMemo(loadSession, []);
  const messages = useMessages();
  const { notify, askUser } = messages;
  const layout = useLayout(initial);
  const { page, setPage, dialog, setDialog, theme, narrow, visible } = layout;
  const folder = useWorkspace(notify, () => layout.showSide('files'));
  const { workspace, wsNeedsAccess, wsFiles, wsReady } = folder;
  const places = usePlaces();
  const newVersion = useNewVersion();
  const registry = useRegistry(notify, places.places.registry);

  const schemaFolder = useSchemaFolder(folder, registry, messages);

  const docs = useDocuments({ initial, messages, folder, registry, schemas: schemaFolder, layout, onOpened: (kind, focus) => {

    setPage('work');

    if (kind === 'schema') {

      nav.clearSelection();

    } else {

      layout.setDataOpen(true); layout.setTab('data');

    }

    if (focus) {

      layout.setPane(kind === 'schema' ? 'code' : 'data');

    }

    // On a small screen the sidebar would hide what was opened.
    if (narrow) {

      layout.setSideOpen(false);

    }

  } });

  const schema = useSchema(docs.schema.text, docs.draft, docs.schema.path ?? docs.schema.outside?.path);
  const check = useValidation(initial, docs, schema, folder);
  const nav = useNavigation({ docs, schema, check, layout, files: wsFiles, notify });
  const { result, listId } = check;
  const { recent, clearRecent } = useRecent({ active: page === 'work', folder: workspace?.name, docs, check });
  const catalog = registry.file?.catalog;
  const registryTodo = useMemo(() => (catalog ? needsAttention(checkCatalog(catalog, registry.missing)).length : 0), [catalog, registry.missing]);
  const air = useAirlines({ active: page === 'airlines', docs, schema, check, folder, messages });
  const several = useCheckFiles({ workspace, files: wsFiles, registry, schemaFolder, docs, messages });
  const cand = useCandidates({ active: page === 'candidates', registry, places: places.places, messages });
  const note = usePageNotes(page);
  const [toShow, setToShow] = useState<{ key: string; path: Seg[] } | null>(null);     // a place in a schema that is being opened
  const [showSplit, setShowSplit] = useState(false);          // off again on the next visit
  const [gitSeen, setGitSeen] = useState(0);                 // counts changes to the Git settings made outside the Git panel
  const [startVisit, setStartVisit] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [migrating, setMigrating] = useState<{ to: Draft; switchOnly: boolean } | null>(null);
  const [diff, setDiff] = useState<{ title: string; left: Side; right: Side } | null>(null);
  const [problemsH, setProblemsH] = useState(180);
  const [workH, setWorkH] = useState(0);                   // the height the results are a part of
  const [registryDirty, setRegistryDirty] = useState(false);
  const registrySeen = useRef(false);               // the page is made on the first visit and then kept
  const workRef = useRef<HTMLDivElement>(null);

  const dataPath = docs.data.path ?? docs.reloadPath;
  const hasData = !!docs.data.text.trim();
  const dataName = dataPath ? fileName(dataPath) : hasData ? 'Unsaved data' : 'No data';
  const { released } = docs.schema;
  const schemaName = released ? `${released.schema} ${released.version}` : fileName(docs.schema.path ?? docs.schema.name);
  const catalogPath = joinPath(places.places.registry, 'catalog.json');
  const suggestRegistry = workspace && wsReady && workspace.files.some((f) => f.path === catalogPath || f.path.split('/').slice(1).join('/') === catalogPath) ? workspace : null;

  // Autosave starts again when a value of the session changes, so this one is kept between renders.
  const { path: docPath, name: docName, from: docFrom, outside } = docs.schema;
  const sessionDoc = useMemo(() => ({ path: docPath, name: docName, released, from: docFrom, outside }), [docPath, docName, released, docFrom, outside]);
  const session: Session = {
    schemaText: docs.schema.text, savedText: docs.schema.saved, doc: sessionDoc, draft: docs.draft,
    dataText: docs.data.text, dataSaved: docs.data.saved, dataPath, dataList: docs.chosenList, dataReload: docs.reloadPath !== undefined,
    theme, helpOpen: layout.sideOpen, sideTab: layout.sideTab, designOpen: layout.designOpen, dataOpen: layout.dataOpen, designView: layout.designView,
  };

  // For a new version. The registry page asks by itself when it has unsaved changes.
  const reloadApp = async () => {

    const lost = lostOnReload({ saved: saveSession(session), dirty: docs.dirty, ...cand.kept });

    if (!lost.length || await askUser({ title: 'Reload now?', message: `This would lose ${lost.join(', and ')}. Save first, or reload later.`, confirmLabel: 'Reload anyway', danger: true }) === 'confirm') {

      location.reload();

    }

  };

  useAutosave(session, () => notify('Your changes to this data are too large to keep in the browser. Save the file (Ctrl+S) before you close the page.', 'err'));

  useEffect(() => {

    document.title = `${docs.dirty.schema ? '● ' : ''}${docs.schema.name} · Viasat Schema Hub`;

  }, [docs.schema.name, docs.dirty.schema]);

  // ── actions ─────────────────────────────────────────────
  const openRegistry = async (what: 'registry' | 'promote' | 'add' = 'registry') => {

    if (!isFolderAccessSupported()) {

      notify('The ADF Registry is read from a local folder, which needs Chrome or Edge.', 'err'); return;

    }

    // Pick up changes made outside the app since it was read.
    if (!registryDirty) {

      registry.reload();

    }

    if (what === 'registry') {

      registrySeen.current = true; setDialog(null); setPage('registry');

    } else if (!registryDirty) {

      setDialog(what);

    } else if (await askUser({ title: 'Unsaved registry changes', message: 'Save or undo your changes to the registry before you add or release a schema.', confirmLabel: 'Go to the registry' }) === 'confirm') {

      setPage('registry');

    }

  };

  const openCandidates = () => {

    if (!isFolderAccessSupported()) {

      notify('The change requests are read from a local folder, which needs Chrome or Edge.', 'err'); return;

    }

    setPage('candidates');

    // The question comes straight after the click, as the browser only allows it then.
    if (registry.needsAccess) {

      registry.reconnect();

    }

  };

  // Opens the schema that change requests are checked with, at one of the places that name them.
  const showInSchema = (version: string, path: Seg[]) => messages.attempt(async () => {

    const draft = cand.schemas[version];

    // A draft is not in the registry. It opens as a file, so that it can be changed and saved.
    if (draft?.draft && registry.ws) {

      const key = `outside:${registry.ws.name}/${draft.path}`;

      // Read again when it is open already, as it can have changed on disk; not over unsaved changes.
      if ((docs.dirty.schema && listKey(docs.schema) === key) || await docs.openOutside({ path: draft.path, name: fileName(draft.path) }, { ws: registry.ws, label: registry.ws.name })) {

        setToShow({ key, path });

      }

      return;

    }

    const at = `${joinPath(cand.type.released, version)}/`;

    for (const s of catalog?.schemas ?? []) {

      const v = s.versions.find((x) => x.version === version && x.source_path?.startsWith(at));

      if (v) {

        if ((released?.schema === s.id && released.version === version) || await docs.openVersion(s, v)) {

          setToShow({ key: `registry:${s.id} ${version}`, path });

        }

        return;

      }

    }

    throw new Error(`Schema ${version} is not in the registry, so it cannot be opened from here`);

  });

  // Once that schema is in the editor.
  useEffect(() => {

    const key = released ? `registry:${released.schema} ${released.version}` : listKey(docs.schema);

    if (toShow && key === toShow.key) {

      setToShow(null); setPage('work'); nav.selectPath(toShow.path, true);

    }

  }, [toShow, released, docs.schema, nav, setPage]);

  // Without a data folder yet, the one in the root folder is used too.
  const chooseRoot = () => messages.attempt(async () => {

    const root = await registry.choose();
    const data = root && !workspace ? await root.folder(DEFAULT_DATA_FOLDER) : null;

    if (data) {

      await data.scan();
      await folder.switchFolder(data);

    }

  });

  const closeSettings = () => {

    setDialog(null); setGitSeen((n) => n + 1);

  };

  const openAirlines = () => {

    if (!isFolderAccessSupported()) {

      notify('The airline files are kept in a local folder, which needs Chrome or Edge.', 'err'); return;

    }

    setPage('airlines');

  };

  // From the app name: also leaves a task that was started on that page.
  const openStart = () => {

    setStartVisit((n) => n + 1); setPage('start');

  };

  const openCheck = () => {

    // Without folders, one file at a time.
    if (!isFolderAccessSupported()) {

      void docs.openFile('data'); return;

    }

    setPage('files'); schemaFolder.refresh();

    // The folder question comes straight after the click, as the browser only allows it then.
    if (wsNeedsAccess) {

      folder.reconnectFolder();

    } else if (!workspace) {

      folder.openFolder();

    }

  };

  const changeDraft = (to: Draft) => {

    if (to === docs.draft) {

      return;

    }

    // More than the note about $schema: ask whether to rewrite the schema too.
    if (schema.syntaxOk && migrate(schema.parsed, docs.draft, to).notes.length > 1) {

      setMigrating({ to, switchOnly: true });

    } else {

      docs.switchDraft(to);

    }

  };

  const makeSample = async (mode: 'all' | 'required') => {

    if (await docs.newData(pretty(generateSample(schema.parsed, schema.parsed, { mode })))) {

      layout.setDataOpen(true); layout.setTab('data');
      notify('Sample data generated');

    }

  };

  // Compares a text with the schema in the editor.
  const compare = (label: string, text: string) => setDiff({ title: `Compare · ${docs.schema.path}`, left: { label, text }, right: { label: 'Editor', text: docs.schema.text } });

  const compareWithSaved = () => messages.attempt(async () => {

    const { path } = docs.schema;

    if (!path || !workspace || !wsReady) {

      throw new Error('Save the schema to a file first to compare it');

    }

    compare(`${path} (on disk)`, await workspace.read(path));

  });

  const [comparing, setComparing] = useState(false);
  const [fixing, setFixing] = useState<{ fix: Fix; message: string; text: string } | null>(null);
  const canExport = check.current && result.dataProblems.length > 0;

  const exportErrors = (kind: ExportKind) => messages.attempt(async () => {

    const text = docs.data.text;
    const problems = await check.allProblems();
    const { path, name } = docs.data, use = schema.none ? '' : schemaName;

    if (await saveLocalFile(exportName(path ? fileName(path) : name, use, kind), exportText(kind, [{ file: path ?? (name || 'Unsaved data'), errors: exportedErrors(problems, text) }], use))) {

      notify(`Saved ${count(problems.length, 'error')}`);

    }

  });

  const setData = (text: string) => docs.setText('data', text);
  const history = useDataHistory(docs.data.text, setData);
  const commands = useCommands({ canExport, exportErrors, docs, schema, layout, nav, hasErrors: result.dataProblems.length > 0, openFolder: folder.openFolder, openPalette: () => setPaletteOpen(true),
    openRegistry, openAirlines, openCandidates, openCheck, compareWithSaved, makeSample, changeDraft, askMigrate: () => setMigrating({ to: docs.draft === '2020-12' ? 'draft-07' : '2020-12', switchOnly: false }) });

  // ── page ────────────────────────────────────────────────
  const folderProps = { workspace, needsAccess: wsNeedsAccess, supported: isFolderAccessSupported(), files: wsFiles, onOpenFolder: folder.openFolder, onReconnect: folder.reconnectFolder, showSplit, onShowSplit: setShowSplit };
  const paneTabs = [['data', 'Data', docs.dirty.data, dataName], ['code', 'Schema', docs.dirty.schema, schema.none ? 'No schema' : schemaName], ['design', 'Design', false, '']] as const;
  const common = { docs, schema, layout, nav, commands };

  const splitterAfter = (k: PaneKey) => {

    const next = visible[visible.indexOf(k) + 1];
    return visible.includes(k) && next && <Splitter dir="h" label={`Resize the ${k} panel`} share={layout.shareOf(k, next)} onDrag={layout.resize(k, next)} />;

  };

  const resizeResults = (y: number) => {

    const r = workRef.current!.getBoundingClientRect();
    setProblemsH(Math.min(r.height - MIN_WORK, Math.max(MIN_RESULTS, r.bottom - y)));

  };

  useEffect(() => {

    const el = workRef.current!;
    const ro = new ResizeObserver(() => setWorkH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();

  }, []);

  return (
    <div className="app">
      <Toolbar page={page} registryDirty={registryDirty} active={layout.active} sideOpen={layout.sideOpen} theme={theme} menus={commands.menus}
        data={{ name: dataName, path: docs.data.path, dirty: docs.dirty.data }}
        schema={{ name: schema.none ? 'No schema' : schemaName, path: docs.schema.path ?? (outside ? `${outside.folder}/${outside.path}` : released?.path), dirty: docs.dirty.schema }}
        onPage={(to) => (to === 'start' ? openStart() : to === 'registry' ? openRegistry() : to === 'airlines' ? openAirlines() : to === 'candidates' ? openCandidates() : setPage(to))} onFocus={nav.focusPanel}
        onToggleSide={() => layout.setSideOpen(!layout.sideOpen)} onToggleTheme={layout.toggleTheme} onPalette={() => setPaletteOpen(true)} note={note.has ? { open: note.isOpen, toggle: note.toggle } : undefined} />

      <NewVersionBanner ready={newVersion.ready} onReload={reloadApp} onLater={newVersion.later} />
      {workspace && wsNeedsAccess && (
        <div className="banner folder-banner">
          <FolderOpen size={14} />
          <span>Your folder “{workspace.name}” is remembered, but the browser needs your OK to use it. If offered, choose <strong>Allow on every visit</strong> to stop being asked.</span>
          <button className="primary" onClick={folder.reconnectFolder}>Reconnect</button>
        </div>
      )}

      {note.isOpen && <PageNote page={page} onClose={note.toggle} />}
      {page === 'start' && (
        <StartPage key={startVisit} {...folderProps} registry={registry} registryTodo={registryTodo} recent={recent} onRecent={docs.openRecent} onClearRecent={clearRecent} current={nothingOpen(session) ? '' : dataPath ? fileName(dataPath) : schema.none ? 'your data' : schemaName}
          onCheck={openCheck} onCreate={docs.startCreate} onSingleFile={async () => {

            await docs.openFile('data'); setDialog('infer');

          }} onRegistry={() => openRegistry()} onRequests={openCandidates} onAirlines={openAirlines} checkNote={several.done ? `Last result: ${several.done.files.filter((f) => f.ok).length} of ${count(several.done.files.length, 'file')} match` : ''} onSample={docs.startSample} onContinue={() => setPage('work')} />
      )}
      {page === 'airlines' && <AirlinePage {...folderProps} air={air} onBack={openStart} schemaName={schema.none ? '' : schemaName} schemaPath={docs.schema.path} onEdit={() => {

        setPage('work'); nav.focusPanel('schema');

      }} onSave={() => docs.save('schema')} onPromote={() => openRegistry('promote')} />}
      {page === 'files' && <CheckFilesPage {...folderProps} several={several} schemaFolder={schemaFolder} onBack={openStart} unsaved={docs.dirty.schema ? listKey(docs.schema) : undefined}
        onOpen={(path, use) => docs.startCheck({ path, name: fileName(path) }, use.value)} />}
      {page === 'candidates' && <CandidatesPage cand={cand} root={registry} suggest={suggestRegistry} data={folderProps} onSettings={() => setDialog('settings')} onShow={showInSchema} />}
      {registrySeen.current && <RegistryPage reg={registry} suggest={suggestRegistry} active={page === 'registry'} theme={theme} onDirty={setRegistryDirty} onOpenVersion={docs.openVersion} places={places.places}
        onOpenRequests={(type, key) => {

          cand.choose(type, key); openCandidates();

        }}
        onRenamed={(from, to) => cand.type.id === from && cand.choose(to)}
        confirm={async (title, message, confirmLabel) => await askUser({ title, message, confirmLabel, danger: true }) === 'confirm'} />}
      <div className="body" style={page === 'work' ? undefined : { display: 'none' }}>
        <main className="work" ref={workRef}>
          <h1 className="sr-only">Workspace</h1>
          {hasData && (!schema.none || result.dataErrors > 0) && <ResultBanner result={result} checking={check.checking} groups={check.groups} listName={check.listName} onCauses={() => layout.setTab('data')} onProblem={nav.revealData} />}
          {narrow && (
            <div className="pane-tabs" role="tablist" aria-label="Panels">
              {paneTabs.map(([k, label, changed, name]) => (
                <button key={k} role="tab" aria-selected={layout.pane === k} className={layout.pane === k ? 'active' : ''} onClick={() => layout.setPane(k)}>{label}{name && <span className="tab-file" title={name}>{name}</span>}{changed && <span className="dot" role="img" aria-label="Unsaved changes" title="Unsaved changes" />}</button>
              ))}
            </div>
          )}
          <div className="panes">
            <DesignPane {...common} marks={check.marks} />
            {splitterAfter('design')}
            <DataPane {...common} history={history} schemaName={schemaName} check={check} registry={registry} folderName={workspace?.name} onOpenRegistry={() => openRegistry()} />
            {splitterAfter('data')}
            <SchemaPane {...common} check={check} onDraft={changeDraft} />
          </div>
          {!check.compact && <Splitter dir="v" label="Resize the results" share={problemsH / (workH || problemsH)} onDrag={resizeResults} />}
          <div style={{ height: check.compact ? undefined : problemsH }} className={`problems-wrap ${check.compact ? 'compact' : ''}`}>
            <ProblemsPanel result={result} checking={check.checking} tab={layout.tab} onTab={layout.setTab} hasData={hasData} noSchema={schema.none} compact={check.compact} current={nav.currentError}
              groups={check.groups}
              onSchemaProblem={nav.revealSchema} onDataProblem={nav.revealData} onShowRule={nav.showRule} onExplain={nav.openHelp} onForget={nav.forgetError} canExport={canExport} onExport={exportErrors} onCompare={() => setComparing(true)} onFixAll={(g) => messages.attempt(async () => {

                // The list can hold only the first errors; this needs all of them.
                const { text } = docs.data, all = groupProblems(await check.allProblems()).find((x) => x.key === g.key);
                const fix = all && fixFor(all, schema.value, parseJson(text).value);
                fix ? setFixing({ fix, message: g.message, text }) : notify('This cannot be corrected in one go', 'err');

              })} />
          </div>
        </main>
        {layout.sideOpen && <Sidebar tab={layout.sideTab} inUse={layout.sideUsed} onUse={layout.onUseSide} onTab={layout.setSideTab} onClose={() => layout.setSideOpen(false)} panels={{
          inspector: () => <Inspector key={nav.selected.id} usages={usagesOf(schema.value, nav.selected.path)} node={nav.selected} value={schema.value} draft={docs.draft} readOnly={!schema.syntaxOk}
            apply={nav.apply} onSelectPath={(p) => nav.selectPath(p)} onHelp={nav.openHelp} onGoToRef={nav.goToRef} onShowInCode={(p) => nav.selectPath(p, true)} />,
          git: () => <GitPanel key={gitSeen} workspace={workspace} ready={wsReady} docPath={docs.schema.path} unsaved={docs.dirty.schema || (docs.dirty.data && !!docs.data.path)} onSave={docs.saveAll}
            onFolderChanged={docs.reloadFromDisk} notify={notify} onCompare={(c, text) => compare(`${c.oid.slice(0, 7)} · ${c.message.split('\n')[0]}`, text)}
            onRestore={(c, text) => {

              docs.setText('schema', text); notify(`Loaded ${c.oid.slice(0, 7)} into the editor. Save to keep it.`);

            }} />,
          files: () => <FilesPanel {...folderProps} schemaPath={docs.schema.path} dataPath={docs.data.path} onRefresh={folder.refreshFiles} onOpenFile={docs.openWsFile} />,
          help: () => <HelpPanel draft={docs.draft} focus={nav.focusKw} onClose={() => layout.setSideOpen(false)} />,
        }} />}
      </div>

      {dialog === 'new' && <NewDialog draft={docs.draft} onPick={(id) => docs.newFromTemplate(id)} onClose={() => setDialog(null)} />}
      {dialog === 'save' && workspace && <SaveDialog kind="schema" workspace={workspace} onClose={() => setDialog(null)}
        initial={docs.schema.path ?? (docs.schema.from && docs.schema.from === air.main ? air.suggestedPath() : docs.schema.name === 'Untitled' ? '' : docs.schema.name.replace(/\s+/g, '-').toLowerCase())}
        onSave={async (path, ws) => {

          // Only what was chosen: a guess is made again for each file.
          if (await docs.saveAs('schema', path, ws) && docs.chosenList !== undefined) {

            rememberList(path, docs.chosenList);

          }

        }} />}
      {dialog === 'save-data' && workspace && <SaveDialog kind="data" workspace={workspace} initial={docs.data.path ?? ''} onSave={(path, ws) => docs.saveAs('data', path, ws)} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <SettingsDialog root={registry} suggest={suggestRegistry} registryDirty={registryDirty} schemas={schemaFolder} places={places} onChooseRoot={chooseRoot} attempt={messages.attempt} onClose={closeSettings}
        data={{ label: workspace?.name ?? '', files: wsFiles.filter((f) => f.kind === 'data').length, needsAccess: wsNeedsAccess, onChoose: folder.openFolder, onReconnect: folder.reconnectFolder }} />}
      {dialog === 'git-settings' && <GitSettingsDialog initial={loadGitSettings()} onClose={closeSettings} onSave={(s) => {

        saveGitSettings(s); closeSettings();

      }} onForget={() => {

        saveGitSettings({ ...loadGitSettings(), token: '' }); closeSettings();

      }} />}
      {dialog === 'infer' && <InferDialog dataText={docs.data.text} draft={docs.draft} onApply={docs.newInferred} onClose={() => setDialog(null)} />}
      {dialog === 'optimise' && <SchemaOptimiser name={schemaName} notify={notify} onClose={() => setDialog(null)}
        request={{ schemaText: docs.schema.text, dataText: docs.data.text, listId, draft: docs.draft, externals: check.externals, baseUri: schema.baseUri }}
        onCompare={(text) => setDiff({ title: `Compare · ${schemaName}`, left: { label: 'Original', text: pretty(schema.parsed) }, right: { label: 'Optimised', text } })}
        onShow={(path) => {

          setDialog(null); nav.selectPath(path, true);

        }}
        onApply={(text) => {

          docs.setText('schema', text); setDialog(null); nav.clearSelection(); notify('The optimised schema is in the editor. Save to keep it, or press Ctrl+Z in the editor to go back.');

        }} />}
      {dialog === 'add' && <AddSchemaDialog reg={registry} suggest={suggestRegistry} name={docs.schema.path ? fileName(docs.schema.path) : docs.schema.name} schemaValue={schema.value} onAdded={docs.stopOffer} onPromote={() => setDialog('promote')}
        onOpenRegistry={() => openRegistry()} onClose={() => setDialog(null)} />}
      {dialog === 'promote' && <PromoteDialog reg={registry} places={places.places} suggest={suggestRegistry} doc={docs.schema} schemaValue={schema.value} folder={folderProps} cand={cand}
        schema={{ text: docs.schema.text, draft: docs.draft, externals: check.externals, baseUri: schema.baseUri }}
        valid={schema.syntaxOk && check.schemaErrors === 0 && result.schemaUsable}
        checking={!check.current || (hasData && result.loadingRefs)}
        data={!hasData || result.dataValid === null ? null : { ok: result.dataValid,
          fails: result.entries ? `${result.entries.invalid} of ${result.entries.total} entries do not match` : 'the open data does not match', text: result.entries
            ? `${result.entries.total - result.entries.invalid} of ${result.entries.total} entries in the open data are valid`
            : result.dataValid ? 'The open data is valid' : `The open data has ${count(result.dataErrors, 'error')}` }}
        release={air.release} onPromoted={(id, name) => {

          if (docs.chosenList !== undefined) {

            rememberList(`registry:${id}`, docs.chosenList);

          }

          air.onReleased(name); docs.stopOffer();

        }} onOpenRegistry={() => openRegistry()} onClose={() => setDialog(null)} />}
      {migrating && <MigrateDialog value={schema.parsed} from={docs.draft} initialTo={migrating.to} onClose={() => setMigrating(null)}
        onSwitchOnly={migrating.switchOnly ? (to) => {

          docs.switchDraft(to); setMigrating(null);

        } : undefined}
        onApply={(value, to) => {

          docs.setDraft(to); docs.setText('schema', pretty(value)); setMigrating(null); nav.clearSelection(); notify(`Migrated to ${draftLabel(to)}`);

        }} />}
      {comparing && <CompareDialog dataName={docs.data.path ? fileName(docs.data.path) : 'the open data'} dataPath={docs.data.path ?? docs.data.name} files={wsReady ? wsFiles.filter((f) => f.kind === 'data') : []}
        read={(path) => workspace!.read(path)} checkOther={check.checkOther} allProblems={check.allProblems} onClose={() => setComparing(false)}
        onProblem={(p) => {

          setComparing(false); nav.revealData(p);

        }} />}
      {fixing && <FixAllDialog fix={fixing.fix} message={fixing.message} onClose={() => setFixing(null)}
        onApply={(changes) => {

          setFixing(null);

          if (docs.data.text !== fixing.text) {

            notify('The data has changed in the meantime, so nothing was done. Try again.', 'err'); return;

          }

          history.change(applyFixes(fixing.text, changes));
          notify(`Changed ${count(changes.length, 'place')}. Save to keep it, or press Ctrl+Z in the data to go back.`);

        }} />}
      {messages.ask && <ConfirmDialog ask={messages.ask} />}
      {paletteOpen && <CommandPalette commands={[...commands.commands, ...commands.lookups()]} onClose={() => setPaletteOpen(false)} />}
      {diff && <DiffDialog title={diff.title} left={diff.left} right={diff.right} theme={theme} onClose={() => setDiff(null)} />}
      <div className="toasts">
        <div role="alert">
          {messages.failure && <div className="toast err">{messages.failure}<button className="icon" aria-label="Dismiss" title="Dismiss" onClick={messages.dismiss}><X size={14} /></button></div>}
        </div>
        <div role="status">{messages.notice && <div className="toast">{messages.notice}</div>}</div>
      </div>
      <div className="sr-only" role="status">{check.spoken}</div>
    </div>
  );

}
