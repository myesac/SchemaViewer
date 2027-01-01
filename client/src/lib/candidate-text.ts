// ----------------------------------------------------------------------------------
//  Name:    candidate-text.ts
//  Author:  Mark Casey
//
//  Purpose: Changes in the text of one change request: its status, the decision on it, and the text
//           of a new one. Everything that is not changed stays as it is written.
//
//  Exported API:
//   • OPEN_STATUSES, OUTCOMES      → string[]
//   • Outcome, Decision            → types
//   • State, stateOf(), shortStatus() → what a status means, and its first words
//   • statusAfter(), decidedStatus(), landedStatus(), landedIn() → status texts
//   • setStatus()                  → string
//   • decisionLine(), withDecision(), isPending() → string, string, boolean
//   • NewRequest                   → interface
//   • templateIn(), newText()      → string
//   • fileFor()                    → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { sectionOf } from './candidates';
import { slug } from './registry';

// ── Types ──────────────────────────────────────────────────
export type Outcome = (typeof OUTCOMES)[number];

// What a status means: "changed" is approved earlier, with a later change that is not approved yet.
export type State = 'approved' | 'changed' | 'deferred' | 'closed' | 'open';

export interface Decision {
  outcome: Outcome;
  who:     string;
  on:      string;                 // yyyy-mm-dd
  reason:  string;                 // '' = none
}

export interface NewRequest {
  id:       string;                // SCR-063
  question: boolean;               // it needs an answer before it can be a proposal
  title:    string;
  folder:   string;
  who:      string;
  on:       string;                // yyyy-mm-dd
  breaking: string;
  priority: string;
  what:     string;                // these four can be empty: the template then says what to write
  why:      string;
  fallback: string;
  upgrade:  string;
}

// ── Constants ──────────────────────────────────────────────
// What a request can be before there is a decision, and what can be decided.
export const OPEN_STATUSES = ['Proposed', 'Raised', 'Question', 'Held', 'Deferred'];
export const OUTCOMES = ['Approved', 'Approved with changes', 'Deferred', 'Rejected', 'Answered'] as const;

const PLAIN = new Set([...OPEN_STATUSES, ...OUTCOMES, 'Pending'].map((s) => s.toLowerCase()));
const MAX_SLUG = 50;

// For when the index has no template of its own.
const TEMPLATE = `# SCR-nnn — <short title>

- **Identified:** YYYY-MM-DD, <who>
- **Breaking?** <Breaking | Non-breaking>
- **Priority:** <Low | Medium | High>
- **Status:** Proposed

## What

<the concrete change being asked for>

## Why

<what breaks or is blocked without it, and how a consumer would use it>

## Upgrade / down-mapping

<breaking only: how existing data is converted, and back>

## If not accepted

<the fallback, and what is lost>

## Decision

Pending.

---

## More detail

<background, examples, open points>
`;

// ── Status ─────────────────────────────────────────────────
export function stateOf(status: string): State {

  const now = status.replace(/\*\*/g, '').split(/\bearlier:/i)[0].trim();

  if (/\b(changes proposed|needs mark)\b/i.test(now)) {

    return 'changed';

  }

  return /^(approved|landed)\b/i.test(now) ? 'approved' : /^deferred\b/i.test(now) ? 'deferred' : /^(rejected|answered|closed)\b/i.test(now) ? 'closed' : 'open';

}

// "Landed" for "Landed (3.0.0). Earlier: …"
export const shortStatus = (status: string) => status.split(/[(.;,]/)[0].trim();

// The version a status says it is in; undefined = it does not say.
export const landedIn = (status: string) => /landed (?:in |\()(\d+\.\d+\.\d+)/i.exec(status)?.[1];

//
// The status of a request that is in a released schema. What it said before is kept behind it, unless
// it was only "Approved", and the version is the one the status already names, if any.
// @returns null when it says so already
//
export function landedStatus(status: string, version: string): string | null {

  const was = status.trim();

  if (/^landed\b/i.test(was)) {

    return null;

  }

  const landed = `Landed (${landedIn(was) ?? version})`;
  return !was || /^approved$/i.test(was) ? landed : `${landed}. Earlier: ${was}`;

}

// A new status. An old one that says more than one of the usual words is kept behind it.
export function statusAfter(status: string, next: string): string {

  const was = status.trim();
  return !was || PLAIN.has(was.toLowerCase().replace(/\.$/, '')) ? next : `${next}. Earlier: ${was}`;

}

// The status after a decision. One that is written down later does not undo that a request has landed.
export const decidedStatus = (status: string, outcome: Outcome) => (/^\W*landed\b/i.test(status) ? status.trim() : statusAfter(status, outcome));

// ── Parts of a file ────────────────────────────────────────
//
// Changes "- **Name:** value" at the top; the value can go on in indented lines.
// @param change - gets the value as it is written
//
function setField(text: string, name: string, change: (was: string) => string): string {

  return text.replace(new RegExp(`^(- \\*\\*${name}:?\\*\\*:? *)(.*(?:\\n {2,}\\S.*)*)`, 'mi'), (all, head: string, was: string) => {

    const now = change(was);
    return now === was ? all : `${head.trimEnd()} ${now}`;

  });

}

// @param next - gets the status as it is written
export const setStatus = (text: string, next: (was: string) => string) => setField(text, 'Status', next);

// Where the text under a "## " heading is, up to the next heading and without a line (---) above that;
// null = there is no such heading.
function partAt(text: string, name: string): { head: number; start: number; end: number } | null {

  for (const m of text.matchAll(/^## +(.+)$/gm)) {

    if (m[1].split('(')[0].trim().toLowerCase() === name.toLowerCase()) {

      const start = m.index + m[0].length, rest = text.slice(start), next = /^## /m.exec(rest)?.index ?? rest.length;
      return { head: m.index, start, end: start + (/^---\s*$(?![\s\S])/m.exec(rest.slice(0, next))?.index ?? next) };

    }

  }

  return null;

}

function setPart(text: string, name: string, body: string): string {

  const at = partAt(text, name);
  return at ? `${text.slice(0, at.start)}\n\n${body.trim()}\n${at.end < text.length ? '\n' : ''}${text.slice(at.end)}` : text;

}

function dropPart(text: string, name: string): string {

  const at = partAt(text, name);
  return at ? text.slice(0, at.head) + text.slice(at.end) : text;

}

const renamePart = (text: string, name: string, to: string) => {

  const at = partAt(text, name);
  return at ? `${text.slice(0, at.head)}## ${to}${text.slice(at.start)}` : text;

};

// ── Decisions ──────────────────────────────────────────────
// "**Approved**, Mark, 2026-10-15: the reason."
export function decisionLine({ outcome, who, on, reason }: Decision): string {

  const why = reason.trim();
  return `**${outcome}**, ${who.trim()}, ${on}${why ? `: ${/[.!?)]$/.test(why) ? why : `${why}.`}` : '.'}`;

}

export const isPending = (text: string) => /^\W*pending\b/i.test(sectionOf(text, 'decision'));

//
// Writes a decision in its part of the file. It takes the place of "Pending"; earlier decisions stay
// above it.
//
export function withDecision(text: string, line: string): string {

  const at = partAt(text, 'decision');

  if (at) {

    const was = text.slice(at.start, at.end).trim(), rest = isPending(text) ? was.split(/\n\s*\n/).slice(1).join('\n\n') : '';
    return setPart(text, 'decision', isPending(text) ? [line, rest].filter(Boolean).join('\n\n') : [was, line].filter(Boolean).join('\n\n'));

  }

  // Before the line above "More detail", else at the end.
  const more = partAt(text, 'more detail')?.head ?? text.length, rule = /\n---\s*\n\s*$/.exec(text.slice(0, more));
  const place = rule ? rule.index + 1 : more, above = text.slice(0, place).trimEnd(), below = text.slice(place);
  return `${above}\n\n## Decision\n\n${line}\n${below && `\n${below}`}`;

}

// ── A new request ──────────────────────────────────────────
// The template in the index, else the one above.
export const templateIn = (index: string) => /^```\w*\n(# SCR-n[\s\S]*?)^```/m.exec(index)?.[1] ?? TEMPLATE;

// SCR-063-the-first-words-of-the-title.md
export function fileFor({ id, title }: Pick<NewRequest, 'id' | 'title'>): string {

  const words = slug(title).split('-');
  let name = '';

  for (const w of words) {

    if (name && name.length + w.length >= MAX_SLUG) {

      break;

    }

    name += (name && '-') + w;

  }

  return `${id}-${name.slice(0, MAX_SLUG) || 'new'}.md`;

}

//
// Fills in the template. What is not known yet keeps the words of the template, which say what to write.
//
export function newText(template: string, r: NewRequest): string {

  let text = template.replace(/SCR-nnn/gi, () => r.id).replace(/^# .*$/m, () => `# ${r.id} — ${r.title.trim()}`);
  const parts = [['What', r.what], ['Why', r.why], ['If not accepted', r.fallback], ['Upgrade / down-mapping', r.upgrade]];

  for (const [name, value] of [['Identified', `${r.on}, ${r.who.trim()}`], ['Breaking\\?', r.breaking], ['Priority', r.priority], ['Status', r.question ? 'Question' : 'Proposed']]) {

    text = setField(text, name, () => value);

  }

  for (const [name, value] of parts) {

    text = value.trim() ? setPart(text, name, value) : text;

  }

  if (r.question || /^non/i.test(r.breaking)) {

    text = dropPart(text, 'Upgrade / down-mapping');

  }

  return r.question ? [['What', 'Question'], ['Why', 'Why it matters'], ['If not accepted', 'PDS until answered']].reduce((t, [name, to]) => renamePart(t, name, to), text) : text;

}
