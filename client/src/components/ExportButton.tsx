// ----------------------------------------------------------------------------------
//  Name:    ExportButton.tsx
//  Author:  Mark Casey
//
//  Purpose: Saves the errors as a file, in one of the two kinds.
//
//  Exported API:
//   • ExportButton()               → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { Braces, Download, Table } from 'lucide-react';
import type { ExportKind } from '../lib/results-json';
import { MenuButton } from './MenuButton';

// ── Component ──────────────────────────────────────────────
// @param quiet - without a frame, for the bar above the results
export function ExportButton({ quiet, disabled, onExport }: { quiet?: boolean; disabled: boolean; onExport(kind: ExportKind): void }) {

  return (
    <MenuButton label="Export" title="Save the errors as a file" icon={<Download size={quiet ? 13 : 14} />} quiet={quiet} disabled={disabled} sections={[[
      { label: 'CSV, to open in Excel', icon: <Table size={14} />, run: () => onExport('csv') },
      { label: 'JSON, to compare with later', icon: <Braces size={14} />, run: () => onExport('json') },
    ]]} />
  );

}
