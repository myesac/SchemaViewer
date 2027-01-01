// ----------------------------------------------------------------------------------
//  Name:    use-layout.ts
//  Author:  Mark Casey
//
//  Purpose: What is on screen: the page, the panels and their sizes, and the sidebar.
//
//  Exported API:
//   • Page, PaneKey, Dialog        → types
//   • Layout                       → type
//   • useLayout()                  → Layout
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import type { Session, SideTab } from '../lib/session';
import { nothingOpen } from '../lib/session';
import { useMedia } from './use-media';

// ── Types ──────────────────────────────────────────────────
export type Page = 'start' | 'work' | 'registry' | 'airlines' | 'files' | 'candidates';
export type PaneKey = 'design' | 'code' | 'data';
export type Dialog = 'new' | 'save' | 'save-data' | 'infer' | 'optimise' | 'promote' | 'add' | 'settings' | 'git-settings' | null;
export type Layout = ReturnType<typeof useLayout>;

// ── Constants ──────────────────────────────────────────────
// Below this width one panel is shown at a time.
const NARROW = '(max-width: 1000px)';
const MIN_PANE = 220;         // the narrowest a panel can be dragged to, in px

// ── Hook ───────────────────────────────────────────────────
export function useLayout(initial: Session) {

  const [page, setPage] = useState<Page>(() => (nothingOpen(initial) ? 'start' : 'work'));
  const [dialog, setDialog] = useState<Dialog>(null);
  const [theme, setTheme] = useState(initial.theme);
  const [sideOpen, setSideShown] = useState(() => initial.helpOpen && !window.matchMedia(NARROW).matches);
  const [sideUsed, setSideUsed] = useState(false);                  // the sidebar was used last, not a panel
  const [sideTab, setSideTab] = useState<SideTab>(initial.sideTab ?? 'files');
  const [designOpen, setDesignOpen] = useState(initial.designOpen ?? false);
  const [designView, setDesignView] = useState<'tree' | 'diagram'>(initial.designView ?? 'tree');
  const [dataOpen, setDataOpen] = useState(initial.dataOpen ?? true);
  const [dataView, setDataView] = useState<'json' | 'form'>('json');
  const [tab, setTab] = useState<'schema' | 'data'>('data');        // the results shown
  const [pane, setPaneUsed] = useState<PaneKey>('data');            // the panel used last
  const [weights, setWeights] = useState<Record<PaneKey, number>>({ design: 1, code: 1, data: 1 });
  const paneRefs = useRef<Partial<Record<PaneKey, HTMLElement | null>>>({});
  const narrow = useMedia(NARROW);

  const setPane = (k: PaneKey) => {

    setPaneUsed(k); setSideUsed(false);

  };

  const setSideOpen = (open: boolean) => {

    setSideShown(open);

    if (!open) {

      setSideUsed(false);

    }

  };

  // The sidebar would cover the only panel.
  useEffect(() => {

    if (narrow) {

      setSideShown(false); setSideUsed(false);

    }

  }, [narrow]);
  useEffect(() => {

    document.documentElement.dataset.theme = theme;

  }, [theme]);

  const showSide = (t: SideTab) => {

    setSideOpen(true); setSideTab(t);

  };

  const showDesign = (view = designView) => {

    setDesignView(view); setDesignOpen(true);

    if (narrow) {

      setPane('design');

    }

  };

  const toggleDesign = () => {

    if (narrow) {

      showDesign(); return;

    }

    setDesignOpen(!designOpen);

    if (!designOpen && sideOpen) {

      setSideTab('inspector');

    }

  };

  const showData = (view = dataView) => {

    setDataView(view); setDataOpen(true);

    if (narrow) {

      setPane('data');

    }

  };

  const visible: PaneKey[] = narrow ? [pane] : [...(designOpen ? ['design' as const] : []), ...(dataOpen ? ['data' as const] : []), 'code'];

  // Shares the width of two neighbouring panels so the divider is at x.
  const resize = (a: PaneKey, b: PaneKey) => (x: number) => {

    const ra = paneRefs.current[a]!.getBoundingClientRect(), rb = paneRefs.current[b]!.getBoundingClientRect();
    const total = ra.width + rb.width, px = Math.min(total - MIN_PANE, Math.max(MIN_PANE, x - ra.left));
    const sum = weights[a] + weights[b];
    setWeights({ ...weights, [a]: (sum * px) / total, [b]: (sum * (total - px)) / total });

  };

  const shareOf = (a: PaneKey, b: PaneKey) => weights[a] / (weights[a] + weights[b]);

  // What every panel needs to know about its place.
  const paneProps = (k: PaneKey) => ({
    weight: visible.includes(k) ? weights[k] : null,
    inUse: pane === k && !sideUsed,
    onUse: () => setPane(k),
    boxRef: (el: HTMLElement | null) => {

      paneRefs.current[k] = el;

    },
  });

  return {
    page, setPage, dialog, setDialog, theme, toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
    sideOpen, setSideOpen, sideTab, setSideTab, showSide, toggleSide: (t: SideTab) => (sideOpen && sideTab === t ? setSideOpen(false) : showSide(t)),
    designOpen, designView, setDesignView, showDesign, toggleDesign,
    dataOpen, setDataOpen, dataView, setDataView, showData, toggleData: () => (narrow ? setPane('data') : setDataOpen(!dataOpen)),
    tab, setTab, pane, setPane, sideUsed, onUseSide: () => setSideUsed(true),
    // What Save works on. The inspector changes the schema.
    active: pane === 'data' && !(sideUsed && sideTab === 'inspector') ? 'data' as const : 'schema' as const, narrow, visible, resize, shareOf, paneProps,
  };

}
