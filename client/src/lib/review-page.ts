// ----------------------------------------------------------------------------------
//  Name:    review-page.ts
//  Author:  Mark Casey
//
//  Purpose: A page for the Steering Review, to print or to save as PDF: the change requests that are
//           not decided yet, with what is asked, why, and what happens without it.
//
//  Exported API:
//   • ReviewGroup                  → interface
//   • groupName(), reviewGroups()  → string, ReviewGroup[]
//   • toWrite()                    → string[]
//   • breakingText()               → string
//   • reviewName(), reviewHtml()   → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { approvalGap, isBreaking } from './candidate-files';
import { isPending, shortStatus, stateOf } from './candidate-text';
import { askedIn, sectionOf, type Candidate, type CandidateGroup } from './candidates';
import { markdownHtml } from './plain-markdown';
import { esc, isoDay, pageHtml } from './print-page';
import { count } from './text';
import { isWritten } from './text-gaps';

// ── Types ──────────────────────────────────────────────────
export interface ReviewGroup {
  folder:   string;
  version:  boolean;               // false = the requests without a version
  open:     Candidate[];           // not decided yet
  deferred: Candidate[];
}

// ── Constants ──────────────────────────────────────────────
const PRIORITIES = ['high', 'medium', 'low'];

const STYLE = `
h2 { break-after: avoid; }
h3 { margin: 1.5mm 0 .3mm; font-size: 9pt; color: #555a68; break-after: avoid; }
ul { margin: 0; padding-left: 5mm; }
p + p, p + ul, ul + p, pre { margin-top: 1mm; }
code, pre { font: 9pt/1.4 Consolas, monospace; }
pre { margin-bottom: 0; padding: 1.5mm 2mm; white-space: pre-wrap; overflow-wrap: anywhere; background: #f3f4f7; }
.group { margin: 7mm 0 0; padding-bottom: 1mm; border-bottom: .5mm solid #1a1c23; font-size: 13pt; }
.about th:not(:nth-child(2)), .about td:not(:nth-child(2)) { width: 1%; white-space: nowrap; }
.about { margin-top: 4mm; }
.request { padding-bottom: 4mm; border-bottom: 1px solid #c9ccd6; overflow-wrap: anywhere; }
.request:last-child { border: 0; }
.request h2 { margin-top: 4mm; }
.decide { display: flex; flex-wrap: wrap; gap: 1mm 5mm; margin-top: 3mm; padding: 2mm 3mm; border: 1px solid #c9ccd6; border-radius: 2mm; break-inside: avoid; break-before: avoid; }
.decide .by { flex: 1; min-width: 60mm; border-bottom: 1px solid #8a8f9e; }
`;

// ── What is on it ──────────────────────────────────────────
export const groupName = (g: Pick<ReviewGroup, 'folder' | 'version'>) => (g.version ? `Schema ${g.folder}` : 'Without a version');

const rank = (c: Candidate) => (PRIORITIES.indexOf(c.priority.toLowerCase().split(/\W/)[0]) + PRIORITIES.length + 1) % (PRIORITIES.length + 1);          // none comes last
const byPriority = (list: Candidate[]) => [...list].sort((a, b) => rank(a) - rank(b));          // and by number, as they were

//
// The requests that need a decision, the important ones first. Groups without any are left out.
// For a version that is each one that is not approved, as all have to be before its release.
//
export function reviewGroups(groups: CandidateGroup[], index: string): ReviewGroup[] {

  return groups.filter((g) => g.kind !== 'closed').map((g): ReviewGroup => {

    const version = g.kind === 'version', is = (c: Candidate) => stateOf(c.status);
    const todo = g.items.filter((c) => (version ? approvalGap(c, index) !== '' : is(c) === 'open' || is(c) === 'changed' || is(c) === 'deferred'));
    return { folder: g.folder, version, open: byPriority(todo.filter((c) => is(c) !== 'deferred')), deferred: byPriority(todo.filter((c) => is(c) === 'deferred')) };

  }).filter((g) => g.open.length || g.deferred.length);

}

interface Part { heading: string; text: string }

// The three parts people decide on. Questions have other headings.
function partsOf(c: Candidate): Part[] {

  const question = !!sectionOf(c.text, 'question'), part = (...names: string[]) => names.map((n) => sectionOf(c.text, n)).find(Boolean) ?? '';
  return [
    { heading: question ? 'The question' : 'What is asked', text: askedIn(c.text) },
    { heading: question ? 'Why it matters' : 'Why', text: part('why', 'why it matters', 'why now', 'problem') },
    { heading: question ? 'PDS until it is answered' : 'If it is not accepted', text: part('if not accepted', 'pds until answered') },
  ];

}

// For a request that lacks one of those: what else it says above the decision, such as "Considerations".
function othersOf(c: Candidate): Part[] {

  const own = c.text.split(/^## +/m).slice(1).map((part) => ({ heading: part.split('\n', 1)[0].trim(), name: part.split(/[(\n]/, 1)[0].trim().toLowerCase() }));
  const end = own.findIndex((p) => p.name === 'decision' || p.name === 'more detail'), known = new Set(partsOf(c).map((p) => p.text));
  return own.slice(0, end < 0 ? own.length : end).map((p) => ({ heading: p.heading, text: sectionOf(c.text, p.name) })).filter((p) => isWritten(p.text) && !known.has(p.text) && !/^upgrade\b/i.test(p.heading));

}

// Without the remarks that can be behind it.
export const breakingText = (c: Candidate) => (isBreaking(c) ? 'Breaking' : /^\W*non/i.test(c.breaking) ? 'Non-breaking' : 'Not known yet');

// The headings that have no text yet.
export const toWrite = (c: Candidate) => partsOf(c).filter((p) => !isWritten(p.text)).map((p) => p.heading);

// ── The page ───────────────────────────────────────────────
//
// @returns {string} - e.g. "Steering Review 3.1.0 2027-01-01", which becomes the name of the PDF
//
export const reviewName = (folder: string, at: number) => `Steering Review ${folder} ${isoDay(at)}`;

function requestHtml(c: Candidate): string {

  const decision = isPending(c.text) ? '' : sectionOf(c.text, 'decision'), question = !!sectionOf(c.text, 'question');
  const missing = toWrite(c), parts = [...partsOf(c).filter((p) => isWritten(p.text)), ...(missing.length ? othersOf(c) : []), ...(decision ? [{ heading: 'Decision so far', text: decision }] : [])];
  const facts = [c.breaking, c.priority && `priority ${c.priority}`, shortStatus(c.status)].filter(Boolean).join(' · ');
  const choices = [...(question ? ['Answered'] : ['Approved', 'Approved with changes']), 'Deferred', 'Rejected'];

  return `<section class="request"><h2>${c.id} ${markdownHtml(c.title).replace(/^<p>|<\/p>$/g, '')}</h2><p class="sub">${esc(facts)}</p>${
    parts.map((p) => `<h3>${markdownHtml(p.heading).replace(/^<p>|<\/p>$/g, '')}</h3>${markdownHtml(p.text)}`).join('')
  }${missing.length ? `<h3>Not written yet: ${missing.join(', ')}</h3>` : ''}<div class="decide">${choices.map((x) => `<span>☐ ${x}</span>`).join('')}<span class="by">By, date and reason:</span></div></section>`;

}

//
// @param groups - what to print, each with its requests in "open"
// @param at     - the time now
//
export function reviewHtml(groups: Pick<ReviewGroup, 'folder' | 'version' | 'open'>[], at: number): string {

  const all = groups.flatMap((g) => g.open), breaking = all.filter(isBreaking).length, title = (c: Candidate) => markdownHtml(c.title).replace(/^<p>|<\/p>$/g, '');
  const rows = all.map((c) => `<tr><td>${c.id}</td><td>${title(c)}</td><td>${breakingText(c)}</td><td>${esc(c.priority)}</td><td>${esc(shortStatus(c.status))}</td></tr>`);

  return pageHtml(reviewName(groups[0].folder, at), STYLE, [
    `<h1>Steering Review${groups[0].version ? `: schema ${esc(groups[0].folder)}` : ''}</h1>`,
    `<p class="sub">${esc(new Date(at).toLocaleDateString([], { dateStyle: 'long' }))} · ${count(all.length, 'change request')} to decide${breaking ? `, ${breaking} of them breaking` : ''}</p>`,
    ...(all.length > 1 ? [`<table class="about"><thead><tr><th>Number</th><th>Change</th><th>Breaking?</th><th>Priority</th><th>Status</th></tr></thead><tbody>${rows.join('')}</tbody></table>`] : []),
    ...groups.flatMap((g) => [...(groups.length > 1 ? [`<h2 class="group">${esc(groupName(g))}</h2>`] : []), ...g.open.map(requestHtml)]),
  ]);

}
