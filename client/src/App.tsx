// ----------------------------------------------------------------------------------
//  Name:    App.tsx
//  Author:  Mark Casey
//
//  Purpose: Main application shell: toolbar, design/code/data panes, sidebar, dialogs and
//           the state that keeps the design view, code editor and validation in sync.
//
//  Exported API:
//   • App()                        → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen, GitBranch, FilePlus2, FolderOpen, Download, Files, Moon, Save, Sun, Upload, WandSparkles, AlertTriangle,
  GitCompare, ListTree, Workflow,
  ChevronLeft, ChevronRight, MoreHorizontal, Network, FlaskConical, Rocket, PanelRight, SlidersHorizontal, X, Plus, PackagePlus, Wrench,
} from 'lucide-react';
import { EntryForm } from './components/EntryForm';
import { DiagramView } from './components/DiagramView';
import { CommandPalette, type Command } from './components/CommandPalette';
import { DiffDialog, type Side } from './components/DiffDialog';
import { KEYWORDS } from './lib/keywords';
import type { TreeNode } from './lib/schema-model';
import { InferDialog, MigrateDialog } from './components/ToolDialogs';
import { generateSample } from './lib/sample';
import { migrate } from './lib/migrate';
import { baseUriFor, usageCounts, usagesOf } from './lib/refs';
import { isEmptySchema, loadSession, nothingOpen, rememberedList, rememberList, type Doc, type SideTab } from './lib/session';
import { findAnchorPath, typedPath } from './lib/schema-paths';
import { useAutosave } from './hooks/use-autosave';
import { useExternals } from './hooks/use-externals';
import { useMedia } from './hooks/use-media';
import { useRegistry } from './hooks/use-registry';
import { useWorkspace } from './hooks/use-workspace';
import { Status } from './components/Status';
import { MenuButton, type MenuItem } from './components/MenuButton';
import { Toolbar } from './components/Toolbar';
import { JsonEditor, type JsonEditorHandle } from './components/JsonEditor';
import { ProblemsPanel } from './components/ProblemsPanel';
import { HelpPanel } from './components/HelpPanel';
import { ConfirmDialog, NewDialog, SaveDialog, type Ask } from './components/Dialogs';
import { FilesPanel } from './components/FilesPanel';
import { GitPanel } from './components/GitPanel';
import { StartPage, type SchemaChoice } from './components/StartPage';
import { PromoteDialog } from './components/PromoteDialog';
import { RegistryPage } from './components/RegistryPage';
import { Splitter } from './components/Splitter';
import { DesignView, type Op } from './components/DesignView';
import { Inspector } from './components/Inspector';
import { DRAFTS, detectDraft, draftUri, type Draft } from './lib/drafts';
import { parseJson, validateAll, type Problem, type ValidationResult } from './lib/validator';
import { createValidationClient } from './lib/validation-client';
import { decodePointer, findKey, keywordAt, nodeRange, pathAt, schemaPathRange, walk } from './lib/json-paths';
import { configureJson, DATA_URI, SCHEMA_URI } from './lib/monaco';
import { otherVersion, type CatalogSchema, type CatalogVersion } from './lib/registry';
import { findSampleLists, guessList } from './lib/sample-lists';
import { TEMPLATES } from './lib/templates';
import { isFolderAccessSupported, type Workspace, type WorkspaceFile } from './lib/workspace';
import { openLocalFile, saveLocalFile } from './lib/files';
import { buildTree, idOf, indexTree, isObj, nodeForPath, typeInfo, type Seg } from './lib/schema-model';
import { addDefinition, addProperty, setAt } from './lib/schema-edits';

// Text as the editors hold it, with \n line endings.
const plain = (t: string) => t.replace(/\r\n/g, '\n');
const pretty = (v: unknown) => JSON.stringify(v, null, 2);

type Page = 'start' | 'work' | 'registry';
// Below this width one panel is shown at a time.
const NARROW = '(max-width: 1000px)';
type PaneKey = 'design' | 'code' | 'data';

export default function App() {

  const initial = useMemo(loadSession, []);
  const [page, setPage] = useState<Page>(() => (nothingOpen(initial) ? 'start' : 'work'));
  const [registryDirty, setRegistryDirty] = useState(false);
  const registrySeen = useRef(false);               // the page is made on the first visit and then kept
  const [schemaText, setSchemaText] = useState(initial.schemaText);
  const [dataText, setDataText] = useState(initial.dataText);
  const [draft, setDraft] = useState<Draft>(initial.draft);
  const [doc, setDoc] = useState<Doc>(initial.doc);
  const [savedText, setSavedText] = useState(initial.savedText);
  const [theme, setTheme] = useState(initial.theme);
  const [sideOpen, setSideOpen] = useState(() => initial.helpOpen && !window.matchMedia(NARROW).matches);
  const [sideTab, setSideTab] = useState<SideTab>(initial.sideTab ?? 'files');
  const [designOpen, setDesignOpen] = useState(initial.designOpen ?? false);
  const [dataOpen, setDataOpen] = useState(initial.dataOpen ?? true);
  // Small schemas are checked at once; a large one waits for the worker rather than block start-up.
  const [result, setResult] = useState<ValidationResult>(() => (initial.schemaText.length < 50_000
    ? validateAll(initial.schemaText, initial.dataText, initial.draft, undefined, undefined, initial.dataList)
    : { schemaProblems: [], dataProblems: [], schemaUsable: false, dataValid: null, dataErrors: 0, entries: null, loadingRefs: true }));
  const validator = useMemo(() => createValidationClient(setResult), []);

  useEffect(() => () => validator.dispose(), [validator]);
  const [tab, setTab] = useState<'schema' | 'data'>('data');
  const [dialog, setDialog] = useState<'new' | 'save' | 'save-data' | 'infer' | 'promote' | null>(null);
  const [migrating, setMigrating] = useState<{ to: Draft; switchOnly: boolean } | null>(null);
  const [dataView, setDataView] = useState<'json' | 'form'>('json');
  const [designView, setDesignView] = useState<'tree' | 'diagram'>(initial.designView ?? 'tree');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [diff, setDiff] = useState<{ title: string; left: Side; right: Side } | null>(null);
  const [dataPath, setDataPath] = useState<string | undefined>(initial.dataReload ? undefined : initial.dataPath);
  const [dataSaved, setDataSaved] = useState(initial.dataSaved ?? '');
  // The list whose entries the schema describes, as chosen by the user or remembered; '' = the
  // whole document, undefined = work it out.
  const [chosenList, setChosenList] = useState(initial.dataList);
  const [currentError, setCurrentError] = useState<string>();
  // A large data file from the last visit, to be read again once the folder is available.
  const [reloadPath, setReloadPath] = useState(initial.dataReload ? initial.dataPath : undefined);

  const [toast, setToast] = useState('');
  const [failure, setFailure] = useState('');        // stays until dismissed
  const [focusKw, setFocusKw] = useState<string>();
  const [crumb, setCrumb] = useState<(string | number)[]>([]);
  const [weights, setWeights] = useState<Record<PaneKey, number>>({ design: 1, code: 1, data: 1 });
  const [problemsH, setProblemsH] = useState(180);
  const narrow = useMedia(NARROW);
  const [pane, setPane] = useState<PaneKey>('data');      // the panel in use: what Save works on
  const active = pane === 'data' ? 'data' : 'schema';

  // The sidebar would cover the only panel.
  useEffect(() => {

    if (narrow) {

      setSideOpen(false);

    }

  }, [narrow]);
  const [dropTarget, setDropTarget] = useState<'schema' | 'data' | null>(null);
  const [selPath, setSelPath] = useState<Seg[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);

  const schemaEd = useRef<JsonEditorHandle>(null);
  const dataEd = useRef<JsonEditorHandle>(null);
  const workRef = useRef<HTMLDivElement>(null);
  const paneRefs = useRef<Partial<Record<PaneKey, HTMLElement | null>>>({});
  const dirty = schemaText !== savedText;
  const dataDirty = dataPath !== undefined && dataText !== dataSaved;
  // Also true for data that is in no file yet, such as pasted text.
  const dataUnsaved = dataDirty || (!!dataText.trim() && dataText !== dataSaved);

  // Parsed schema; the design view keeps showing the last valid structure while the text has syntax errors.
  const parsed = useMemo(() => parseJson(schemaText), [schemaText]);
  const lastGood = useRef<unknown>(parsed.value);
  const syntaxOk = parsed.errors.length === 0;

  if (syntaxOk) {

    lastGood.current = parsed.value;

  }

  const schemaValue = lastGood.current;
  const noSchema = syntaxOk && isEmptySchema(parsed.value);
  const baseUri = baseUriFor(schemaValue, doc.path);
  const tree = useMemo(() => buildTree(schemaValue, draft), [schemaValue, draft]);
  const index = useMemo(() => indexTree(tree), [tree]);
  const selected = nodeForPath(index, selPath) ?? tree;

  const notify = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {

    if (kind === 'err') {

      setFailure(text); return;

    }

    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? '' : t)), 3200);

  }, []);

  const folder = useWorkspace(notify, () => {

    setSideOpen(true); setSideTab('files');

  });
  const { workspace, wsNeedsAccess, wsFiles, setWsFiles, wsReady, openFolder, switchFolder, reconnectFolder, refreshFiles, ensureFolder } = folder;
  const registry = useRegistry(notify);
  const externals = useExternals({ schemaText, value: syntaxOk ? parsed.value : undefined, baseUri, workspace: wsReady ? workspace : null, files: wsFiles, docPath: doc.path });

  // The lists in the data, and the one being checked if this data has it.
  const settledData = useDeferredValue(dataText);
  const { lists, dataValue } = useMemo(() => {

    const d = parseJson(settledData);
    return { lists: d.errors.length ? [] : findSampleLists(d.value), dataValue: d.value };

  }, [settledData]);
  const listId = useMemo(() => chosenList ?? guessList(schemaValue, dataValue, lists), [chosenList, schemaValue, dataValue, lists]);
  const list = lists.find((l) => l.id === listId);

  const chooseList = (id: string) => {

    setChosenList(id);
    const key = doc.path ?? (doc.released && `registry:${doc.released.schema}`);

    if (key) {

      rememberList(key, id);

    }

  };

  // Reads the large data file of the last visit again, unless other data was put in meanwhile.
  useEffect(() => {

    if (!reloadPath || !workspace || !wsReady) {

      return;

    }

    setReloadPath(undefined);

    if (dataText) {

      return;

    }

    workspace.read(reloadPath).then((t) => {

      setDataText(t); setDataPath(reloadPath); setDataSaved(t);

    }, () => notify(`${reloadPath} is no longer in the folder.`, 'err'));

  }, [reloadPath, workspace, wsReady]);

  useEffect(() => {

    // Validation runs in a worker; configuring Monaco's schema is cheap.
    const t = setTimeout(() => {

      validator.validate(schemaText, dataText, draft, externals, baseUri, listId);
      // Suggestions in the Data panel need a schema for the whole document.
      configureJson(draft, syntaxOk && !list ? parsed.value : null);

    }, 150);
    return () => clearTimeout(t);

  }, [schemaText, dataText, draft, externals, baseUri, listId, list?.id]);

  const usages = useMemo(() => usageCounts(schemaValue), [schemaValue]);

  useAutosave({ schemaText, dataText, draft, doc, savedText, theme, helpOpen: sideOpen, sideTab, designOpen, dataOpen, designView, dataPath: dataPath ?? reloadPath,
    dataSaved, dataList: chosenList, dataReload: reloadPath !== undefined },
  () => notify('Your changes to this data are too large to keep in the browser. Save the file (Ctrl+S) before you close the page.', 'err'));

  useEffect(() => {

    document.documentElement.dataset.theme = theme;

  }, [theme]);
  useEffect(() => {

    document.title = `${dirty ? '● ' : ''}${doc.name} · Schema Explorer`;

  }, [doc.name, dirty]);

  //
  // Problems mapped onto tree nodes, so the design view can flag them.
  //
  const marks = useMemo(() => {

    const m = new Map<string, 'error' | 'warning'>();

    const mark = (segs: string[], sev: 'error' | 'warning') => {

      const n = nodeForPath(index, typedPath(schemaValue, segs));

      if (n && m.get(n.id) !== 'error') {

        m.set(n.id, sev);

      }

    };

    for (const p of result.schemaProblems) {

      mark(decodePointer(p.path), p.severity);

    }

    for (const p of result.dataProblems) {

      if (p.schemaPath) {

        mark(decodePointer(p.schemaPath).slice(0, -1), 'error');

      }

    }

    return m;

  }, [result, index, schemaValue]);

  // Asks a question in an in-app dialog; resolves with the answer.
  const askUser = (q: Omit<Ask, 'resolve'>) => new Promise<'save' | 'confirm' | 'cancel'>((resolve) => {

    setAsk({ ...q, resolve: (a) => {

      setAsk(null); resolve(a);

    } });

  });

  // Resolves true when it is fine to replace the schema: no changes, saved, or discarded.
  const confirmDiscard = async (): Promise<boolean> => {

    if (!dirty) {

      return true;

    }

    const canSave = !!doc.path && wsReady;
    const a = await askUser({ title: 'Unsaved changes', confirmLabel: 'Discard changes', danger: true, canSave,
      message: `${doc.path ?? 'This schema'} has changes that are not saved.${canSave ? ' Save them first?' : ' Discard them?'}` });

    if (a === 'save' && workspace && doc.path) {

      try {

        await workspace.write(doc.path, schemaText); setSavedText(schemaText); return true;

      } catch (e) {

        notify((e as Error).message, 'err'); return false;

      }

    }

    return a === 'confirm';

  };

  const confirmDiscardData = async (): Promise<boolean> => {

    if (!dataUnsaved) {

      return true;

    }

    const canSave = !!dataPath && wsReady;
    const a = await askUser({ title: 'Unsaved changes', confirmLabel: 'Discard changes', danger: true, canSave,
      message: dataPath ? `${dataPath} has changes that are not saved.${canSave ? ' Save them first?' : ' Discard them?'}`
        : 'The JSON in the Data panel is not saved in a file. To keep it, cancel and use “Save data as” in the Data panel.' });

    if (a === 'save' && workspace && dataPath) {

      try {

        await workspace.write(dataPath, dataText); setDataSaved(dataText); return true;

      } catch (e) {

        notify((e as Error).message, 'err'); return false;

      }

    }

    return a === 'confirm';

  };

  const newSchema = async () => {

    // A template brings its own sample data, so both panels are replaced.
    if (await confirmDiscard() && await confirmDiscardData()) {

      setDialog('new');

    }

  };

  const loadSchema = (text: string, d: Doc, saved: string) => {

    const detected = detectDraft(parseJson(text).value);

    if (detected) {

      setDraft(detected);

    }

    setSchemaText(text); setDoc(d); setSavedText(saved); setSelPath([]); setPage('work'); setPane('code');
    const key = d.path ?? (d.released && `registry:${d.released.schema}`);
    setChosenList(key ? rememberedList(key) : undefined);

  };

  const changeDraft = (d: Draft) => {

    if (d === draft) {

      return;

    }

    if (syntaxOk && migrate(parsed.value, draft, d).notes.length > 1) {

      return setMigrating({ to: d, switchOnly: true });

    }

    switchDraft(d);

  };

  const switchDraft = (d: Draft) => {

    setDraft(d); setMigrating(null);

    if (syntaxOk && isObj(parsed.value) && '$schema' in parsed.value) {

      setSchemaText(setAt(schemaText, ['$schema'], draftUri(d)));

    }

  };

  const newFromTemplate = (id: string) => {

    const t = TEMPLATES.find((x) => x.id === id)!;
    const schema = pretty(t.build(draft)), sample = t.sample !== undefined ? pretty(t.sample) : '';
    setSchemaText(schema); setDataText(sample); setDataPath(undefined); setDataSaved(sample);
    setDoc({ name: 'Untitled' }); setSavedText(schema); setDialog(null); setSelPath([]); setPage('work'); setChosenList(undefined);

  };

  const openWsFile = async (file: WorkspaceFile, as: 'schema' | 'data') => {

    if (await (as === 'schema' ? confirmDiscard() : confirmDiscardData())) {

      await loadWsFile(file, as);

    }

  };

  // Opens a file without asking about unsaved changes. Resolves true when it worked.
  const loadWsFile = async (file: WorkspaceFile, as: 'schema' | 'data'): Promise<boolean> => {

    if (!workspace) {

      return false;

    }

    try {

      const text = await workspace.read(file.path);

      if (as === 'schema') {

        loadSchema(text, { path: file.path, name: file.name }, text);

      } else {

        setDataText(text); setDataPath(file.path); setDataSaved(text); setDataOpen(true); setTab('data'); setPage('work'); setPane('data');

      }

      if (narrow) {

        setSideOpen(false);

      }

      return true;

    } catch (e) {

      notify(`${file.path}: ${(e as Error).message}`, 'err'); return false;

    }

  };

  const openRegistry = async (what: 'registry' | 'promote' = 'registry') => {

    if (!isFolderAccessSupported()) {

      return notify('The ADF Registry is read from a local folder, which needs Chrome or Edge.', 'err');

    }

    // Pick up changes made outside the app since it was read.
    if (!registryDirty) {

      registry.reload();

    }

    if (what === 'registry') {

      registrySeen.current = true; setDialog(null); setPage('registry');

    } else if (!registryDirty) {

      setDialog('promote');

    } else if (await askUser({ title: 'Unsaved registry changes', message: 'Save or undo your changes to the registry before you promote a schema.', confirmLabel: 'Go to the registry' }) === 'confirm') {

      setPage('registry');

    }

  };

  // Opens a released schema to check data against, or to start a new version from.
  const openVersion = async (s: CatalogSchema, v: CatalogVersion) => {

    if (await confirmDiscard()) {

      await loadVersion(s, v);

    }

  };

  const loadVersion = async (s: CatalogSchema, v: CatalogVersion) => {

    if (!registry.ws || !registry.file || !v.source_path) {

      return;

    }

    try {

      const text = await registry.ws.read(registry.file.root + v.source_path);
      loadSchema(text, { name: `${s.id} ${v.version}`, released: { schema: s.id, version: v.version, path: v.source_path } }, text);
      setDialog(null);

    } catch (e) {

      notify(`${v.source_path}: ${(e as Error).message}`, 'err');

    }

  };

  // After a clone or pull: re-read the file list and the open files. Unsaved edits are kept.
  const reloadFromDisk = async () => {

    if (!workspace) {

      return;

    }

    const files = await workspace.scan();
    setWsFiles([...files]);
    const present = new Set(files.map((f) => f.path));

    if (doc.path) {

      if (present.has(doc.path)) {

        const t = await workspace.read(doc.path);
        setSavedText(t);

        if (!dirty) {

          setSchemaText(t);

        }

      } else {

        setDoc({ name: doc.name }); setSavedText('');
        notify(`${doc.path} is no longer in the folder; the editor keeps its text unsaved.`, 'err');

      }

    }

    if (dataPath && present.has(dataPath)) {

      const t = await workspace.read(dataPath);
      setDataSaved(t);

      if (!dataDirty) {

        setDataText(t);

      }

    }

  };

  // ── saving ──────────────────────────────────────────────
  const writeFile = async (ws: Workspace, path: string, text: string) => {

    await ws.write(path, text);

    if (!ws.exists(path)) {

      setWsFiles([...await ws.scan()]);

    }

  };

  // When the save went to a folder outside the open one, that folder becomes the open one. The other
  // document is detached from its file, so a later Save cannot write it into the wrong folder.
  const saveSchemaAs = async (path: string, ws: Workspace) => {

    try {

      await writeFile(ws, path, schemaText);

      if (ws !== workspace) {

        await switchFolder(ws); setDataPath(undefined); setDataSaved('');

      }

      setDoc({ path, name: path.split('/').pop()! }); setSavedText(schemaText); setDialog(null); rememberList(path, listId);
      setWsFiles([...await ws.scan()]);
      notify(`Saved ${path}`);

    } catch (e) {

      notify((e as Error).message, 'err');

    }

  };

  const saveDataAs = async (path: string, ws: Workspace) => {

    try {

      await writeFile(ws, path, dataText);

      if (ws !== workspace) {

        await switchFolder(ws); setDoc({ name: doc.name }); setSavedText('');

      }

      setDataPath(path); setDataSaved(dataText); setDialog(null);
      notify(`Saved ${path}`);

    } catch (e) {

      notify((e as Error).message, 'err');

    }

  };

  // Ctrl+S: the panel in use. Asks for a name the first time.
  const save = async () => {

    const path = active === 'data' ? dataPath : doc.path;

    if (!path || !isFolderAccessSupported()) {

      return saveAs(active);

    }

    const ws = await ensureFolder();

    if (!ws) {

      return;

    }

    try {

      if (active === 'data') {

        await ws.write(path, dataText); setDataSaved(dataText);

      } else {

        await ws.write(path, schemaText); setSavedText(schemaText);

      }

      setWsFiles([...await ws.scan()]);
      notify(`Saved ${path}`);

    } catch (e) {

      notify((e as Error).message, 'err');

    }

  };

  // Both files, before a commit.
  const saveAll = async () => {

    if (!isFolderAccessSupported()) {

      return download();

    }

    const ws = await ensureFolder();

    if (!ws) {

      return;

    }

    try {

      if (dataDirty && dataPath) {

        await ws.write(dataPath, dataText); setDataSaved(dataText);

      }

      if (!doc.path) {

        return setDialog('save');

      }

      await ws.write(doc.path, schemaText); setSavedText(schemaText);
      setWsFiles([...await ws.scan()]);
      notify(`Saved ${doc.path}${dataDirty && dataPath ? ` and ${dataPath}` : ''}`);

    } catch (e) {

      notify((e as Error).message, 'err');

    }

  };

  const saveAs = async (kind: 'schema' | 'data') => {

    if (!isFolderAccessSupported()) {

      return kind === 'schema' ? download() : saveLocalFile(dataPath?.split('/').pop() ?? 'data.json', dataText).catch((e) => notify(e.message, 'err'));

    }

    if (await ensureFolder()) {

      setDialog(kind === 'schema' ? 'save' : 'save-data');

    }

  };

  // ── start page ──────────────────────────────────────────
  const startCheck = async (data: WorkspaceFile, choice: SchemaChoice) => {

    if (await confirmDiscardData() && await confirmDiscard() && await loadWsFile(data, 'data')) {

      await ('file' in choice ? loadWsFile(choice.file, 'schema') : loadVersion(choice.schema, choice.version));

    }

  };

  const startCreate = async (data: WorkspaceFile) => {

    if (await confirmDiscardData() && await loadWsFile(data, 'data')) {

      setDialog('infer');

    }

  };

  const startSample = async () => {

    if (await confirmDiscard() && await confirmDiscardData()) {

      newFromTemplate('person');

    }

  };

  const openFile = async (target: 'schema' | 'data') => {

    if (!(await (target === 'schema' ? confirmDiscard() : confirmDiscardData()))) {

      return;

    }

    try {

      const f = await openLocalFile();

      if (!f) {

        return;

      }

      if (target === 'schema') {

        loadSchema(f.text, { name: f.name.replace(/\.json$/i, '') }, plain(f.text));

      } else {

        setDataText(plain(f.text)); setDataPath(undefined); setDataSaved(plain(f.text)); setTab('data'); setDataOpen(true); setPage('work');

      }

    } catch (e) {

      notify((e as Error).message, 'err');

    }

  };

  const download = async () => {

    try {

      if (await saveLocalFile(doc.path ? doc.name : `${doc.name || 'schema'}.schema.json`, schemaText)) {

        notify('Saved to disk');

      }

    } catch (e) {

      notify((e as Error).message, 'err');

    }

  };

  const dropProps = (target: 'schema' | 'data') => ({
    onDragOver: (e: React.DragEvent) => {

      if (e.dataTransfer.types.includes('Files')) {

        e.preventDefault(); setDropTarget(target);

      }

    },
    onDragLeave: () => setDropTarget(null),
    onDrop: async (e: React.DragEvent) => {

      const f = e.dataTransfer.files[0];

      if (!f) {

        return;

      }

      e.preventDefault(); setDropTarget(null);
      let text: string;

      try {

        text = plain(await f.text());

      } catch {

        // A dropped folder ends up here.
        return notify(`${f.name} could not be read. Drop a single JSON file, or use Open folder.`, 'err');

      }

      if (target === 'schema') {

        if (await confirmDiscard()) {

          loadSchema(text, { name: f.name.replace(/\.json$/i, '') }, text);

        }

      } else if (await confirmDiscardData()) {

        // A dropped file is not in the folder: detach the old path so Save cannot overwrite it.
        setDataText(text); setDataPath(undefined); setDataSaved(text); setTab('data');

      }

    },
  });

  // The results panel shrinks to one line when there is nothing to list. Waiting a moment keeps
  // the layout still while typing passes through invalid JSON.
  const clean = result.schemaProblems.length === 0 && result.dataProblems.length === 0;
  const [compact, setCompact] = useState(clean);
  const [spoken, setSpoken] = useState('');         // the result, for screen readers

  useEffect(() => {

    const t = window.setTimeout(() => {

      setCompact(clean);
      const count = (n: number) => `${n} error${n === 1 ? '' : 's'}`;
      setSpoken(noSchema ? '' : schemaErrors ? `Schema: ${count(schemaErrors)}` : result.dataErrors ? `Data: ${count(result.dataErrors)}` : result.dataValid ? 'The data is valid' : 'The schema is valid');

    }, 1000);

    return () => window.clearTimeout(t);

  }, [clean, result]);

  // ── design <-> code sync ────────────────────────────────
  const rangeOfPath = (path: Seg[]) => {

    const t = parseJson(schemaText).tree;

    if (!path.length) {

      return { offset: 0, length: 1 };

    }

    const segs = path.map(String);
    const key = findKey(t, segs.slice(0, -1), segs[segs.length - 1]);
    return key ? { offset: key.offset, length: key.length } : nodeRange(walk(t, segs).node);

  };

  const selectPath = (path: Seg[], focusCode = false) => {

    setSelPath(path);

    const r = rangeOfPath(path);

    if (focusCode) {

      setPane('code');

    }

    setTimeout(() => schemaEd.current?.reveal(r.offset, r.length, focusCode), focusCode ? 30 : 0);

  };

  const goToRef = (ref: string) => {

    if (!ref.startsWith('#')) {

      let uri = ref;

      try {

        uri = new URL(ref, baseUri).href;

      } catch { /* keep */ }

      const ext = externals[uri.split('#')[0]];

      const file = ext?.status === 'ok' && ext.path ? wsFiles.find((x) => x.path === ext.path) : undefined;

      if (file) {

        openWsFile(file, 'schema'); return;

      }

      if (/^https?:/.test(uri)) {

        window.open(uri, '_blank', 'noopener'); return;

      }

      return notify(ext?.error ?? 'Cannot resolve this reference', 'err');

    }

    if (!ref.startsWith('#/')) {

      const target = findAnchorPath(schemaValue, ref.slice(1));
      return target ? selectPath(target) : notify(`Anchor ${ref} not found`, 'err');

    }

    const path = typedPath(schemaValue, decodePointer(ref));

    if (!nodeForPath(index, path) || nodeForPath(index, path)!.path.length !== path.length) {

      return notify(`Cannot find ${ref}`, 'err');

    }

    selectPath(path);

  };

  const apply = (op: Op) => {

    if (!syntaxOk) {

      return notify('Fix the JSON syntax errors before editing in the design view', 'err');

    }

    const r = op(schemaText, parsed.value);

    if (!r) {

      return;

    }

    if (typeof r === 'string') {

      setSchemaText(r); return;

    }

    if ('error' in r) {

      return notify(r.error, 'err');

    }

    setSchemaText(r.text);

    if (r.select) {

      setSelPath(r.select);

      if (r.rename) {

        setRenaming(idOf(r.select));

      }

    }

  };

  const genSample = async (mode: 'all' | 'required') => {

    const sample = pretty(generateSample(parsed.value, parsed.value, { mode }));

    if (!(await confirmDiscardData())) {

      return;

    }

    // Detach the file that was open, so Save cannot replace it with the sample.
    setDataText(sample); setDataPath(undefined); setDataSaved(sample); setDataOpen(true); setTab('data');
    notify('Sample data generated');

  };

  const onSchemaCursor = (offset: number) => {

    const path = pathAt(schemaText, offset);
    // A cursor between two properties has an empty last step.
    setCrumb(path.filter((x) => x !== ''));
    const kw = keywordAt(schemaText, offset, draft);

    if (kw) {

      setFocusKw(kw);

    }

    const n = nodeForPath(index, path);

    if (n && n.id !== idOf(selPath)) {

      setSelPath(n.path);

    }

  };

  const toggleData = () => (narrow ? setPane('data') : setDataOpen(!dataOpen));

  // Shows a panel and puts the cursor in it.
  const focusPanel = (kind: 'data' | 'schema') => {

    setPane(kind === 'data' ? 'data' : 'code');

    if (kind === 'data') {

      setDataOpen(true);

    }

    setTimeout(() => (kind === 'data' ? dataEd : schemaEd).current?.focus(), 30);

  };

  const showSide = (t: SideTab) => {

    setSideOpen(true); setSideTab(t);

  };

  const toggleDesign = () => {

    if (narrow) {

      setDesignOpen(true); setPane('design'); return;

    }

    setDesignOpen(!designOpen);

    if (!designOpen && sideOpen) {

      setSideTab('inspector');

    }

  };

  const openHelp = (kw?: string) => {

    setSideOpen(true); setSideTab('help');

    if (kw) {

      setFocusKw(kw);

    }

  };

  useEffect(() => {

    const k = (e: KeyboardEvent) => {

      const mod = e.ctrlKey || e.metaKey;

      // The other pages use only the palette and the shortcuts that open something.
      if (page !== 'work' && !(mod && 'kpon'.includes(e.key.toLowerCase()))) {

        return;

      }

      if (mod && e.key.toLowerCase() === 'k') {

        e.preventDefault(); setPaletteOpen(true);

      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'p') {

        e.preventDefault(); setPaletteOpen(true);

      } else if (mod && e.key.toLowerCase() === 's') {

        e.preventDefault(); e.shiftKey ? saveAs(active) : save();

      } else if (mod && e.key.toLowerCase() === 'o') {

        e.preventDefault(); e.shiftKey ? openFolder() : openFile('schema');

      } else if (mod && e.altKey && e.key.toLowerCase() === 'n') {

        e.preventDefault(); newSchema();

      } else if (e.key === 'F1') {

        e.preventDefault();

        if (sideOpen && sideTab === 'help') {

          setSideOpen(false);

        } else {

          openHelp();

        }

      } else if (mod && e.key === '1') {

        e.preventDefault(); toggleDesign();

      } else if (mod && e.key === '2') {

        e.preventDefault(); toggleData();

      } else if (e.altKey && e.key === 'F8') {

        e.preventDefault(); goToError(e.shiftKey ? -1 : 1);

      }

    };

    const pal = () => setPaletteOpen(true);

    const help = () => {

      if (sideOpen && sideTab === 'help') {

        setSideOpen(false);

      } else {

        openHelp();

      }

    };

    window.addEventListener('keydown', k);
    window.addEventListener('se:palette', pal);
    window.addEventListener('se:help', help);

    return () => {

      window.removeEventListener('keydown', k); window.removeEventListener('se:palette', pal); window.removeEventListener('se:help', help);

    };

  });

  // ── comparison ──────────────────────────────────────────
  const compareWithSaved = async () => {

    if (!doc.path || !workspace || !wsReady) {

      return notify('Save the schema to a file first to compare it', 'err');

    }

    try {

      const onDisk = await workspace.read(doc.path);
      setDiff({ title: `Compare · ${doc.path}`, left: { label: `${doc.path} (on disk)`, text: onDisk }, right: { label: 'Editor', text: schemaText } });

    } catch (e) {

      notify((e as Error).message, 'err');

    }

  };

  // ── command palette ─────────────────────────────────────
  const allNodes = useMemo(() => {

    const out: TreeNode[] = [];

    const w = (n: TreeNode) => {

      out.push(n); n.children.forEach(w);

    };

    w(tree); return out;

  }, [tree]);
  const commands: Command[] = [
    { id: 'new', group: 'File', label: 'New schema from template…', keys: 'Ctrl+Alt+N', icon: <FilePlus2 size={14} />, run: newSchema },
    { id: 'open', group: 'File', label: 'Open schema file…', keys: 'Ctrl+O', icon: <FolderOpen size={14} />, run: () => openFile('schema') },
    { id: 'open-data', group: 'File', label: 'Open data file…', icon: <FolderOpen size={14} />, run: () => openFile('data') },
    { id: 'open-folder', group: 'File', label: 'Open folder…', keys: 'Ctrl+Shift+O', icon: <FolderOpen size={14} />, run: openFolder },
    { id: 'files', group: 'File', label: 'Show folder files', icon: <Files size={14} />, run: () => {

      setSideOpen(true); setSideTab('files');

    } },
    { id: 'save', group: 'File', label: `Save the ${active}`, keys: 'Ctrl+S', icon: <Save size={14} />, run: save },
    { id: 'save-as', group: 'File', label: 'Save schema as…', icon: <Save size={14} />, run: () => saveAs('schema') },
    { id: 'save-data-as', group: 'File', label: 'Save data as…', icon: <Save size={14} />, run: () => saveAs('data') },
    { id: 'download', group: 'File', label: 'Download schema', icon: <Download size={14} />, run: download },
    { id: 'compare-saved', group: 'File', label: 'Compare editor with file on disk', icon: <GitCompare size={14} />, run: compareWithSaved },
    { id: 'v-design', group: 'View', label: designOpen ? 'Hide Design view' : 'Show Design view', keys: 'Ctrl+1', icon: <Network size={14} />, run: toggleDesign },
    { id: 'v-tree', group: 'View', label: 'Show design as a tree', icon: <ListTree size={14} />, run: () => {

      setDesignView('tree'); setDesignOpen(true);

    } },
    { id: 'v-diagram', group: 'View', label: 'Show design as a diagram', icon: <Workflow size={14} />, run: () => {

      setDesignView('diagram'); setDesignOpen(true);

    } },
    { id: 'v-data', group: 'View', label: dataOpen ? 'Hide data panel' : 'Show data panel', keys: 'Ctrl+2', icon: <FlaskConical size={14} />, run: toggleData },
    { id: 'v-form', group: 'View', label: 'Show data as form', icon: <FlaskConical size={14} />, run: () => {

      setDataOpen(true); setDataView('form');

    } },
    { id: 'v-side', group: 'View', label: sideOpen ? 'Hide sidebar' : 'Show inspector', icon: <PanelRight size={14} />, run: () => {

      if (sideOpen) {

        setSideOpen(false);

      } else {

        setSideOpen(true); setSideTab('inspector');

      }

    } },
    { id: 'v-help', group: 'View', label: 'Keyword help', keys: 'F1', icon: <BookOpen size={14} />, run: () => openHelp() },
    { id: 'v-theme', group: 'View', label: theme === 'dark' ? 'Light theme' : 'Dark theme', icon: theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />, run: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
    { id: 'e-prop', group: 'Edit', label: 'Add property to selection', keys: 'Ins', icon: <Plus size={14} />, run: () => apply((t, v) => addProperty(t, v, selected.role === 'group' ? [] : selected.path)) },
    { id: 'e-def', group: 'Edit', label: 'Add definition', icon: <PackagePlus size={14} />, run: () => apply((t, v) => addDefinition(t, v, draft)) },
    { id: 'e-format', group: 'Edit', label: 'Format schema', icon: <WandSparkles size={14} />, run: () => schemaEd.current?.format() },
    { id: 'e-format-data', group: 'Edit', label: 'Format data', icon: <WandSparkles size={14} />, run: () => dataEd.current?.format() },
    { id: 't-infer', group: 'Tools', label: 'Generate schema from JSON…', icon: <Wrench size={14} />, run: () => setDialog('infer') },
    { id: 't-sample', group: 'Tools', label: 'Generate sample data', icon: <Wrench size={14} />, run: () => genSample('all') },
    { id: 't-sample-req', group: 'Tools', label: 'Generate sample data (required only)', icon: <Wrench size={14} />, run: () => genSample('required') },
    { id: 't-migrate', group: 'Tools', label: 'Migrate to another draft…', icon: <Wrench size={14} />, run: () => setMigrating({ to: draft === '2020-12' ? 'draft-07' : '2020-12', switchOnly: false }) },
    { id: 't-registry', group: 'Tools', label: 'ADF Registry', icon: <Wrench size={14} />, run: () => openRegistry() },
    { id: 't-promote', group: 'Tools', label: 'Promote schema to the registry…', icon: <Rocket size={14} />, run: () => openRegistry('promote') },
    ...DRAFTS.filter((d) => d.id !== draft).map((d) => ({ id: `draft-${d.id}`, group: 'Draft', label: `Switch to ${d.label}`, icon: <Wrench size={14} />, run: () => changeDraft(d.id) })),
    ...allNodes.filter((n) => n.role !== 'root').map((n) => ({
      id: `node-${n.id}`, group: 'Go to', label: n.label, detail: '#' + n.path.map((x) => '/' + x).join(''), searchOnly: true,
      icon: <span className={`tpill t-${n.role === 'group' ? 'group' : typeInfo(n.schema).kind}`} />, run: () => selectPath(n.path),
    })),
    ...KEYWORDS.filter((k) => k.drafts.includes(draft)).map((k) => ({
      id: `kw-${k.name}`, group: 'Help', label: `Help: ${k.name}`, detail: k.summary, searchOnly: true, icon: <BookOpen size={14} />, run: () => openHelp(k.name),
    })),
  ];

  const revealSchema = (p: Problem) => {

    setPane('code');
    // Wait a tick if the editor is being shown.
    setTimeout(() => schemaEd.current?.reveal(p.offset, p.length), 30);

  };

  const revealData = (p: Problem) => {

    setCurrentError(p.id); setTab('data'); setDataOpen(true); setPane('data'); setDataView('json');
    // Wait a tick if the editor is being shown.
    setTimeout(() => dataEd.current?.reveal(p.offset, p.length), 30);

  };

  const errorAt = result.dataProblems.findIndex((p) => p.id === currentError);

  const goToError = (step: 1 | -1) => {

    const n = result.dataProblems.length;

    if (n) {

      revealData(result.dataProblems[errorAt < 0 ? (step > 0 ? 0 : n - 1) : (errorAt + step + n) % n]);

    }

  };

  const showRule = (p: Problem) => {

    const r = schemaPathRange(parseJson(schemaText).tree, p.schemaPath!);
    const segs = decodePointer(p.schemaPath).slice(0, -1);
    setSelPath(typedPath(schemaValue, segs));

    setPane('code');
    setTimeout(() => schemaEd.current?.reveal(r.offset, r.length), 30);

    if (p.keyword) {

      setFocusKw(p.keyword);

    }

  };

  const jumpToCrumb = (i: number) => selectPath(crumb.slice(0, i + 1), true);

  // ── layout ──────────────────────────────────────────────
  const visible: PaneKey[] = narrow ? [pane] : [...(designOpen ? ['design' as const] : []), ...(dataOpen ? ['data' as const] : []), 'code'];

  const resize = (a: PaneKey, b: PaneKey) => (x: number) => {

    const ra = paneRefs.current[a]!.getBoundingClientRect(), rb = paneRefs.current[b]!.getBoundingClientRect();
    const total = ra.width + rb.width, px = Math.min(total - 220, Math.max(220, x - ra.left));
    const sum = weights[a] + weights[b];
    setWeights({ ...weights, [a]: (sum * px) / total, [b]: (sum * (total - px)) / total });

  };

  const paneStyle = (k: PaneKey) => (visible.includes(k) ? { flex: `${weights[k]} 1 0` } : { display: 'none' });

  const splitterAfter = (k: PaneKey) => {

    const i = visible.indexOf(k); return i >= 0 && i < visible.length - 1 ? <Splitter dir="h" label={`Resize the ${k} panel`} onDrag={resize(k, visible[i + 1])} /> : null;

  };

  const schemaErrors = result.schemaProblems.filter((p) => p.severity === 'error').length;
  const schemaWarnings = result.schemaProblems.length - schemaErrors;
  const hasData = dataText.trim().length > 0;
  const { released } = doc;
  const schemaName = released ? `${released.schema} ${released.version}` : doc.path?.split('/').pop() ?? doc.name;
  const suggestRegistry = workspace && wsReady && workspace.files.some((f) => /^([^/]+\/)?registry\/catalog\.json$/.test(f.path)) ? workspace : null;
  const canUse = syntaxOk && !noSchema;
  // Promote stands out when there is something new and correct to release.
  const canPromote = canUse && schemaErrors === 0 && (!released || dirty);
  const sideItem = (t: SideTab, label: string): MenuItem => ({ label, checked: sideOpen && sideTab === t, run: () => (sideOpen && sideTab === t ? setSideOpen(false) : showSide(t)) });
  const menus: { file: MenuItem[][]; view: MenuItem[][]; tools: MenuItem[][] } = {
    file: [
      [
        { label: 'Open folder…', icon: <FolderOpen size={14} />, keys: 'Ctrl+Shift+O', run: openFolder },
        { label: 'Open a data file…', run: () => openFile('data') },
        { label: 'Open a schema file…', keys: 'Ctrl+O', run: () => openFile('schema') },
        { label: 'New schema…', icon: <FilePlus2 size={14} />, keys: 'Ctrl+Alt+N', run: newSchema },
      ],
      [
        { label: 'Save data as…', icon: <Save size={14} />, disabled: !hasData, run: () => saveAs('data') },
        { label: 'Save schema as…', icon: <Save size={14} />, run: () => saveAs('schema') },
      ],
    ],
    view: [
      [
        { label: 'Design view', checked: designOpen, keys: 'Ctrl+1', run: toggleDesign },
        { label: 'Data panel', checked: dataOpen, keys: 'Ctrl+2', run: toggleData },
      ],
      [sideItem('files', 'Files'), sideItem('inspector', 'Inspector'), sideItem('help', 'Keyword help'), sideItem('git', 'Git')],
    ],
    tools: [
      [{ label: designOpen ? 'Hide Design view' : 'Show Design view', icon: <Network size={14} />, run: toggleDesign }],
      [
        { label: 'Generate schema from JSON…', run: () => setDialog('infer') },
        { label: 'Generate sample data', disabled: !canUse, run: () => genSample('all') },
        { label: 'Generate sample data (required only)', disabled: !canUse, run: () => genSample('required') },
      ],
      [{ label: 'Migrate to another draft…', disabled: !canUse, run: () => setMigrating({ to: draft === '2020-12' ? 'draft-07' : '2020-12', switchOnly: false }) }],
      [
        { label: 'ADF Registry', run: () => openRegistry() },
        { label: 'Promote schema to the registry…', disabled: !canUse, run: () => openRegistry('promote') },
      ],
    ],
  };
  const paneProps = (k: PaneKey) => ({ onPointerDownCapture: () => setPane(k), onFocusCapture: () => setPane(k) });
  const schemaStatus = noSchema ? null : <Status ok={schemaErrors === 0} warn={schemaWarnings} okText="Valid schema" badText={`${schemaErrors} error${schemaErrors === 1 ? '' : 's'}`} onClick={() => setTab('schema')} />;

  return (
    <div className="app">
      <Toolbar page={page} registryDirty={registryDirty} active={active} sideOpen={sideOpen} theme={theme} menus={menus}
        data={{ name: dataPath?.split('/').pop() ?? reloadPath?.split('/').pop() ?? (hasData ? 'Unsaved data' : 'No data'), path: dataPath, dirty: dataUnsaved }}
        schema={{ name: noSchema ? 'No schema' : schemaName, path: doc.path ?? released?.path, dirty }}
        onPage={(to) => (to === 'registry' ? openRegistry() : setPage(to))} onSave={save} onFocus={focusPanel}
        onToggleSide={() => setSideOpen(!sideOpen)} onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')} onPalette={() => setPaletteOpen(true)} />

      {workspace && wsNeedsAccess && (
        <div className="banner folder-banner">
          <FolderOpen size={14} />
          <span>Your folder “{workspace.name}” is remembered, but the browser needs your OK to use it. If offered, choose <strong>Allow on every visit</strong> to stop being asked.</span>
          <button className="primary" onClick={reconnectFolder}>Reconnect</button>
        </div>
      )}

      {page === 'start' && (
        <StartPage workspace={workspace} needsAccess={wsNeedsAccess} supported={isFolderAccessSupported()} files={wsFiles} registry={registry}
          current={nothingOpen({ ...initial, schemaText, dataText, draft, doc, dataPath: dataPath ?? reloadPath }) ? '' : dataPath?.split('/').pop() ?? (noSchema ? 'your data' : schemaName)}
          onOpenFolder={openFolder} onReconnect={reconnectFolder} onCheck={startCheck} onCreate={startCreate}
          onSingleFile={async (create) => {

            await openFile('data');

            if (create) {

              setDialog('infer');

            }

          }}
          onRegistry={() => openRegistry()} onSample={startSample} onContinue={() => setPage('work')} />
      )}
      {registrySeen.current && <RegistryPage reg={registry} suggest={suggestRegistry} active={page === 'registry'} theme={theme} onDirty={setRegistryDirty} onOpenVersion={openVersion}
        confirm={async (title, message, confirmLabel) => await askUser({ title, message, confirmLabel, danger: true }) === 'confirm'} />}
      <div className="body" style={page === 'work' ? undefined : { display: 'none' }}>
        <main className="work" ref={workRef}>
          {narrow && (
            <div className="pane-tabs" role="tablist" aria-label="Panels">
              {([['data', 'Data', dataUnsaved], ['code', 'Schema', dirty], ['design', 'Design', false]] as const).map(([k, label, changed]) => (
                <button key={k} role="tab" aria-selected={pane === k} className={pane === k ? 'active' : ''} onClick={() => setPane(k)}>{label}{changed && <span className="dot" title="Unsaved changes" />}</button>
              ))}
            </div>
          )}
          <div className="panes">
            <section className={`pane ${dropTarget === 'schema' ? 'drop' : ''}`} style={paneStyle('design')} ref={(el) => {

              paneRefs.current.design = el;

            }} {...dropProps('schema')} {...paneProps('design')}>
              <div className="pane-head">
                <span className="pane-title">Design</span>
                <div className="seg mini">
                  <button className={designView === 'tree' ? 'on' : ''} onClick={() => setDesignView('tree')} title="Indented tree"><ListTree size={12} /> Tree</button>
                  <button className={designView === 'diagram' ? 'on' : ''} onClick={() => setDesignView('diagram')} title="Boxes and arrows"><Workflow size={12} /> Diagram</button>
                </div>
                {syntaxOk && <div className="pane-actions">
                  <button className="ghost" onClick={() => apply((t, v) => addProperty(t, v, selected.role === 'group' ? [] : selected.path))} title="Add a property to the selected object (Insert)"><Plus size={14} /><span className="lbl">Property</span></button>
                  <button className="ghost" onClick={() => apply((t, v) => addDefinition(t, v, draft))} title="Add a reusable definition"><PackagePlus size={14} /><span className="lbl">Definition</span></button>
                </div>}
              </div>
              {!syntaxOk && <div className="banner warn"><AlertTriangle size={14} /> The schema has JSON syntax errors, so this is the last valid structure (read-only). Fix the errors in the code.</div>}
              {(() => {

                const dp = { usages, tree, draft, selectedId: selected.id, onSelect: (p: Seg[]) => selectPath(p), apply, marks, renaming, setRenaming,
                  onGoToRef: goToRef, readOnly: !syntaxOk, onUndo: () => schemaEd.current?.undo(), onRedo: () => schemaEd.current?.redo() };
                return designView === 'diagram' ? <DiagramView {...dp} /> : <DesignView {...dp} />;

              })()}
              {dropTarget === 'schema' && <div className="drop-hint"><Upload size={20} /> Drop to open schema</div>}
            </section>
            {splitterAfter('design')}
            <section className={`pane ${dropTarget === 'data' ? 'drop' : ''}`} style={paneStyle('data')} ref={(el) => {

              paneRefs.current.data = el;

            }} {...dropProps('data')} {...paneProps('data')}>
              <div className="pane-head">
                <span className="pane-title">Data</span>
                <div className="seg mini">
                  <button className={dataView === 'json' ? 'on' : ''} onClick={() => setDataView('json')}>JSON</button>
                  <button className={dataView === 'form' ? 'on' : ''} onClick={() => setDataView('form')}>Form</button>
                </div>
                {hasData && result.schemaUsable && (!noSchema || result.dataErrors > 0) && (
                  <Status ok={result.dataValid === true} okText="Valid" badText={`${result.dataErrors} error${result.dataErrors === 1 ? '' : 's'}`} onClick={() => setTab('data')} />
                )}
                <div className="pane-actions">
                  <button className="ghost" onClick={() => openFile('data')} title="Open data file"><FolderOpen size={14} /> Open</button>
                  <MenuButton compact label="More for the data" icon={<MoreHorizontal size={16} />} sections={[
                    [
                      { label: 'Format', icon: <WandSparkles size={14} />, disabled: !hasData, run: () => dataEd.current?.format() },
                      { label: 'Save data as…', icon: <Save size={14} />, disabled: !hasData, run: () => saveAs('data') },
                    ],
                    [{ label: 'Hide the Data panel', icon: <X size={14} />, keys: 'Ctrl+2', run: toggleData }],
                  ]} />
                </div>
              </div>
              <div className="check-bar">
                <label>Check
                  <select value={list?.id ?? ''} onChange={(e) => {

                    chooseList(e.target.value);

                  }} title="What the schema describes: the whole file, or each entry of a list in it">
                    <option value="">the whole file</option>
                    {lists.map((l) => <option key={l.id} value={l.id}>{l.label.startsWith('Each') ? l.label.replace(/^E/, 'e') : `each item in: ${l.label.replace(/^Inner array: /, '')}`} ({l.samples.length})</option>)}
                  </select>
                </label>
                <label>against
                  <select value={released ? `${released.schema}@${released.version}` : ''} title="The schema to check the data with" onChange={(e) => {

                    const [id, version] = e.target.value.split('@');
                    const s = registry.file?.catalog.schemas.find((x) => x.id === id);
                    const v = s?.versions.find((x) => x.version === version);

                    if (s && v) {

                      openVersion(s, v);

                    } else if (e.target.value === '+') {

                      openRegistry();

                    }

                  }}>
                    {!released && <option value="">{noSchema ? 'no schema yet' : schemaName}</option>}
                    {released && !registry.file && <option value={`${released.schema}@${released.version}`}>{schemaName}</option>}
                    {registry.file?.catalog.schemas.map((s) => (
                      <optgroup key={s.id} label={s.title}>
                        {s.versions.map((v) => (
                          <option key={v.version} value={`${s.id}@${v.version}`} disabled={!v.source_path || registry.missing.has(v.source_path) || !!otherVersion(v)}>{s.id} {v.version}{v.version === s.latest_version ? ' (latest)' : ''}</option>
                        ))}
                      </optgroup>
                    ))}
                    {!registry.file && <option value="+">Released versions: open the registry…</option>}
                  </select>
                </label>
                {result.dataProblems.length > 0 && (
                  <div className="error-nav">
                    <button className="icon" onClick={() => goToError(-1)} title="Previous error (Shift+Alt+F8)" aria-label="Previous error"><ChevronLeft size={14} /></button>
                    <span>{errorAt < 0 ? '' : `${errorAt + 1} of `}{result.dataProblems.length} error{result.dataProblems.length === 1 ? '' : 's'}</span>
                    <button className="icon" onClick={() => goToError(1)} title="Next error (Alt+F8)" aria-label="Next error"><ChevronRight size={14} /></button>
                  </div>
                )}
              </div>
              {reloadPath && !dataText && <div className="banner">{workspace?.name ?? 'The folder'} needs to be reconnected to load {reloadPath} again.</div>}
              {dataView === 'form' && <EntryForm schema={schemaValue} text={dataText} listId={list?.id ?? ''} problems={result.dataProblems} onChange={setDataText} />}
              <div className={dataView === 'form' ? 'hidden-editor' : 'editor-wrap'}>
                <JsonEditor ref={dataEd} label="Data JSON" uri={DATA_URI} value={dataText} onChange={setDataText} problems={result.dataProblems} theme={theme}
                  placeholder="Paste or drop a JSON document here to validate it…" />
              </div>
              {dropTarget === 'data' && <div className="drop-hint"><Upload size={20} /> Drop to validate this file</div>}
            </section>
            {splitterAfter('data')}
            <section className={`pane ${dropTarget === 'schema' ? 'drop' : ''}`} style={paneStyle('code')} ref={(el) => {

              paneRefs.current.code = el;

            }} {...dropProps('schema')} {...paneProps('code')}>
              <div className="pane-head">
                <span className="pane-title">Schema</span>
                {schemaStatus}
                <select className="draft-select" aria-label="JSON Schema draft" title="JSON Schema draft" value={draft} onChange={(e) => changeDraft(e.target.value as Draft)}>
                  {DRAFTS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
                <div className="pane-actions">
                  <button className={canPromote ? 'primary' : 'promote-btn'} onClick={() => openRegistry('promote')} disabled={!canUse} title="Add this schema to the ADF Registry"><Rocket size={13} /> Promote</button>
                  <MenuButton compact label="More for the schema" icon={<MoreHorizontal size={16} />} sections={[
                    [
                      { label: 'Format', icon: <WandSparkles size={14} />, run: () => schemaEd.current?.format() },
                      { label: 'Save schema as…', icon: <Save size={14} />, run: () => saveAs('schema') },
                      { label: 'Download', icon: <Download size={14} />, run: download },
                      { label: 'Compare with the file on disk', icon: <GitCompare size={14} />, disabled: !doc.path, run: compareWithSaved },
                    ],
                  ]} />
                </div>
              </div>
              <nav className="crumbs" aria-label="Position in the schema">
                <span className="crumbs-label">Position</span>
                <button onClick={() => selectPath([], true)}>{crumb.length ? '#' : 'top of the schema'}</button>
                {crumb.map((c, i) => <span key={i}><span className="sep">/</span><button onClick={() => jumpToCrumb(i)}>{String(c)}</button></span>)}
              </nav>
              {noSchema && (
                <div className="banner no-schema">
                  <span>No schema yet.</span>
                  <button className={hasData ? 'primary' : ''} onClick={() => setDialog('infer')}><WandSparkles size={14} /> Create from data</button>
                  <button onClick={() => {

                    setSideOpen(true); setSideTab('files');

                  }}><FolderOpen size={14} /> Open a file</button>
                  <button onClick={() => openRegistry()}>Released version</button>
                </div>
              )}
              <JsonEditor ref={schemaEd} label="Schema JSON" uri={SCHEMA_URI} value={schemaText} onChange={setSchemaText} problems={result.schemaProblems} theme={theme} onCursor={onSchemaCursor} />
              {dropTarget === 'schema' && <div className="drop-hint"><Upload size={20} /> Drop to open schema</div>}
            </section>
          </div>
          {!compact && <Splitter dir="v" label="Resize the results" onDrag={(y) => {

            const r = workRef.current!.getBoundingClientRect();
            setProblemsH(Math.min(r.height - 160, Math.max(80, r.bottom - y)));

          }} />}
          <div style={{ height: compact ? undefined : problemsH }} className={`problems-wrap ${compact ? 'compact' : ''}`}>
            <ProblemsPanel result={result} tab={tab} onTab={setTab} hasData={hasData} noSchema={noSchema} compact={compact} current={currentError}
              listName={list?.label.replace(/^(Inner array|Each entry in): /, '').replace(/^Top-level array$/, 'the top-level array')}
              onSchemaProblem={revealSchema} onDataProblem={revealData} onShowRule={showRule} onExplain={openHelp} onForget={() => setCurrentError(undefined)} />
          </div>
        </main>
        {sideOpen && (
          <aside className="side">
            <div className="side-tabs" role="tablist" aria-label="Sidebar">
              <button role="tab" aria-selected={sideTab === 'inspector'} className={sideTab === 'inspector' ? 'active' : ''} onClick={() => setSideTab('inspector')}><SlidersHorizontal size={14} /> Inspector</button>
              <button role="tab" aria-selected={sideTab === 'help'} className={sideTab === 'help' ? 'active' : ''} onClick={() => setSideTab('help')}><BookOpen size={14} /> Help</button>
              <button role="tab" aria-selected={sideTab === 'files'} className={sideTab === 'files' ? 'active' : ''} onClick={() => setSideTab('files')}><Files size={14} /> Files</button>
              <button role="tab" aria-selected={sideTab === 'git'} className={sideTab === 'git' ? 'active' : ''} onClick={() => setSideTab('git')}><GitBranch size={14} /> Git</button>
              <div className="spacer" />
              <button className="icon" onClick={() => setSideOpen(false)} title="Close sidebar" aria-label="Close sidebar"><X size={15} /></button>
            </div>
            {sideTab === 'inspector'
              ? <Inspector usages={usagesOf(schemaValue, selected.path)} onSelectPath={(p) => selectPath(p)} key={selected.id} node={selected} value={schemaValue} draft={draft} apply={apply} readOnly={!syntaxOk}
                onHelp={openHelp} onGoToRef={goToRef} onShowInCode={(p) => selectPath(p, true)} />
              : sideTab === 'git'
                ? <GitPanel workspace={workspace} ready={wsReady} docPath={doc.path} unsaved={dirty || dataDirty} onSave={saveAll} onFolderChanged={reloadFromDisk} notify={notify}
                  onCompare={(c, text) => setDiff({ title: `Compare · ${doc.path}`, left: { label: `${c.oid.slice(0, 7)} · ${c.message.split('\n')[0]}`, text }, right: { label: 'Editor', text: schemaText } })}
                  onRestore={(c, text) => {

                    setSchemaText(text); notify(`Loaded ${c.oid.slice(0, 7)} into the editor. Save to keep it.`);

                  }} />
                : sideTab === 'files'
                  ? <FilesPanel workspace={workspace} needsAccess={wsNeedsAccess} supported={isFolderAccessSupported()} files={wsFiles}
                    schemaPath={doc.path} dataPath={dataPath} onOpenFolder={openFolder} onReconnect={reconnectFolder} onRefresh={refreshFiles} onOpenFile={openWsFile} />
                  : <HelpPanel draft={draft} focus={focusKw} onClose={() => setSideOpen(false)} />}
          </aside>
        )}
      </div>

      {dialog === 'new' && <NewDialog draft={draft} onPick={newFromTemplate} onClose={() => setDialog(null)} />}
      {dialog === 'save' && workspace && <SaveDialog kind="schema" workspace={workspace}
        initial={doc.path ?? (doc.name === 'Untitled' ? '' : doc.name.replace(/\s+/g, '-').toLowerCase())} onSave={saveSchemaAs} onClose={() => setDialog(null)} />}
      {dialog === 'save-data' && workspace && <SaveDialog kind="data" workspace={workspace}
        initial={dataPath ?? ''} onSave={saveDataAs} onClose={() => setDialog(null)} />}
      {dialog === 'infer' && <InferDialog dataText={dataText} draft={draft} onClose={() => setDialog(null)}
        onApply={async (sch, id) => {

          if (!(await confirmDiscard())) {

            return;

          }

          // Always a new, unsaved document, so an existing file is never overwritten by accident.
          setSchemaText(pretty(sch)); setDoc({ name: (sch as { title?: string }).title || 'Untitled' }); setSavedText('');
          setChosenList(id || undefined); setSelPath([]); setDialog(null); notify('Schema created as a new document. Save it to write it to a file.');

        }} />}
      {dialog === 'promote' && <PromoteDialog reg={registry} suggest={suggestRegistry} doc={doc} schemaText={schemaText} schemaValue={schemaValue}
        valid={syntaxOk && schemaErrors === 0 && result.schemaUsable}
        data={!hasData || result.dataValid === null ? null : { ok: result.dataValid, text: result.entries
          ? `${result.entries.total - result.entries.invalid} of ${result.entries.total} entries in the open data are valid`
          : result.dataValid ? 'The open data is valid' : `The open data has ${result.dataErrors} error${result.dataErrors === 1 ? '' : 's'}` }}
        onPromoted={(id) => rememberList(`registry:${id}`, listId)} onOpenRegistry={() => openRegistry()} onClose={() => setDialog(null)} />}
      {migrating && <MigrateDialog value={parsed.value} from={draft} initialTo={migrating.to} onClose={() => setMigrating(null)}
        onSwitchOnly={migrating.switchOnly ? switchDraft : undefined}
        onApply={(sch, to) => {

          setDraft(to); setSchemaText(pretty(sch)); setMigrating(null); setSelPath([]); notify(`Migrated to ${DRAFTS.find((d) => d.id === to)!.label}`);

        }} />}
      {ask && <ConfirmDialog ask={ask} />}
      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
      {diff && <DiffDialog title={diff.title} left={diff.left} right={diff.right} theme={theme} onClose={() => setDiff(null)} />}
      <div className="toasts">
        <div role="alert">
          {failure && <div className="toast err">{failure}<button className="icon" aria-label="Dismiss" title="Dismiss" onClick={() => setFailure('')}><X size={14} /></button></div>}
        </div>
        <div role="status">{toast && <div className="toast">{toast}</div>}</div>
      </div>
      <div className="sr-only" role="status">{spoken}</div>
    </div>
  );

}
