// ----------------------------------------------------------------------------------
//  Name:    EditTextDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Edits one Markdown file: the text beside how it reads, and a way to go through the places
//           that are still to write. Changes are only lost when the user says so.
//
//  Exported API:
//   • EditTextDialog()             → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useDeferredValue, useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleCheck, PencilLine } from 'lucide-react';
import { count } from '../lib/text';
import { gapsIn } from '../lib/text-gaps';
import { Modal } from './Dialogs';
import { PlainMarkdown } from './PlainMarkdown';

// ── Types ──────────────────────────────────────────────────
interface Props {
  title:  string;
  path:   string;                                                  // as it is shown
  text:   string;
  fresh?: boolean;                                                 // the file is not there yet, so it can be saved as it is
  note?:  ReactNode;                                               // something to know before changing it
  check?(text: string): { problem: string; also: string };         // why it cannot be saved, and what else changes
  onSave(text: string): Promise<void>;                             // throws when it did not work
  onClose(): void;
}

// ── Scrolling ──────────────────────────────────────────────
//
// How far down a place in a text box is. The browser cannot tell, so a copy of the text above it is
// measured.
//
function topOf(el: HTMLTextAreaElement, at: number): number {

  const style = getComputedStyle(el), copy = document.createElement('div');
  Object.assign(copy.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', font: style.font, width: `${el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)}px` });
  copy.textContent = el.value.slice(0, at);
  document.body.append(copy);
  const height = copy.offsetHeight;
  copy.remove();
  return height;

}

// ── Dialog ─────────────────────────────────────────────────
export function EditTextDialog({ title, path, text: before, fresh, note, check, onSave, onClose }: Props) {

  const [text, setText] = useState(before);
  const [leaving, setLeaving] = useState(false);                   // asks what to do with the changes
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const shown = useDeferredValue(text), gaps = gapsIn(text), changed = text !== before;
  const { problem, also } = check?.(text) ?? { problem: '', also: '' };

  // Closing the browser tab would lose the changes.
  useEffect(() => {

    if (!changed) {

      return;

    }

    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);

    return () => window.removeEventListener('beforeunload', stay);

  }, [changed]);

  const close = () => (busy ? undefined : changed ? setLeaving(true) : onClose());

  const save = async () => {

    if ((!changed && !fresh) || problem || busy) {

      return;

    }

    setBusy(true); setError(''); setLeaving(false);

    try {

      await onSave(text);
      onClose();

    } catch (e) {

      setError((e as Error).message); setBusy(false);

    }

  };

  // Selects the next place, so that typing replaces it.
  const nextGap = () => {

    const el = area.current!, gap = gaps.find((g) => g.at >= el.selectionEnd) ?? gaps[0];
    el.focus(); el.setSelectionRange(gap.at, gap.end);
    el.scrollTop = topOf(el, gap.at) - el.clientHeight / 3;

  };

  return (
    <Modal full title={title} onClose={close}>
      <form className="tool-body edit-text" onSubmit={(e) => {

        e.preventDefault(); save();

      }} onKeyDown={(e) => {

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {

          e.preventDefault(); e.stopPropagation(); save();

        }

      }}>
        {note}
        <div className="edit-gaps">
          {gaps.length > 0 ? <><span><PencilLine size={14} /> {count(gaps.length, 'place')} still to write</span><button type="button" disabled={busy} onClick={nextGap}>Go to the next one</button></> : <span className="ok"><CircleCheck size={14} /> Nothing is left to write</span>}
          <code>{path}</code>
        </div>
        <div className="edit-panes">
          <textarea ref={area} value={text} spellCheck disabled={busy} aria-label="Text" onChange={(e) => {

            setText(e.target.value); setLeaving(false);

          }} />
          <div className="edit-shown" role="region" aria-label="How it reads" tabIndex={0}><PlainMarkdown text={shown} /></div>
        </div>
        {problem && <div className="err-text" role="alert">{problem}</div>}
        {!problem && also && <p className="hint">{also}</p>}
        {error && <div className="err-text" role="alert">{error}</div>}
        <div className="actions">
          {leaving && <strong className="edit-ask" role="alert">Your changes are not saved.</strong>}
          {leaving ? <><button type="button" onClick={() => setLeaving(false)}>Keep editing</button><button type="button" className="danger" onClick={onClose}>Discard them</button></> : <button type="button" disabled={busy} onClick={close}>Cancel</button>}
          <button className="primary" disabled={busy || (!changed && !fresh) || !!problem}>{busy ? 'Saving…' : fresh ? 'Make the file' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );

}
