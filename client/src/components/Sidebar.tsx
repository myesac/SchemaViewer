// ----------------------------------------------------------------------------------
//  Name:    Sidebar.tsx
//  Author:  Mark Casey
//
//  Purpose: The sidebar's frame: the tabs, and the panel of the one chosen.
//
//  Exported API:
//   • Sidebar()                    → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { ReactNode } from 'react';
import { BookOpen, Files, GitBranch, SlidersHorizontal, X } from 'lucide-react';
import type { SideTab } from '../lib/session';

// ── Constants ──────────────────────────────────────────────
const TABS = [['inspector', 'Inspector', SlidersHorizontal], ['help', 'Help', BookOpen], ['files', 'Files', Files], ['git', 'Git', GitBranch]] as const;

// ── Component ──────────────────────────────────────────────
export function Sidebar({ tab, inUse, onUse, onTab, onClose, panels }: { tab: SideTab; inUse: boolean; onUse(): void; onTab(t: SideTab): void; onClose(): void; panels: Record<SideTab, () => ReactNode> }) {

  return (
    <aside className={`side ${inUse ? 'in-use' : ''}`} onPointerDownCapture={onUse} onFocusCapture={onUse}>
      <div className="side-tabs" role="tablist" aria-label="Sidebar">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => onTab(id)}><Icon size={14} /> {label}</button>
        ))}
        <div className="spacer" />
        <button className="icon" onClick={onClose} title="Close sidebar" aria-label="Close sidebar"><X size={15} /></button>
      </div>
      {tab !== 'help' && <h2 className="sr-only">{TABS.find(([id]) => id === tab)?.[1]}</h2>}
      {panels[tab]()}
    </aside>
  );

}
