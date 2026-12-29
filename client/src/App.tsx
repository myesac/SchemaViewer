import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen, CircleCheck, CircleX, FilePlus2, FolderOpen, Download, Library, Moon, Save, Sun, Upload, WandSparkles, AlertTriangle,
  Network, Columns2, Code2, FlaskConical, PanelRight, SlidersHorizontal, X, Plus, PackagePlus, Wrench, ChevronDown,
} from 'lucide-react';
import { FormPreview } from './components/FormPreview';
import { InferDialog, MigrateDialog } from './components/ToolDialogs';
import { generateSample } from './lib/sample';
import { migrate } from './lib/migrate';
import { externalDocs, resolveExternal, usageCounts, usagesOf, type External } from './lib/refs';
import { JsonEditor, type JsonEditorHandle } from './components/JsonEditor';
import { ProblemsPanel } from './components/ProblemsPanel';
import { HelpPanel } from './components/HelpPanel';
import { LibraryDialog, NewDialog, SaveDialog } from './components/Dialogs';
import { Splitter } from './components/Splitter';
import { DesignView, type Op } from './components/DesignView';
import { Inspector } from './components/Inspector';
import { DRAFTS, detectDraft, draftUri, type Draft } from './lib/drafts';
import { parseJson, validateAll, type Problem, type ValidationResult } from './lib/validator';
import { decodePointer, findKey, keywordAt, nodeRange, pathAt, schemaPathRange, walk } from './lib/jsonPaths';
import { configureJson, DATA_URI, SCHEMA_URI } from './lib/monaco';
import { TEMPLATES } from './lib/templates';
import { api } from './lib/api';
import { openLocalFile, saveLocalFile } from './lib/files';
import { buildTree, idOf, indexTree, isObj, nodeForPath, type Seg } from './lib/schemaModel';
import { addDefinition, addProperty, setAt } from './lib/schemaEdits';

const SESSION_KEY = 'schema-explorer.session.v1';
interface Doc { id?: number; name: string }
interface Session {
  schemaText: string; dataText: string; draft: Draft; doc: Doc; savedText: string; theme: 'dark' | 'light'; helpOpen: boolean;
  sideTab?: 'inspector' | 'help'; mode?: 'design' | 'split' | 'code'; dataOpen?: boolean;
}

const pretty = (v: unknown) => JSON.stringify(v, null, 2);
function defaultSession(): Session {
  const t = TEMPLATES.find((x) => x.id === 'person')!;
  return { schemaText: pretty(t.build('2020-12')), dataText: pretty(t.sample), draft: '2020-12', doc: { name: 'Untitled' }, savedText: '', theme: 'dark', helpOpen: true };
}
function loadSession(): Session {
  try { return { ...defaultSession(), ...JSON.parse(localStorage.getItem(SESSION_KEY) ?? '{}') }; } catch { return defaultSession(); }
}

type Mode = 'design' | 'split' | 'code';
type PaneKey = 'design' | 'code' | 'data';

export default function App() {
  const initial = useMemo(loadSession, []);
  const [schemaText, setSchemaText] = useState(initial.schemaText);
  const [dataText, setDataText] = useState(initial.dataText);
  const [draft, setDraft] = useState<Draft>(initial.draft);
  const [doc, setDoc] = useState<Doc>(initial.doc);
  const [savedText, setSavedText] = useState(initial.savedText);
  const [theme, setTheme] = useState(initial.theme);
  const [sideOpen, setSideOpen] = useState(initial.helpOpen);
  const [sideTab, setSideTab] = useState<'inspector' | 'help'>(initial.sideTab ?? 'inspector');
  const [mode, setMode] = useState<Mode>(initial.mode ?? 'split');
  const [dataOpen, setDataOpen] = useState(initial.dataOpen ?? true);
  const [result, setResult] = useState<ValidationResult>(() => validateAll(initial.schemaText, initial.dataText, initial.draft));
  const [tab, setTab] = useState<'schema' | 'data'>('schema');
  const [dialog, setDialog] = useState<'new' | 'save' | 'library' | 'infer' | null>(null);
  const [migrating, setMigrating] = useState<{ to: Draft; switchOnly: boolean } | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [dataView, setDataView] = useState<'json' | 'form'>('json');
  const [externals, setExternals] = useState<Record<string, External>>({});
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  const [focusKw, setFocusKw] = useState<string>();
  const [crumb, setCrumb] = useState<(string | number)[]>([]);
  const [weights, setWeights] = useState<Record<PaneKey, number>>({ design: 1.15, code: 1, data: 0.85 });
  const [problemsH, setProblemsH] = useState(180);
  const [dropTarget, setDropTarget] = useState<'schema' | 'data' | null>(null);
  const [selPath, setSelPath] = useState<Seg[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);

  const schemaEd = useRef<JsonEditorHandle>(null);
  const dataEd = useRef<JsonEditorHandle>(null);
  const workRef = useRef<HTMLDivElement>(null);
  const paneRefs = useRef<Partial<Record<PaneKey, HTMLElement | null>>>({});
  const dirty = schemaText !== savedText;

  // Parsed schema; the design view keeps showing the last valid structure while the text has syntax errors.
  const parsed = useMemo(() => parseJson(schemaText), [schemaText]);
  const lastGood = useRef<unknown>(parsed.value);
  const syntaxOk = parsed.errors.length === 0;
  if (syntaxOk) lastGood.current = parsed.value;
  const schemaValue = lastGood.current;
  const tree = useMemo(() => buildTree(schemaValue, draft), [schemaValue, draft]);
  const index = useMemo(() => indexTree(tree), [tree]);
  const selected = nodeForPath(index, selPath) ?? tree;

  const notify = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind });
    window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 3200);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setResult(validateAll(schemaText, dataText, draft, externals));
      configureJson(draft, syntaxOk ? parsed.value : null);
    }, 250);
    return () => clearTimeout(t);
  }, [schemaText, dataText, draft, externals]);

  // Load schemas referenced by external $refs (library $id or remote URL), recursively.
  useEffect(() => {
    if (!syntaxOk) return;
    const t = setTimeout(() => {
      const need = externalDocs(parsed.value).filter((u) => !externals[u]);
      for (const [, e] of Object.entries(externals)) if (e.status === 'ok') need.push(...externalDocs(e.schema).filter((u) => !externals[u]));
      const uniq = [...new Set(need)];
      if (!uniq.length) return;
      setExternals((x) => ({ ...x, ...Object.fromEntries(uniq.map((u) => [u, { status: 'loading' } as External])) }));
      for (const u of uniq) resolveExternal(u).then((r) => setExternals((x) => ({ ...x, [u]: r })));
    }, 400);
    return () => clearTimeout(t);
  }, [schemaText, externals]);

  const usages = useMemo(() => usageCounts(schemaValue), [schemaValue]);
  const dataParsed = useMemo(() => parseJson(dataText), [dataText]);

  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(SESSION_KEY, JSON.stringify(
      { schemaText, dataText, draft, doc, savedText, theme, helpOpen: sideOpen, sideTab, mode, dataOpen } satisfies Session)), 400);
    return () => clearTimeout(t);
  }, [schemaText, dataText, draft, doc, savedText, theme, sideOpen, sideTab, mode, dataOpen]);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { document.title = `${dirty ? '● ' : ''}${doc.name} · Schema Explorer`; }, [doc.name, dirty]);

  /** Problems mapped onto tree nodes, so the design view can flag them. */
  const marks = useMemo(() => {
    const m = new Map<string, 'error' | 'warning'>();
    const mark = (segs: string[], sev: 'error' | 'warning') => {
      const n = nodeForPath(index, typedPath(schemaValue, segs));
      if (n && m.get(n.id) !== 'error') m.set(n.id, sev);
    };
    for (const p of result.schemaProblems) mark(decodePointer(p.path), p.severity);
    for (const p of result.dataProblems) if (p.schemaPath) mark(decodePointer(p.schemaPath).slice(0, -1), 'error');
    return m;
  }, [result, index, schemaValue]);

  const confirmDiscard = () => !dirty || confirm('You have unsaved changes to the schema. Discard them?');

  const loadSchema = (text: string, d: Doc, saved: string) => {
    const detected = detectDraft(parseJson(text).value);
    if (detected) setDraft(detected);
    setSchemaText(text); setDoc(d); setSavedText(saved); setTab('schema'); setSelPath([]);
  };

  const changeDraft = (d: Draft) => {
    if (d === draft) return;
    if (syntaxOk && migrate(parsed.value, draft, d).notes.length > 1) return setMigrating({ to: d, switchOnly: true });
    switchDraft(d);
  };
  const switchDraft = (d: Draft) => {
    setDraft(d); setMigrating(null);
    if (syntaxOk && isObj(parsed.value) && '$schema' in parsed.value) setSchemaText(setAt(schemaText, ['$schema'], draftUri(d)));
  };

  const newFromTemplate = (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id)!;
    setSchemaText(pretty(t.build(draft))); setDataText(t.sample !== undefined ? pretty(t.sample) : '');
    setDoc({ name: 'Untitled' }); setSavedText(''); setDialog(null); setSelPath([]);
  };

  const save = async (name = doc.name) => {
    try {
      const rec = doc.id
        ? await api.update(doc.id, { name, draft, content: schemaText, sample: dataText })
        : await api.create({ name, draft, content: schemaText, sample: dataText });
      setDoc({ id: rec.id, name: rec.name }); setSavedText(schemaText); setDialog(null);
      notify(`Saved “${rec.name}”`);
    } catch (e) { notify((e as Error).message, 'err'); }
  };
  const requestSave = () => (doc.id ? save() : setDialog('save'));

  const openFromLibrary = async (id: number) => {
    if (!confirmDiscard()) return;
    try {
      const r = await api.get(id);
      setDraft(r.draft); loadSchema(r.content, { id: r.id, name: r.name }, r.content);
      if (r.sample) setDataText(r.sample);
      setDialog(null);
    } catch (e) { notify((e as Error).message, 'err'); }
  };
  const restoreVersion = async (schemaId: number, versionId: number) => {
    if (!confirmDiscard()) return;
    const [s, v] = await Promise.all([api.get(schemaId), api.version(versionId)]);
    setDraft(v.draft); setSchemaText(v.content); setDoc({ id: s.id, name: s.name }); setSavedText(s.content);
    setDialog(null); notify('Old version loaded. Save to make it current.');
  };

  const openFile = async (target: 'schema' | 'data') => {
    if (target === 'schema' && !confirmDiscard()) return;
    try {
      const f = await openLocalFile();
      if (!f) return;
      if (target === 'schema') loadSchema(f.text, { name: f.name.replace(/\.json$/i, '') }, '');
      else { setDataText(f.text); setTab('data'); setDataOpen(true); }
    } catch (e) { notify((e as Error).message, 'err'); }
  };
  const download = async () => {
    try { if (await saveLocalFile(`${doc.name || 'schema'}.schema.json`, schemaText)) notify('Saved to disk'); }
    catch (e) { notify((e as Error).message, 'err'); }
  };

  const dropProps = (target: 'schema' | 'data') => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropTarget(target); } },
    onDragLeave: () => setDropTarget(null),
    onDrop: async (e: React.DragEvent) => {
      const f = e.dataTransfer.files[0];
      if (!f) return;
      e.preventDefault(); setDropTarget(null);
      const text = await f.text();
      if (target === 'schema') { if (confirmDiscard()) loadSchema(text, { name: f.name.replace(/\.json$/i, '') }, ''); }
      else { setDataText(text); setTab('data'); }
    },
  });

  // ----- design <-> code sync -----
  const rangeOfPath = (path: Seg[]) => {
    const t = parseJson(schemaText).tree;
    if (!path.length) return { offset: 0, length: 1 };
    const segs = path.map(String);
    const key = findKey(t, segs.slice(0, -1), segs[segs.length - 1]);
    return key ? { offset: key.offset, length: key.length } : nodeRange(walk(t, segs).node);
  };
  const selectPath = (path: Seg[], focusCode = false) => {
    setSelPath(path);
    if (mode !== 'design' || focusCode) {
      if (focusCode && mode === 'design') setMode('split');
      const r = rangeOfPath(path);
      // Wait a tick if the code pane is being shown.
      setTimeout(() => schemaEd.current?.reveal(r.offset, r.length, focusCode), focusCode && mode === 'design' ? 50 : 0);
    }
  };
  const goToRef = (ref: string) => {
    if (!ref.startsWith('#')) {
      const base = isObj(schemaValue) && typeof schemaValue.$id === 'string' ? schemaValue.$id : undefined;
      let uri = ref; try { uri = new URL(ref, base).href; } catch { /* keep */ }
      const ext = externals[uri.split('#')[0]];
      if (ext?.status === 'ok' && ext.source === 'library' && ext.libraryId) { openFromLibrary(ext.libraryId); return; }
      if (/^https?:/.test(uri)) { window.open(uri, '_blank', 'noopener'); return; }
      return notify(ext?.error ?? 'Cannot resolve this reference', 'err');
    }
    if (!ref.startsWith('#/')) {
      const target = findAnchorPath(schemaValue, ref.slice(1));
      return target ? selectPath(target) : notify(`Anchor ${ref} not found`, 'err');
    }
    const path = typedPath(schemaValue, decodePointer(ref));
    if (!nodeForPath(index, path) || nodeForPath(index, path)!.path.length !== path.length) return notify(`Cannot find ${ref}`, 'err');
    selectPath(path);
  };

  const apply = (op: Op) => {
    if (!syntaxOk) return notify('Fix the JSON syntax errors before editing in the design view', 'err');
    const r = op(schemaText, parsed.value);
    if (!r) return;
    if (typeof r === 'string') { setSchemaText(r); return; }
    if ('error' in r) return notify(r.error, 'err');
    setSchemaText(r.text);
    if (r.select) { setSelPath(r.select); if (r.rename) setRenaming(idOf(r.select)); }
  };

  const genSample = (mode: 'all' | 'required') => {
    const v = generateSample(parsed.value, parsed.value, { mode });
    if (dataText.trim() && !confirm('Replace the current data with generated sample data?')) return;
    setDataText(pretty(v)); setDataOpen(true); setTab('data');
    notify('Sample data generated');
  };

  const onSchemaCursor = (offset: number) => {
    const path = pathAt(schemaText, offset);
    setCrumb(path);
    const kw = keywordAt(schemaText, offset, draft);
    if (kw) setFocusKw(kw);
    const n = nodeForPath(index, path);
    if (n && n.id !== idOf(selPath)) setSelPath(n.path);
  };

  const openHelp = (kw?: string) => { setSideOpen(true); setSideTab('help'); if (kw) setFocusKw(kw); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); e.shiftKey ? download() : requestSave(); }
      else if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); e.shiftKey ? setDialog('library') : openFile('schema'); }
      else if (mod && e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); if (confirmDiscard()) setDialog('new'); }
      else if (e.key === 'F1') { e.preventDefault(); if (sideOpen && sideTab === 'help') setSideOpen(false); else openHelp(); }
      else if (mod && e.key === '1') { e.preventDefault(); setMode('design'); }
      else if (mod && e.key === '2') { e.preventDefault(); setMode('split'); }
      else if (mod && e.key === '3') { e.preventDefault(); setMode('code'); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const revealSchema = (p: Problem) => { if (mode === 'design') setMode('split'); setTimeout(() => schemaEd.current?.reveal(p.offset, p.length), 30); };
  const revealData = (p: Problem) => dataEd.current?.reveal(p.offset, p.length);
  const showRule = (p: Problem) => {
    const r = schemaPathRange(parseJson(schemaText).tree, p.schemaPath!);
    const segs = decodePointer(p.schemaPath).slice(0, -1);
    setSelPath(typedPath(schemaValue, segs));
    if (mode !== 'design') schemaEd.current?.reveal(r.offset, r.length);
    if (p.keyword) setFocusKw(p.keyword);
  };
  const jumpToCrumb = (i: number) => selectPath(crumb.slice(0, i + 1), true);

  // ----- layout -----
  const visible: PaneKey[] = [...(mode !== 'code' ? ['design' as const] : []), ...(mode !== 'design' ? ['code' as const] : []), ...(dataOpen ? ['data' as const] : [])];
  const resize = (a: PaneKey, b: PaneKey) => (x: number) => {
    const ra = paneRefs.current[a]!.getBoundingClientRect(), rb = paneRefs.current[b]!.getBoundingClientRect();
    const total = ra.width + rb.width, px = Math.min(total - 220, Math.max(220, x - ra.left));
    const sum = weights[a] + weights[b];
    setWeights({ ...weights, [a]: (sum * px) / total, [b]: (sum * (total - px)) / total });
  };
  const paneStyle = (k: PaneKey) => (visible.includes(k) ? { flex: `${weights[k]} 1 0` } : { display: 'none' });
  const splitterAfter = (k: PaneKey) => { const i = visible.indexOf(k); return i >= 0 && i < visible.length - 1 ? <Splitter dir="h" onDrag={resize(k, visible[i + 1])} /> : null; };

  const schemaErrors = result.schemaProblems.filter((p) => p.severity === 'error').length;
  const schemaWarnings = result.schemaProblems.length - schemaErrors;
  const hasData = dataText.trim().length > 0;
  const schemaStatus = <Status ok={schemaErrors === 0} warn={schemaWarnings} okText="Valid schema" badText={`${schemaErrors} error${schemaErrors === 1 ? '' : 's'}`} onClick={() => setTab('schema')} />;

  return (
    <div className="app">
      <header className="toolbar">
        <div className="brand"><span className="logo">{'{ }'}</span> Schema Explorer</div>
        <div className="group">
          <button onClick={() => confirmDiscard() && setDialog('new')} title="New schema (Ctrl+Alt+N)"><FilePlus2 size={16} /> New</button>
          <button onClick={() => openFile('schema')} title="Open a schema file (Ctrl+O)"><FolderOpen size={16} /> Open</button>
          <button onClick={() => setDialog('library')} title="Schema library (Ctrl+Shift+O)"><Library size={16} /> Library</button>
          <button onClick={requestSave} title="Save to library (Ctrl+S)" className={dirty ? 'accent' : ''}><Save size={16} /> Save</button>
          <button onClick={download} title="Save to disk (Ctrl+Shift+S)"><Download size={16} /></button>
        </div>
        <div className="doc-name">
          <input value={doc.name} onChange={(e) => setDoc({ ...doc, name: e.target.value })} onBlur={() => doc.id && doc.name.trim() && api.update(doc.id, { name: doc.name.trim() }).catch(() => {})} spellCheck={false} />
          {dirty && <span className="dot" title="Unsaved changes" />}
        </div>
        <div className="spacer" />
        <div className="seg-ctl" role="radiogroup" aria-label="View">
          {([['design', 'Design', <Network size={14} key="d" />], ['split', 'Split', <Columns2 size={14} key="s" />], ['code', 'Code', <Code2 size={14} key="c" />]] as const).map(([m, l, ic], i) => (
            <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)} title={`${l} view (Ctrl+${i + 1})`}>{ic}{l}</button>
          ))}
        </div>
        <div className="tools">
          <button onClick={() => setToolsOpen(!toolsOpen)} className={toolsOpen ? 'on' : ''}><Wrench size={15} /> Tools <ChevronDown size={13} /></button>
          {toolsOpen && (
            <div className="menu tools-menu" onMouseLeave={() => setToolsOpen(false)}>
              <div className="menu-section">
                <button onClick={() => { setToolsOpen(false); setDialog('infer'); }}>Generate schema from JSON…</button>
                <button disabled={!syntaxOk} onClick={() => { setToolsOpen(false); genSample('all'); }}>Generate sample data</button>
                <button disabled={!syntaxOk} onClick={() => { setToolsOpen(false); genSample('required'); }}>Generate sample data (required only)</button>
              </div>
              <div className="menu-section">
                <button disabled={!syntaxOk} onClick={() => { setToolsOpen(false); setMigrating({ to: draft === '2020-12' ? 'draft-07' : '2020-12', switchOnly: false }); }}>Migrate to another draft…</button>
              </div>
            </div>
          )}
        </div>
        <button className={`toggle-btn ${dataOpen ? 'on' : ''}`} onClick={() => setDataOpen(!dataOpen)} title="Show or hide the data validation pane"><FlaskConical size={15} /> Validate data</button>
        <div className="seg-ctl" role="radiogroup" aria-label="JSON Schema draft">
          {DRAFTS.map((d) => (
            <button key={d.id} role="radio" aria-checked={draft === d.id} className={draft === d.id ? 'on' : ''} onClick={() => changeDraft(d.id)}>{d.label}</button>
          ))}
        </div>
        <button className={`icon ${sideOpen ? 'on' : ''}`} onClick={() => setSideOpen(!sideOpen)} title="Inspector and help sidebar"><PanelRight size={17} /></button>
        <button className="icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Toggle theme">{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
      </header>

      <div className="body">
        <main className="work" ref={workRef}>
          <div className="panes">
            <section className={`pane ${dropTarget === 'schema' ? 'drop' : ''}`} style={paneStyle('design')} ref={(el) => { paneRefs.current.design = el; }} {...dropProps('schema')}>
              <div className="pane-head">
                <span className="pane-title">Design</span>
                {schemaStatus}
                <div className="spacer" />
                {syntaxOk && <>
                  <button className="ghost" onClick={() => apply((t, v) => addProperty(t, v, selected.role === 'group' ? [] : selected.path))} title="Add a property to the selected object (Insert)"><Plus size={14} /> Property</button>
                  <button className="ghost" onClick={() => apply((t, v) => addDefinition(t, v, draft))} title="Add a reusable definition"><PackagePlus size={14} /> Definition</button>
                </>}
              </div>
              {!syntaxOk && <div className="banner warn"><AlertTriangle size={14} /> The schema has JSON syntax errors, so this is the last valid structure (read-only). Fix the errors in the code.</div>}
              <DesignView usages={usages} tree={tree} draft={draft} selectedId={selected.id} onSelect={(p) => selectPath(p)} apply={apply} marks={marks}
                renaming={renaming} setRenaming={setRenaming} onGoToRef={goToRef} readOnly={!syntaxOk}
                onUndo={() => schemaEd.current?.undo()} onRedo={() => schemaEd.current?.redo()} />
              {dropTarget === 'schema' && <div className="drop-hint"><Upload size={20} /> Drop to open schema</div>}
            </section>
            {splitterAfter('design')}
            <section className={`pane ${dropTarget === 'schema' ? 'drop' : ''}`} style={paneStyle('code')} ref={(el) => { paneRefs.current.code = el; }} {...dropProps('schema')}>
              <div className="pane-head">
                <span className="pane-title">Schema</span>
                {mode === 'code' && schemaStatus}
                <div className="spacer" />
                <button className="ghost" onClick={() => schemaEd.current?.format()} title="Format (Shift+Alt+F)"><WandSparkles size={14} /> Format</button>
              </div>
              <nav className="crumbs">
                <button onClick={() => selectPath([], true)}>#</button>
                {crumb.map((c, i) => <span key={i}><span className="sep">/</span><button onClick={() => jumpToCrumb(i)}>{String(c)}</button></span>)}
              </nav>
              <JsonEditor ref={schemaEd} uri={SCHEMA_URI} value={schemaText} onChange={setSchemaText} problems={result.schemaProblems} theme={theme} onCursor={onSchemaCursor} />
              {dropTarget === 'schema' && <div className="drop-hint"><Upload size={20} /> Drop to open schema</div>}
            </section>
            {splitterAfter('code')}
            <section className={`pane ${dropTarget === 'data' ? 'drop' : ''}`} style={paneStyle('data')} ref={(el) => { paneRefs.current.data = el; }} {...dropProps('data')}>
              <div className="pane-head">
                <span className="pane-title">Data</span>
                <div className="seg mini">
                  <button className={dataView === 'json' ? 'on' : ''} onClick={() => setDataView('json')}>JSON</button>
                  <button className={dataView === 'form' ? 'on' : ''} onClick={() => setDataView('form')}>Form</button>
                </div>
                {hasData && result.schemaUsable && (
                  <Status ok={result.dataValid === true} okText="Valid" badText={`${result.dataProblems.length} error${result.dataProblems.length === 1 ? '' : 's'}`} onClick={() => setTab('data')} />
                )}
                <div className="spacer" />
                <button className="ghost" onClick={() => openFile('data')}><FolderOpen size={14} /> Open</button>
                <button className="ghost" onClick={() => dataEd.current?.format()}><WandSparkles size={14} /></button>
                <button className="ghost" onClick={() => setDataOpen(false)} title="Hide"><X size={14} /></button>
              </div>
              <div className="crumbs muted">{dataView === 'json' ? 'Validated against the schema as you type' : 'A form generated from the schema. Edits update the JSON.'}</div>
              {dataView === 'form' && (
                <FormPreview root={schemaValue} value={dataParsed.value} valid={!dataParsed.errors.length || !dataText.trim()} problems={result.dataProblems}
                  onChange={(v) => setDataText(v === undefined ? '' : pretty(v))} />
              )}
              <div className={dataView === 'form' ? 'hidden-editor' : 'editor-wrap'}>
              <JsonEditor ref={dataEd} uri={DATA_URI} value={dataText} onChange={setDataText} problems={result.dataProblems} theme={theme}
                placeholder="Paste or drop a JSON document here to validate it…" />
              </div>
              {dropTarget === 'data' && <div className="drop-hint"><Upload size={20} /> Drop to validate this file</div>}
            </section>
          </div>
          <Splitter dir="v" onDrag={(y) => {
            const r = workRef.current!.getBoundingClientRect();
            setProblemsH(Math.min(r.height - 160, Math.max(80, r.bottom - y)));
          }} />
          <div style={{ height: problemsH }} className="problems-wrap">
            <ProblemsPanel result={result} tab={tab} onTab={setTab} hasData={hasData}
              onSchemaProblem={revealSchema} onDataProblem={revealData} onShowRule={showRule} />
          </div>
        </main>
        {sideOpen && (
          <aside className="side">
            <div className="side-tabs">
              <button className={sideTab === 'inspector' ? 'active' : ''} onClick={() => setSideTab('inspector')}><SlidersHorizontal size={14} /> Inspector</button>
              <button className={sideTab === 'help' ? 'active' : ''} onClick={() => setSideTab('help')}><BookOpen size={14} /> Help</button>
              <div className="spacer" />
              <button className="icon" onClick={() => setSideOpen(false)} title="Close sidebar"><X size={15} /></button>
            </div>
            {sideTab === 'inspector'
              ? <Inspector usages={usagesOf(schemaValue, selected.path)} onSelectPath={(p) => selectPath(p)} key={selected.id} node={selected} value={schemaValue} draft={draft} apply={apply} readOnly={!syntaxOk}
                  onHelp={openHelp} onGoToRef={goToRef} onShowInCode={(p) => selectPath(p, true)} />
              : <HelpPanel draft={draft} focus={focusKw} onClose={() => setSideOpen(false)} />}
          </aside>
        )}
      </div>

      {dialog === 'new' && <NewDialog draft={draft} onPick={newFromTemplate} onClose={() => setDialog(null)} />}
      {dialog === 'save' && <SaveDialog initial={doc.name === 'Untitled' ? '' : doc.name} onSave={save} onClose={() => setDialog(null)} />}
      {dialog === 'library' && <LibraryDialog currentId={doc.id} onOpen={openFromLibrary} onRestore={restoreVersion} onClose={() => setDialog(null)}
        onDeleted={(id) => { if (id === doc.id) { setDoc({ name: doc.name }); setSavedText(''); } }} />}
      {dialog === 'infer' && <InferDialog dataText={dataText} draft={draft} onClose={() => setDialog(null)}
        onApply={(sch) => { setSchemaText(pretty(sch)); setDoc(doc.id ? doc : { name: (sch as { title?: string }).title || 'Untitled' }); setSelPath([]); setDialog(null); notify('Schema generated. Undo with Ctrl+Z in the code.'); }} />}
      {migrating && <MigrateDialog value={parsed.value} from={draft} initialTo={migrating.to} onClose={() => setMigrating(null)}
        onSwitchOnly={migrating.switchOnly ? switchDraft : undefined}
        onApply={(sch, to) => { setDraft(to); setSchemaText(pretty(sch)); setMigrating(null); setSelPath([]); notify(`Migrated to ${DRAFTS.find((d) => d.id === to)!.label}`); }} />}
      {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}
    </div>
  );
}

/** Convert pointer segments to a typed path (numbers for array indices), following the actual value. */
function findAnchorPath(v: unknown, name: string, path: Seg[] = []): Seg[] | undefined {
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const r = findAnchorPath(v[i], name, [...path, i]); if (r) return r; } return undefined; }
  if (!isObj(v)) return undefined;
  if (v.$anchor === name || v.$dynamicAnchor === name || v.$id === `#${name}`) return path;
  for (const [k, x] of Object.entries(v)) { if (k === 'enum' || k === 'const') continue; const r = findAnchorPath(x, name, [...path, k]); if (r) return r; }
  return undefined;
}

function typedPath(value: unknown, segs: string[]): Seg[] {
  const out: Seg[] = [];
  let v = value;
  for (const s of segs) {
    if (Array.isArray(v)) { out.push(Number(s)); v = v[Number(s)]; }
    else { out.push(s); v = isObj(v) ? v[s] : undefined; }
  }
  return out;
}

function Status({ ok, warn = 0, okText, badText, onClick }: { ok: boolean; warn?: number; okText: string; badText: string; onClick(): void }) {
  return (
    <button className={`status ${ok ? (warn ? 'warn' : 'ok') : 'bad'}`} onClick={onClick}>
      {ok ? (warn ? <AlertTriangle size={13} /> : <CircleCheck size={13} />) : <CircleX size={13} />}
      {ok ? (warn ? `${okText} · ${warn} warning${warn === 1 ? '' : 's'}` : okText) : badText}
    </button>
  );
}

