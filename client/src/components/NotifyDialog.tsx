// ----------------------------------------------------------------------------------
//  Name:    NotifyDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Tells the subscribers of a schema what changed, or what its current versions are. It
//           shows the email made from the template, copies it and opens the mail program of the
//           user, who sends it. The templates are edited here too.
//
//  Exported API:
//   • NotifyDialog()               → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CircleCheck, Copy, Mail, PencilLine, Undo2 } from 'lucide-react';
import { CommitBox } from './CommitBox';
import { Modal } from './Dialogs';
import { loadGitSettings } from '../lib/git/git';
import { emailHtml, emailText, FILL_INS, fillIn, loadTemplate, mailtoLink, resetTemplate, saveTemplate, templateProblems, valuesFor, type EmailKind, type Template } from '../lib/emails';
import { announce, loadNotice, type Notice } from '../lib/notices';
import { isEmail, type CatalogFile } from '../lib/registry';
import { count } from '../lib/text';
import type { Workspace } from '../lib/workspace';

// ── Types ──────────────────────────────────────────────────
interface Props {
  ws:        Workspace;
  file:      CatalogFile;                    // as it is on disk
  schema:    string;                         // its ID
  only?:     string[];                       // the addresses to start with, such as new subscribers; they get the current state
  onChange?(): void;                         // something was announced
  onClose(): void;
}

// ── Helpers ────────────────────────────────────────────────
const MY_EMAIL = 'schema-explorer.my-email';

function myEmail(): string {

  try {

    return localStorage.getItem(MY_EMAIL) ?? loadGitSettings().email;

  } catch {

    return '';

  }

}

const hostOf = (url: unknown) => {

  try {

    return new URL(String(url)).host;

  } catch {

    return '';

  }

};

// ── Dialog ─────────────────────────────────────────────────
export function NotifyDialog({ ws, file, schema: id, only, onChange, onClose }: Props) {

  const schema = file.catalog.schemas.find((s) => s.id === id)!;
  const people = schema.subscribers;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [kind, setKind] = useState<EmailKind>(only ? 'state' : 'changes');
  const [template, setTemplate] = useState<Template | null>(null);
  const [edited, setEdited] = useState<string | null>(null);             // the template while it is edited
  const [own, setOwn] = useState(false);                                 // it is edited for this schema only
  const [left, setLeft] = useState<Set<string>>(() => new Set(only ? people.map((p) => p.email).filter((e) => !only.includes(e)) : []));
  const [toMe, setToMe] = useState(false);
  const [me, setMe] = useState(myEmail);
  const [message, setMessage] = useState('');
  const [online, setOnline] = useState(false);
  const [opened, setOpened] = useState<{ all: boolean; link: boolean } | null>(null);     // the email is in the mail program
  const [touched, setTouched] = useState<string[]>([]);                  // files that were changed
  const [done, setDone] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {

    let live = true;
    loadNotice(ws, file, schema).then((n) => {

      if (live) {

        setNotice(n);

        // Without changes there is only the current state to tell.
        if (!n.changes.length) {

          setKind('state');

        }

      }

    }, (e: Error) => live && setError(e.message));

    return () => {

      live = false;

    };

  }, [ws, file, schema]);

  useEffect(() => {

    let live = true;
    setTemplate(null);
    loadTemplate(ws, file, kind, id).then((t) => live && setTemplate(t), (e: Error) => live && setError(e.message));

    return () => {

      live = false;

    };

  }, [ws, file, kind, id]);

  const text = edited ?? template?.text ?? '';
  const mail = useMemo(() => (notice && fillIn(text, valuesFor(notice, file.catalog, message))), [notice, text, message, file]);
  const html = useDeferredValue(mail ? emailHtml(mail.body) : '');
  const problems = template ? templateProblems(text, kind) : [];
  const chosen = people.filter((p) => !left.has(p.email)).map((p) => p.email);
  const to = toMe ? (isEmail(me) ? [me] : []) : chosen;
  const host = hostOf(file.catalog.repo_url);
  const unfinished = notice?.drafts.filter((v) => (kind === 'state' ? true : notice.changes.some((c) => c.kind === 'added' && c.version === v))) ?? [];
  // Changes stay listed until everyone was told. The current state does not say what was edited, so it
  // counts only as the start.
  const counts = !!notice && !toMe && chosen.length === people.length && (kind === 'changes' || !notice.last);
  const templateChanged = edited !== null && edited !== template?.text;

  const attempt = async (run: () => Promise<void>) => {

    setBusy(true); setError('');

    try {

      await run();

    } catch (e) {

      setError((e as Error).message);

    }

    setBusy(false);

  };

  const close = () => (templateChanged || (message.trim() && !opened) ? setLeaving(true) : onClose());

  // ── Sending ───────────────────────────────────────────────
  const copyEmail = async () => {

    const as = (type: string, t: string) => ({ [type]: new Blob([t], { type }) });

    try {

      await navigator.clipboard.write([new ClipboardItem({ ...as('text/html', emailHtml(mail!.body)), ...as('text/plain', emailText(mail!.body)) })]);

    } catch {

      throw new Error('The browser did not allow copying. Allow this site to use the clipboard, and try again.');

    }

  };

  const send = () => attempt(async () => {

    await copyEmail();

    if (toMe) {

      try {

        localStorage.setItem(MY_EMAIL, me);

      } catch { /* it is just not remembered */ }

    }

    const link = mailtoLink(mail!.subject, to) ?? mailtoLink(mail!.subject, []);
    const a = document.createElement('a');
    a.href = link!;
    a.target = '_blank'; a.rel = 'noopener';          // in this tab, the browser would ask about unsaved work
    a.click();
    setOpened({ all: counts, link: mailtoLink(mail!.subject, to) !== null }); setCopied('');

  });

  const copyText = (what: string, t: string) => attempt(async () => {

    await navigator.clipboard.writeText(t);
    setCopied(what);

  });

  const sent = () => attempt(async () => {

    if (opened?.all) {

      const path = await announce(ws, file, notice!);
      setTouched((x) => [...new Set([...x, path])]);
      onChange?.();

    }

    setDone(true);

  });

  // ── Template ──────────────────────────────────────────────
  const edit = () => {

    setOwn(template!.from === 'own'); setEdited(template!.text); setError('');

  };

  const keep = (run: () => Promise<string>) => attempt(async () => {

    const path = await run();
    setTouched((x) => [...new Set([...x, path])]);
    setTemplate(await loadTemplate(ws, file, kind, id));
    setEdited(null); setLeaving(false);

  });

  // Puts a fill-in where the cursor is.
  const insert = (name: string) => {

    const el = area.current!, at = el.selectionStart, word = `{{${name}}}`;
    setEdited(text.slice(0, at) + word + text.slice(el.selectionEnd));
    requestAnimationFrame(() => {

      el.focus(); el.setSelectionRange(at + word.length, at + word.length);

    });

  };

  // ── Views ─────────────────────────────────────────────────
  const title = edited === null ? `Notify the subscribers of ${schema.title || id}` : `Template: ${kind === 'changes' ? 'what changed' : 'current versions'}`;

  if (done) {

    return (
      <Modal title={title} wide onClose={onClose}>
        <div className="tool-body">
          <p className="done-line"><CircleCheck size={16} /> {opened?.all ? 'Done. These changes are marked as announced.' : 'Done.'}</p>
          {!opened?.all && !toMe && kind === 'changes' && <p className="hint">You did not choose every subscriber, so the changes stay listed as not announced.</p>}
          {touched.length > 0 && <CommitBox ws={ws} paths={touched} suggested={`Announce ${schema.id}${schema.latest_version ? ` ${schema.latest_version}` : ''} to its subscribers`} />}
          <div className="actions"><button className="primary" onClick={onClose}>Close</button></div>
        </div>
      </Modal>
    );

  }

  const preview = (
    <div className="mail-shown">
      <div className="mail-subject"><span>Subject</span> <strong>{mail?.subject}</strong></div>
      <iframe title="How the email looks" sandbox="" srcDoc={`<!doctype html><meta charset="utf-8"><base target="_blank"><body style="margin:14px;background:#fff">${html}`} />
    </div>
  );

  const ask = leaving && (
    <>
      <strong className="edit-ask" role="alert">{templateChanged ? 'Your changes to the template are not saved.' : 'The email is not sent yet, and your message will be lost.'}</strong>
      <button type="button" onClick={() => setLeaving(false)}>Keep editing</button>
      <button type="button" className="danger" onClick={onClose}>Close anyway</button>
    </>
  );

  return (
    <Modal full title={title} onClose={close}>
      <div className="tool-body notify">
        {edited !== null && (
          <>
            <div className="notify-cols">
              <div className="notify-side">
                <label>For
                  <select value={own ? 'own' : 'shared'} disabled={busy} onChange={(e) => setOwn(e.target.value === 'own')}>
                    <option value="shared">All schemas</option>
                    <option value="own">Only {schema.title || id}</option>
                  </select>
                </label>
                {!own && template?.from === 'own' && <p className="hint">{schema.title || id} has its own template, which it keeps using. This changes the one of the other schemas.</p>}
                <label className="notify-text">Text
                  <textarea ref={area} value={edited} spellCheck disabled={busy} onChange={(e) => {

                    setEdited(e.target.value); setLeaving(false);

                  }} />
                </label>
                <div className="fill-ins" role="group" aria-label="Put in">
                  <span>Put in:</span>
                  {Object.entries(FILL_INS).map(([n, what]) => <button type="button" key={n} className="small" title={what} onClick={() => insert(n)}>{n}</button>)}
                </div>
                <p className="hint">The first line is the subject. Use **bold**, [text](link) and “- ” for a list. A paragraph with nothing to fill in is left out.</p>
              </div>
              {preview}
            </div>
            {problems.map((p) => <div key={p} className="err-text" role="alert">{p}</div>)}
            {error && <div className="err-text" role="alert">{error}</div>}
            <div className="actions">
              {ask || (
                <>
                  {template && template.from !== 'original' && (
                    <button type="button" className="to-left" disabled={busy} onClick={() => keep(() => resetTemplate(ws, file, kind, template.from === 'own' ? id : ''))}><Undo2 size={14} /> {template.from === 'own' ? 'Use the template of all schemas' : 'Go back to the original'}</button>
                  )}
                  <button type="button" disabled={busy} onClick={() => setEdited(null)}>{templateChanged ? 'Discard changes' : 'Back'}</button>
                  <button type="button" className="primary" disabled={busy || problems.length > 0 || (!templateChanged && own === (template?.from === 'own'))} onClick={() => keep(() => saveTemplate(ws, file, kind, own ? id : '', edited))}>Save the template</button>
                </>
              )}
            </div>
          </>
        )}
        {edited === null && (
          <>
            <div className="notify-cols">
              <fieldset className="notify-side" disabled={busy || !!opened}>
                <div className="seg" role="radiogroup" aria-label="What to tell">
                  <button type="button" role="radio" aria-checked={kind === 'changes'} className={kind === 'changes' ? 'on' : ''} disabled={!notice?.changes.length} onClick={() => setKind('changes')}>What changed{notice && ` (${notice.changes.length})`}</button>
                  <button type="button" role="radio" aria-checked={kind === 'state'} className={kind === 'state' ? 'on' : ''} onClick={() => setKind('state')}>Current versions</button>
                </div>
                {notice && <p className="hint">{!notice.last ? 'Nothing was announced from this app before, so only the latest version counts as new.' : notice.changes.length ? `Changes since ${notice.last.date}.` : `Nothing changed since ${notice.last.date}.`}</p>}
                <div className="seg" role="radiogroup" aria-label="Who gets it">
                  <button type="button" role="radio" aria-checked={!toMe} className={toMe ? '' : 'on'} onClick={() => setToMe(false)}>Subscribers ({chosen.length})</button>
                  <button type="button" role="radio" aria-checked={toMe} className={toMe ? 'on' : ''} onClick={() => setToMe(true)}>Only me, as a test</button>
                </div>
                {toMe && <label>Your email<input type="email" value={me} aria-invalid={!isEmail(me)} onChange={(e) => setMe(e.target.value.trim())} /></label>}
                {!toMe && !people.length && <p className="hint">This schema has no subscribers yet. Add them in the registry.</p>}
                {!toMe && people.length > 0 && (
                  <details open={!!only}>
                    <summary>{chosen.length === people.length ? 'Everyone' : `${chosen.length} of ${people.length}`}, in Bcc</summary>
                    <div className="notify-people">
                      {people.map((p) => (
                        <label key={p.email} className="check" title={p.email}><input type="checkbox" checked={!left.has(p.email)} onChange={(e) => {

                          const next = new Set(left);

                          if (e.target.checked) {

                            next.delete(p.email);

                          } else {

                            next.add(p.email);

                          }

                          setLeft(next);

                        }} />{p.name || p.email}</label>
                      ))}
                    </div>
                  </details>
                )}
                <label>Your message (optional)<textarea rows={4} value={message} placeholder="e.g. what was edited, or by when to move" onChange={(e) => {

                  setMessage(e.target.value); setLeaving(false);

                }} /></label>
                {message.trim() && !/\{\{\s*message\s*\}\}/.test(text) && <div className="reg-issue warning"><AlertTriangle size={14} /> The template has no {'{{message}}'}, so your message is not in the email.</div>}
                {unfinished.length > 0 && <div className="reg-issue warning"><AlertTriangle size={14} /> The release notes of {unfinished.join(', ')} are not finished. Complete them on the Change requests page first.</div>}
                <button type="button" className="to-left" disabled={!template} onClick={edit}><PencilLine size={14} /> Edit the template…</button>
                {!toMe && host && <label className="check"><input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} />Everything is pushed to {host}, so the links work</label>}
              </fieldset>
              {preview}
            </div>
            {problems.map((p) => <div key={p} className="err-text" role="alert">{p} Edit the template to correct it.</div>)}
            {error && <div className="err-text" role="alert">{error}</div>}
            {opened && (
              <div className="notify-next" role="status">
                <strong>The email is copied. Now in Outlook:</strong>
                <ol>
                  {!opened.link && <li>There are too many subscribers to fill in. <button type="button" className="small" onClick={() => copyText('people', to.join('; '))}><Copy size={13} /> Copy the addresses</button> and paste them in Bcc. Then choose “Copy and open again” here.</li>}
                  <li>Click in the new email and press Ctrl+V.</li>
                  <li>Look it over, and press Send.</li>
                </ol>
                <p className="hint">No new email? Make one yourself and paste. {copied === 'people' ? 'The addresses are copied.' : <button type="button" className="link" onClick={() => copyText('people', to.join('; '))}>Copy the addresses</button>} {copied === 'subject' ? 'The subject is copied.' : <button type="button" className="link" onClick={() => copyText('subject', mail!.subject)}>Copy the subject</button>}</p>
              </div>
            )}
            <div className="actions">
              {ask || (opened ? (
                <>
                  <button type="button" disabled={busy} onClick={() => setOpened(null)}>Back</button>
                  <button type="button" disabled={busy} onClick={send}>Copy and open again</button>
                  {toMe ? <button type="button" className="primary" onClick={() => {

                    setOpened(null); setToMe(false);

                  }}>Continue with the subscribers</button> : <button type="button" className="primary" disabled={busy} onClick={sent}><CircleCheck size={14} /> I sent it</button>}
                </>
              ) : (
                <>
                  <button type="button" onClick={close}>Close</button>
                  <button type="button" className="primary" title={!toMe && host && !online ? `First tick that everything is pushed to ${host}` : undefined} disabled={busy || !mail || !template || problems.length > 0 || !to.length || (!toMe && !!host && !online)} onClick={send}><Mail size={14} /> Copy and open in Outlook{!toMe && to.length > 0 && ` (${count(to.length, 'person').replace('persons', 'people')})`}</button>
                </>
              ))}
            </div>
            {touched.length > 0 && !opened && <CommitBox ws={ws} paths={touched} suggested="Update the email templates" quiet />}
          </>
        )}
      </div>
    </Modal>
  );

}
