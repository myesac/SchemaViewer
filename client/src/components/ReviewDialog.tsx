// ----------------------------------------------------------------------------------
//  Name:    ReviewDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Chooses the change requests for the Steering Review, and prints them.
//
//  Exported API:
//   • ReviewDialog()               → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import { AlertTriangle, Printer } from 'lucide-react';
import type { Candidates } from '../hooks/use-candidates';
import { printPage } from '../lib/print-page';
import { groupName, reviewGroups, reviewHtml, reviewName, toWrite } from '../lib/review-page';
import { count } from '../lib/text';
import { Modal } from './Dialogs';

// ── Dialog ─────────────────────────────────────────────────
export function ReviewDialog({ cand, onClose }: { cand: Candidates; onClose(): void }) {

  const [all] = useState(() => reviewGroups(cand.groups ?? [], cand.index));
  const [folder, setFolder] = useState((all.find((g) => g.open.length) ?? all[0])?.folder ?? '');
  const [withRest, setWithRest] = useState(true);                   // also those without a version
  const [withDeferred, setWithDeferred] = useState(false);
  const chosen = all.find((g) => g.folder === folder), rest = chosen?.version ? all.find((g) => !g.version && g.open.length) : undefined;

  if (!chosen) {

    return (
      <Modal title="Steering Review" onClose={onClose}>
        <div className="tool-body"><p>There is nothing to decide: every change request is approved or closed.</p><div className="actions"><button onClick={onClose}>Close</button></div></div>
      </Modal>
    );

  }

  const from = [chosen, ...(rest && withRest ? [rest] : [])], deferred = from.reduce((n, g) => n + g.deferred.length, 0);
  const groups = from.map((g) => ({ ...g, open: [...g.open, ...(withDeferred ? g.deferred : [])] })).filter((g) => g.open.length);
  const items = groups.flatMap((g) => g.open), unwritten = items.map((c) => ({ c, parts: toWrite(c) })).filter((x) => x.parts.length);

  return (
    <Modal title="Steering Review" onClose={onClose}>
      <form className="tool-body" onSubmit={(e) => {

        e.preventDefault();
        const now = Date.now();
        printPage(reviewHtml(groups, now), reviewName(groups[0].folder, now));
        onClose();

      }}>
        <p className="hint">A page with what is asked, why, and what happens without it, for each change request that is not decided yet. There is room to write down the decision.</p>
        <div className="reg-fields">
          <label className="full">Change requests for
            <select value={folder} onChange={(e) => setFolder(e.target.value)}>{all.map((g) => <option key={g.folder} value={g.folder}>{groupName(g)}, {g.open.length ? `${g.open.length} to decide` : `${g.deferred.length} deferred`}</option>)}</select>
          </label>
          {rest && <label className="check full"><input type="checkbox" checked={withRest} onChange={(e) => setWithRest(e.target.checked)} />Also the {rest.open.length} without a version</label>}
          {deferred > 0 && <label className="check full"><input type="checkbox" checked={withDeferred} onChange={(e) => setWithDeferred(e.target.checked)} />Also the {deferred === 1 ? 'deferred one' : `${deferred} deferred ones`}</label>}
        </div>
        <ul className="review-items" aria-label="On the page" tabIndex={0}>{items.map((c) => <li key={c.folder + c.id}><code>{c.id}</code> {c.title.replace(/[`*]/g, '')}</li>)}</ul>
        {unwritten.length > 0 && <div className="reg-issue warning"><AlertTriangle size={14} /> <span>Not complete yet: {unwritten.map(({ c, parts }) => `${c.id} (${parts.join(', ')})`).join('; ')}. Use “Edit the text…” in the open request.</span></div>}
        <div className="actions">
          <button type="button" onClick={onClose}>Close</button>
          <button className="primary" disabled={!items.length} title="In the print window you can also choose “Save as PDF”"><Printer size={14} /> Print {count(items.length, 'request')}…</button>
        </div>
      </form>
    </Modal>
  );

}
