// ----------------------------------------------------------------------------------
//  Name:    use-documents.ts
//  Author:  Mark Casey
//
//  Purpose: The two open documents, the schema and the data: their texts, where they are
//           saved, and opening, saving and replacing them without losing changes.
//
//  Exported API:
//   • Kind, OpenDoc                → types
//   • Documents                    → type
//   • useDocuments()               → Documents
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useState } from 'react';
import type { SchemaChoice } from '../components/StartPage';
import { detectDraft, draftUri, type Draft } from '../lib/drafts';
import { openLocalFile, saveLocalFile } from '../lib/files';
import type { CatalogSchema, CatalogVersion } from '../lib/registry';
import { setAt } from '../lib/schema-edits';
import { isObj } from '../lib/schema-model';
import { emptySchema, rememberedList, rememberList, type Doc, type Session } from '../lib/session';
import { TEMPLATES } from '../lib/templates';
import { fileName, plain, pretty } from '../lib/text';
import { parseJson } from '../lib/validator';
import { isFolderAccessSupported, type Workspace, type WorkspaceFile } from '../lib/workspace';
import type { Recent } from '../lib/recent';
import type { Layout } from './use-layout';
import type { Messages } from './use-messages';
import type { RegistryState } from './use-registry';
import type { useWorkspace } from './use-workspace';

// ── Types ──────────────────────────────────────────────────
export type Kind = 'schema' | 'data';

export interface OpenDoc extends Doc {
  text:  string;
  saved: string;          // the text as it is in the file
}

export type Documents = ReturnType<typeof useDocuments>;

interface Input {
  initial:  Session;
  messages: Messages;
  folder:   ReturnType<typeof useWorkspace>;
  registry: RegistryState;
  layout:   Layout;
  //
  // Another document was opened. focus: its panel becomes the one in use.
  //
  onOpened(kind: Kind, focus: boolean): void;
}

// ── Helpers ────────────────────────────────────────────────
const other = (kind: Kind): Kind => (kind === 'schema' ? 'data' : 'schema');

// Under which name the list to check is remembered for a schema; undefined for an unsaved one.
export const listKey = (d: Pick<Doc, 'path' | 'released'>) => d.path ?? (d.released && `registry:${d.released.schema}`);

// ── Hook ───────────────────────────────────────────────────
export function useDocuments({ initial, messages, folder, registry, layout, onOpened }: Input) {

  const { notify, attempt, askUser } = messages;
  const { workspace, wsReady, setWsFiles, switchFolder, ensureFolder } = folder;
  const { setDialog } = layout;
  const [docs, setDocs] = useState<Record<Kind, OpenDoc>>({
    schema: { ...initial.doc, text: initial.schemaText, saved: initial.savedText },
    data:   { name: '', path: initial.dataReload ? undefined : initial.dataPath, text: initial.dataText, saved: initial.dataSaved ?? '' },
  });
  const [draft, setDraft] = useState<Draft>(initial.draft);
  // The list whose entries the schema describes, as chosen by the user or remembered; '' = the
  // whole document, undefined = work it out.
  const [chosenList, setChosenList] = useState(initial.dataList);
  // A large data file from the last visit, to be read again once the folder is available.
  const [reloadPath, setReloadPath] = useState(initial.dataReload ? initial.dataPath : undefined);
  const { schema, data } = docs;

  // Data that is in no file yet, such as pasted text, counts as changed too.
  const dirty: Record<Kind, boolean> = {
    schema: schema.text !== schema.saved,
    data:   data.text !== data.saved && (data.path !== undefined || !!data.text.trim()),
  };

  const patch = useCallback((kind: Kind, p: Partial<OpenDoc>) => setDocs((d) => ({ ...d, [kind]: { ...d[kind], ...p } })), []);
  const setText = useCallback((kind: Kind, text: string) => patch(kind, { text }), [patch]);
  const replace = (kind: Kind, d: OpenDoc) => setDocs((all) => ({ ...all, [kind]: d }));

  // Reads the large data file of the last visit again, unless other data was put in meanwhile.
  useEffect(() => {

    if (!reloadPath || !workspace || !wsReady) {

      return;

    }

    setReloadPath(undefined);

    if (data.text) {

      return;

    }

    workspace.read(reloadPath).then((text) => patch('data', { text, path: reloadPath, saved: text }), () => notify(`${reloadPath} is no longer in the folder.`, 'err'));

  }, [reloadPath, workspace, wsReady, data.text, notify, patch]);

  // ── replacing ───────────────────────────────────────────
  // Resolves true when it is fine to replace a document: no changes, saved, or discarded.
  const confirmDiscard = async (kind: Kind): Promise<boolean> => {

    const { path, text } = docs[kind];

    if (!dirty[kind]) {

      return true;

    }

    const canSave = !!path && wsReady;
    const a = await askUser({ title: 'Unsaved changes', confirmLabel: 'Discard changes', danger: true, canSave,
      message: kind === 'data' && !path ? 'The JSON in the Data panel is not saved in a file. To keep it, cancel and use “Save data as” in the File menu.'
        : `${path ?? 'This schema'} has changes that are not saved.${canSave ? ' Save them first?' : ' Discard them?'}` });

    if (a === 'save' && workspace && path) {

      return attempt(async () => {

        await workspace.write(path, text); patch(kind, { saved: text });

      });

    }

    return a === 'confirm';

  };

  const confirmDiscardBoth = async () => await confirmDiscard('schema') && await confirmDiscard('data');

  // Shows another document, as it is in its file.
  const load = (kind: Kind, d: Omit<OpenDoc, 'saved'>) => {

    const text = plain(d.text);

    if (kind === 'schema') {

      const key = listKey(d);
      setDraft(detectDraft(parseJson(text).value) ?? draft);
      setChosenList(key ? rememberedList(key) : undefined);

    }

    replace(kind, { ...d, text, saved: text }); onOpened(kind, true);

  };

  // ── opening ─────────────────────────────────────────────
  // Opens a file without asking about unsaved changes. Resolves true when it worked.
  const loadFile = async (file: Pick<WorkspaceFile, 'path' | 'name'>, kind: Kind) => !!workspace && attempt(async () => {

    load(kind, { text: await workspace.read(file.path), path: file.path, name: file.name });

  }, file.path);

  const loadVersion = async (s: CatalogSchema, v: CatalogVersion) => {

    const { ws, file } = registry, path = v.source_path;

    if (ws && file && path) {

      await attempt(async () => {

        load('schema', { text: await ws.read(file.root + path), name: `${s.id} ${v.version}`, released: { schema: s.id, version: v.version, path } });
        setDialog(null);

      }, path);

    }

  };

  //
  // One of the files of the Airline files page. Its data is a single airline, so the whole file is
  // checked. Opening the schema keeps that page on screen.
  //
  const openToCheck = async (file: WorkspaceFile, kind: Kind) => {

    if (!(await confirmDiscard(kind)) || !workspace) {

      return;

    }

    if (kind === 'data') {

      await loadFile(file, 'data'); setChosenList(''); return;

    }

    await attempt(async () => {

      const text = await workspace.read(file.path);
      setDraft(detectDraft(parseJson(text).value) ?? draft); setChosenList('');
      replace('schema', { text, saved: text, path: file.path, name: file.name });

    }, file.path);

  };

  const openWsFile = async (file: WorkspaceFile, kind: Kind) => await confirmDiscard(kind) && await loadFile(file, kind);

  // Opens a released schema to check data against, or to start a new version from.
  const openVersion = async (s: CatalogSchema, v: CatalogVersion) => {

    if (await confirmDiscard('schema')) {

      await loadVersion(s, v);

    }

  };

  // A file from anywhere on the computer. It is not in the folder, so Save asks where to put it.
  const openText = (kind: Kind, name: string, text: string) => load(kind, { text, name: name.replace(/\.json$/i, '') });

  const openFile = async (kind: Kind) => {

    if (!(await confirmDiscard(kind))) {

      return;

    }

    await attempt(async () => {

      const f = await openLocalFile();

      if (f) {

        openText(kind, f.name, f.text);

      }

    });

  };

  const dropFile = async (kind: Kind, f: File) => {

    let text: string;

    try {

      text = await f.text();

    } catch {

      // A dropped folder ends up here.
      notify(`${f.name} could not be read. Drop a single JSON file, or use Open folder.`, 'err'); return;

    }

    if (await confirmDiscard(kind)) {

      openText(kind, f.name, text);

    }

  };

  // ── new documents ───────────────────────────────────────
  // A template brings its own sample data, so both documents are replaced.
  const newSchema = async () => {

    if (await confirmDiscardBoth()) {

      setDialog('new');

    }

  };

  const newFromTemplate = (id: string) => {

    const t = TEMPLATES.find((x) => x.id === id)!;
    const text = pretty(t.build(draft)), sample = t.sample !== undefined ? pretty(t.sample) : '';
    setDocs({ schema: { text, saved: text, name: 'Untitled' }, data: { text: sample, saved: sample, name: '' } });
    setChosenList(undefined); setDialog(null); onOpened('schema', false);

  };

  // Data made by the app. It belongs to no file, so Save cannot replace the one that was open.
  const newData = async (text: string) => {

    if (!(await confirmDiscard('data'))) {

      return false;

    }

    replace('data', { text, saved: text, name: '' });
    return true;

  };

  // Always a new, unsaved document, so an existing file is never overwritten by accident.
  const newInferred = async (value: object, listId: string) => {

    if (!(await confirmDiscard('schema'))) {

      return;

    }

    replace('schema', { text: pretty(value), saved: '', name: (value as { title?: string }).title || 'Untitled' });
    setChosenList(listId || undefined); setDialog(null); onOpened('schema', false);
    notify('Schema created as a new document. Save it to write it to a file.');

  };

  //
  // A schema made from the airline files of a main file, with the first of them as the data.
  //
  const newFromFiles = async (value: object, from: string, first: WorkspaceFile | undefined) => {

    if (!workspace || !(await confirmDiscardBoth())) {

      return;

    }

    const text = first ? await workspace.read(first.path) : '';
    setDocs({ schema: { text: pretty(value), saved: '', name: (value as { title?: string }).title || 'Untitled', from }, data: { text, saved: text, name: first?.name ?? '', path: first?.path } });
    setChosenList('');

  };

  // ── start page ──────────────────────────────────────────
  const startCheck = async (file: Pick<WorkspaceFile, 'path' | 'name'>, choice: SchemaChoice) => {

    if (await confirmDiscard('data') && await confirmDiscard('schema') && await loadFile(file, 'data')) {

      await ('file' in choice ? loadFile(choice.file, 'schema') : loadVersion(choice.schema, choice.version));

      // The data was opened to be checked, so that is the panel to show.
      layout.setPane('data');

    }

  };

  //
  // Opens the files of an earlier visit together. A panel that had no file is emptied, so what is
  // shown is what was remembered.
  //
  const openRecent = async (r: Recent) => {

    if (!(await confirmDiscardBoth())) {

      return;

    }

    const ws = await ensureFolder();

    if (!ws) {

      return;

    }

    if (ws !== workspace || ws.name !== r.folder) {

      notify(`These files are in the folder “${r.folder}”. Open that folder first.`, 'err'); return;

    }

    const { schema: s } = r;
    const version = s && 'released' in s ? s.released : undefined;
    const released = version && registry.file?.catalog.schemas.find((x) => x.id === version.schema);
    const found = released?.versions.find((v) => v.version === version?.version);

    if (version && !found) {

      notify(`${version.schema} ${version.version} is in the registry. Open the Registry page first, then try again.`, 'err'); return;

    }

    const file = (path: string) => ({ path, name: fileName(path) });

    if (r.data ? !(await loadFile(file(r.data), 'data')) : false) {

      return;

    }

    if (!r.data) {

      replace('data', { text: '', saved: '', name: '' });

    }

    if (released && found) {

      await loadVersion(released, found);

    } else if (s && 'path' in s) {

      await loadFile(file(s.path), 'schema');

    } else {

      const text = emptySchema(draft);
      replace('schema', { text, saved: text, name: 'Untitled' }); setChosenList(undefined);

    }

    layout.setPane(r.data ? 'data' : 'code');

  };

  const startCreate = async (file: WorkspaceFile) => {

    if (await openWsFile(file, 'data')) {

      setDialog('infer');

    }

  };

  const startSample = async () => {

    if (await confirmDiscardBoth()) {

      newFromTemplate('person');

    }

  };

  // ── saving ──────────────────────────────────────────────
  const download = (kind: Kind) => attempt(async () => {

    const { path, name, text } = docs[kind];
    const wanted = path ? fileName(path) : kind === 'schema' ? `${name || 'schema'}.schema.json` : 'data.json';

    if (await saveLocalFile(wanted, text)) {

      notify('Saved to disk');

    }

  });

  const askWhere = async (kind: Kind) => {

    if (!isFolderAccessSupported()) {

      await download(kind);

    } else if (await ensureFolder()) {

      setDialog(kind === 'schema' ? 'save' : 'save-data');

    }

  };

  // Writes open documents to their files.
  const write = (kinds: Kind[], ws: Workspace) => attempt(async () => {

    for (const kind of kinds) {

      const { path, text } = docs[kind];
      await ws.write(path!, text); patch(kind, { saved: text });

    }

    setWsFiles([...await ws.scan()]);
    notify(`Saved ${kinds.map((k) => docs[k].path).join(' and ')}`);

  });

  // Ctrl+S: one document. Asks for a name the first time.
  const save = async (kind: Kind) => {

    if (!docs[kind].path || !isFolderAccessSupported()) {

      await askWhere(kind); return;

    }

    const ws = await ensureFolder();

    if (ws) {

      await write([kind], ws);

    }

  };

  // Both documents, before a commit.
  const saveAll = async () => {

    if (!isFolderAccessSupported()) {

      await download('schema'); return;

    }

    const ws = await ensureFolder();
    const kinds = (['schema', 'data'] as const).filter((k) => docs[k].path && (k === 'schema' || dirty[k]));

    if (ws && (!kinds.length || await write(kinds, ws)) && !schema.path) {

      setDialog('save');

    }

  };

  //
  // Saves a document under a name. A folder outside the open one becomes the open one. The other
  // document is then detached from its file, so a later Save cannot write it into the wrong folder.
  // @returns {Promise<boolean>} - true when it worked
  //
  const saveAs = (kind: Kind, path: string, ws: Workspace) => attempt(async () => {

    const { text } = docs[kind];
    await ws.write(path, text);

    if (ws !== workspace) {

      await switchFolder(ws);
      patch(other(kind), { path: undefined, released: undefined, saved: '' });

    }

    patch(kind, { path, name: fileName(path), released: undefined, saved: text }); setDialog(null);
    setWsFiles([...await ws.scan()]);
    notify(`Saved ${path}`);

  });

  // After a clone or pull: re-read the file list and the open files. Unsaved edits are kept.
  const reloadFromDisk = async () => {

    if (!workspace) {

      return;

    }

    const files = await workspace.scan();
    setWsFiles([...files]);

    for (const kind of ['schema', 'data'] as const) {

      const { path } = docs[kind];

      if (path && files.some((f) => f.path === path)) {

        const text = await workspace.read(path);
        patch(kind, dirty[kind] ? { saved: text } : { text, saved: text });

      } else if (path) {

        patch(kind, { path: undefined, saved: '' });
        notify(`${path} is no longer in the folder; the editor keeps its text unsaved.`, 'err');

      }

    }

  };

  // The data file was changed on disk by the app itself.
  const dataWritten = (path: string, text: string) => {

    if (docs.data.path === path) {

      patch('data', { text, saved: text });

    }

  };

  // ── settings of the documents ───────────────────────────
  const switchDraft = (d: Draft) => {

    const p = parseJson(schema.text);
    setDraft(d);

    if (!p.errors.length && isObj(p.value) && '$schema' in p.value) {

      setText('schema', setAt(schema.text, ['$schema'], draftUri(d)));

    }

  };

  const chooseList = (id: string) => {

    const key = listKey(schema);
    setChosenList(id);

    if (key) {

      rememberList(key, id);

    }

  };

  return {
    schema, data, dirty, setText, draft, setDraft, switchDraft, chosenList, chooseList, reloadPath,
    openWsFile, openVersion, openFile, dropFile, newSchema, newFromTemplate, newData, newInferred, newFromFiles, openToCheck, setFrom: (from: string) => patch('schema', { from }), startCheck, openRecent, startCreate, startSample,
    download, askWhere, save, saveAll, saveAs, reloadFromDisk, dataWritten,
  };

}
