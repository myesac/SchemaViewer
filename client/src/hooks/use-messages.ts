// ----------------------------------------------------------------------------------
//  Name:    use-messages.ts
//  Author:  Mark Casey
//
//  Purpose: What the app tells and asks the user: short notices, errors that stay until
//           dismissed, and questions in a dialog.
//
//  Exported API:
//   • Notify                       → type
//   • Messages                     → type
//   • useMessages()                → Messages
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useState } from 'react';
import type { Ask } from '../components/Dialogs';

// ── Types ──────────────────────────────────────────────────
export type Notify = (text: string, kind?: 'ok' | 'err') => void;
export type Messages = ReturnType<typeof useMessages>;

// ── Constants ──────────────────────────────────────────────
const NOTICE_MS = 3200;

// ── Hook ───────────────────────────────────────────────────
export function useMessages() {

  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');        // stays until dismissed
  const [ask, setAsk] = useState<Ask | null>(null);

  const notify: Notify = useCallback((text, kind = 'ok') => {

    if (kind === 'err') {

      setFailure(text); return;

    }

    setNotice(text);
    window.setTimeout(() => setNotice((t) => (t === text ? '' : t)), NOTICE_MS);

  }, []);

  //
  // Runs an action and shows its error, if any.
  // @param about - put before the error, e.g. the file it is about
  // @returns {Promise<boolean>} - true when it worked
  //
  const attempt = useCallback(async (action: () => unknown, about?: string): Promise<boolean> => {

    try {

      await action();
      return true;

    } catch (e) {

      notify(`${about ? `${about}: ` : ''}${(e as Error).message}`, 'err');
      return false;

    }

  }, [notify]);

  // Asks a question in an in-app dialog; resolves with the answer.
  const askUser = useCallback((q: Omit<Ask, 'resolve'>) => new Promise<'save' | 'confirm' | 'cancel'>((resolve) => {

    setAsk({ ...q, resolve: (a) => {

      setAsk(null); resolve(a);

    } });

  }), []);

  return { notice, failure, dismiss: () => setFailure(''), ask, notify, attempt, askUser };

}
