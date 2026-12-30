// ----------------------------------------------------------------------------------
//  Name:    ErrorBoundary.tsx
//  Author:  Mark Casey
//
//  Purpose: Shown in place of the app when drawing it fails, so the work in progress can
//           be saved first. The texts come from the last autosave.
//
//  Exported API:
//   • ErrorBoundary                → component
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { Component, type ReactNode } from 'react';
import { saveLocalFile } from '../lib/files';
import { clearSession, loadSession } from '../lib/session';

// ── Component ──────────────────────────────────────────────
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {

    return { error };

  }

  render() {

    const { error } = this.state;

    if (!error) {

      return this.props.children;

    }

    const { schemaText, dataText, doc, dataPath } = loadSession();
    const download = (name: string, text: string) => saveLocalFile(name, text).catch((e: Error) => window.alert(e.message));
    return (
      <main className="start">
        <div className="gate" role="alert">
          <h1>Something went wrong</h1>
          <p>The app could not continue. Your work was saved in this browser, so reloading usually brings it back.</p>
          <div className="err-text">{error.message}</div>
          <div className="btn-row">
            <button className="primary" onClick={() => location.reload()}>Reload</button>
            <button onClick={() => download(`${doc.name.replace(/(\.schema)?\.json$/i, '')}.schema.json`, schemaText)}>Download schema</button>
            {dataText && <button onClick={() => download(dataPath?.split('/').pop() ?? 'data.json', dataText)}>Download data</button>}
          </div>
          <p className="hint">If it happens again after reloading, download your work, then start with an empty workspace.</p>
          <div className="btn-row">
            <button className="danger" onClick={() => {

              clearSession(); location.reload();

            }}>Start empty</button>
          </div>
        </div>
      </main>
    );

  }
}
