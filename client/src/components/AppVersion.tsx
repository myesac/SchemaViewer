// ----------------------------------------------------------------------------------
//  Name:    AppVersion.tsx
//  Author:  Mark Casey
//
//  Purpose: The version of the app in the settings window, to copy into a message about a problem, and
//           the message that the server has a new one.
//
//  Exported API:
//   • VersionLine()                → function
//   • NewVersionBanner()           → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import { BUILD, buildText, versionText, type BuildInfo } from '../lib/app-version';

// ── Components ─────────────────────────────────────────────
export function VersionLine() {

  const [said, setSaid] = useState('');

  const copy = async () => {

    try {

      await navigator.clipboard.writeText(versionText(BUILD));
      setSaid('Copied');

    } catch {

      setSaid('The browser did not allow it. Select the text and press Ctrl+C.');

    }

  };

  return (
    <div className="settings-version">
      <p><strong>Viasat Schema Hub {BUILD.version}</strong> <span className="hint">{buildText(BUILD)}</span></p>
      <span className="hint" role="status">{said}</span>
      <button type="button" className="small" aria-label="Copy the version" title="To paste in a message about a problem" onClick={copy}><Copy size={13} /> Copy</button>
    </div>
  );

}

//
// @param ready - what the server has; null = nothing else than this
//
export function NewVersionBanner({ ready, onReload, onLater }: { ready: BuildInfo | null; onReload(): void; onLater(): void }) {

  // The place for it is always there, so that screen readers say it when it comes.
  return (
    <div role="status">
      {ready && (
        <div className="banner folder-banner version-banner">
          <RefreshCw size={14} />
          <span><strong>A new version of the app is ready{ready.version !== BUILD.version && `: ${ready.version}`}.</strong> Reload to use it. Your open files and their changes come back.</span>
          <button className="primary" onClick={onReload}>Reload</button>
          <button onClick={onLater}>Later</button>
        </div>
      )}
    </div>
  );

}
