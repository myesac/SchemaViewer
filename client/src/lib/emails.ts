// ----------------------------------------------------------------------------------
//  Name:    emails.ts
//  Author:  Mark Casey
//
//  Purpose: The emails to the subscribers of a schema: the templates with their fill-ins, and the
//           email as HTML and as text. The user's own mail program sends it.
//
//  Exported API:
//   • EmailKind, Email, Template   → types
//   • FILL_INS                     → Record<string, string>
//   • DEFAULT_TEMPLATES            → Record<EmailKind, string>
//   • loadTemplate()               → Promise<Template>
//   • saveTemplate(), resetTemplate() → Promise<string>
//   • templateProblems()           → string[]
//   • valuesFor()                  → Record<string, string>
//   • fillIn()                     → Email
//   • emailHtml(), emailText()     → string
//   • mailtoLink()                 → string | null
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { EMAILS_FOLDER } from './config';
import { besideCatalog, versionLink, type Notice } from './notices';
import { blocksOf } from './plain-markdown';
import { esc } from './print-page';
import { isEmail, slug, today, type Catalog, type CatalogFile } from './registry';
import { isObj } from './schema-model';
import type { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
export type EmailKind = 'changes' | 'state';

export interface Email { subject: string; body: string }        // the body is Markdown

export interface Template {
  text: string;
  from: 'own' | 'shared' | 'original';                           // of this schema, for all schemas, or of the app
}

// ── Constants ──────────────────────────────────────────────
const FILES: Record<EmailKind, string> = { changes: 'changes.md', state: 'current-state.md' };
const FILL_IN = /\{\{\s*([\w-]+)\s*\}\}/g;
const LONGEST_LINK = 2000;                                        // Windows cuts off longer ones

// What can be used in a template, with what it stands for.
export const FILL_INS: Record<string, string> = {
  schema:      'The title of the schema',
  version:     'The latest version',
  latest:      'A sentence with the latest version and its date',
  summary:     'The changes in a few words, for the subject',
  changes:     'The list of changes since the last email',
  versions:    'A table of all versions, with their status and end date',
  message:     'The message you write when you send it',
  description: 'The description of the schema',
  docs:        'The link to the documentation',
  contact:     'The person in the catalog who maintains the schemas',
  today:       'The date of today',
};

const FOOT = '{{docs}}\n\nYou get this email because you are a subscriber of {{schema}}. To change that, write to {{contact}}.\n';

export const DEFAULT_TEMPLATES: Record<EmailKind, string> = {
  changes: `Subject: {{schema}}: {{summary}}\n\nHello,\n\nThis changed in **{{schema}}**:\n\n{{changes}}\n\n{{message}}\n\n{{latest}}\n\n${FOOT}`,
  state:   `Subject: {{schema}}: current versions\n\nHello,\n\nThis is the current state of **{{schema}}** on {{today}}. {{latest}}\n\n{{message}}\n\n{{versions}}\n\n${FOOT}`,
};

// ── Templates ──────────────────────────────────────────────
// @param id - of the schema the template is for; '' = for all schemas
const pathOf = (file: CatalogFile, kind: EmailKind, id: string) => besideCatalog(file, EMAILS_FOLDER, id && slug(id), FILES[kind]);

export async function loadTemplate(ws: Workspace, file: CatalogFile, kind: EmailKind, id: string): Promise<Template> {

  for (const [from, path] of [...(id ? [['own', pathOf(file, kind, id)] as const] : []), ['shared', pathOf(file, kind, '')] as const]) {

    if (await ws.has(path)) {

      return { text: await ws.read(path), from };

    }

  }

  return { text: DEFAULT_TEMPLATES[kind], from: 'original' };

}

// @returns the path of the file that changed
export async function saveTemplate(ws: Workspace, file: CatalogFile, kind: EmailKind, id: string, text: string): Promise<string> {

  const path = pathOf(file, kind, id);
  await ws.write(path, `${text.trim()}\n`);
  return path;

}

// Goes back from the own template to the shared one, or from the shared one to that of the app.
export async function resetTemplate(ws: Workspace, file: CatalogFile, kind: EmailKind, id: string): Promise<string> {

  const path = pathOf(file, kind, id);
  await ws.remove(path);
  return path;

}

function partsOf(template: string): Email {

  const [, subject, body] = /^\s*Subject:[ \t]*(.*)(?:\n([\s\S]*))?$/i.exec(template) ?? [null, '', template];
  return { subject: subject.trim(), body: (body ?? '').trim() };

}

// Why a template cannot be used.
export function templateProblems(template: string, kind: EmailKind): string[] {

  const { subject, body } = partsOf(template), used = [...template.matchAll(FILL_IN)].map((m) => m[1]);
  const unknown = [...new Set(used.filter((n) => !Object.hasOwn(FILL_INS, n)))], main = kind === 'changes' ? 'changes' : 'versions';
  return [
    subject ? '' : 'Start the first line with “Subject:” and the subject of the email.',
    body ? '' : 'Write the text of the email under the subject.',
    unknown.length ? `There is no ${unknown.map((n) => `{{${n}}}`).join(' or ')}. Choose one from the list.` : '',
    used.includes(main) || !body ? '' : `Add {{${main}}}, or the email does not say what it is about.`,
  ].filter(Boolean);

}

// ── Filling in ─────────────────────────────────────────────
//
// What the fill-ins stand for. Values without anything to say are ''.
// @param message - written by the user
//
export function valuesFor({ schema, changes, notes }: Notice, catalog: Catalog, message: string, day = today()): Record<string, string> {

  const cell = (t: string) => t.replace(/\|/g, '\\|');
  const latest = schema.versions.find((v) => v.version === schema.latest_version);
  const by = isObj(catalog.maintainer) ? catalog.maintainer : {}, name = String(by.name ?? ''), email = String(by.email ?? '');
  const short = changes.map((c) => c.short), url = schema.documentation_url ?? '';

  const rows = schema.versions.map((v) => [
    versionLink(v), v.deprecated ? 'Deprecated' : v === latest ? '**Latest**' : 'Supported', v.released ?? '', v.breaking ? 'Yes' : 'No', v.eol_date?.slice(0, 10) ?? '',
    notes[v.version] ? `[Read](${notes[v.version].replace(/[\s()]/g, encodeURIComponent)})` : '',
  ]);

  return {
    schema:      schema.title || schema.id,
    version:     schema.latest_version ?? '',
    latest:      latest ? `The latest version is **${versionLink(latest)}**${latest.released ? `, released on ${latest.released}` : ''}.` : 'No version is released yet.',
    summary:     short.length > 3 ? `${short.slice(0, 2).join(', ')} and ${short.length - 2} more changes` : short.join(', ') || 'no changes',
    changes:     changes.map((c) => `- ${c.text}`).join('\n') || 'Nothing changed since the last email.',
    versions:    rows.length ? ['| Version | Status | Released | Breaking | Ends | Release notes |', '|---|---|---|---|---|---|', ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n') : '',
    message:     message.trim(),
    description: schema.description ?? '',
    docs:        /^https?:\/\//i.test(url) ? `More about it: [${schema.title || schema.id}](${url.replace(/[\s()]/g, encodeURIComponent)})` : '',
    contact:     isEmail(email) ? `[${name || email}](mailto:${email})` : name || 'the owner of the schema',
    today:       day,
  };

}

export function fillIn(template: string, values: Record<string, string>): Email {

  // In one go, so that {{…}} in a value stays as it is. An unknown one stays too, and is reported.
  const fill = (t: string) => t.replace(FILL_IN, (all, n: string) => (Object.hasOwn(values, n) ? values[n] : all));
  const { subject, body } = partsOf(template);
  return { subject: fill(subject).replace(LINK, '$1').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim(), body: fill(body).replace(/\n\s*\n\s*\n/g, '\n\n').trim() };

}

// ── As HTML and as text ────────────────────────────────────
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const MARKS = /(`[^`]+`|\*\*(?:[^*]|\*(?!\*))+\*\*|\[[^\]]+\]\([^)\s]+\)|(?<![\w*])\*[^*\s](?:[^*]*[^*\s])?\*(?![\w*]))/;

// Outlook reads only styles that are on the element itself.
const FONT = 'font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1f2933';
const CELL = `${FONT};border:1px solid #c5ced8;padding:4px 10px;text-align:left;vertical-align:top`;

function inline(text: string): string {

  // Every second part is one that matched.
  return text.split(MARKS).map((part, i) => {

    if (i % 2 === 0) {

      return esc(part).replace(/\n/g, ' ');

    }

    const [, label, url] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part) ?? [];

    if (url) {

      return /^(https?:\/\/|mailto:)/i.test(url) ? `<a href="${esc(url)}" style="color:#0b6bcb">${inline(label)}</a>` : inline(label);

    }

    return part.startsWith('`') ? `<code style="font-family:Consolas,monospace">${esc(part.slice(1, -1))}</code>` : part.startsWith('**') ? `<strong>${inline(part.slice(2, -2))}</strong>` : `<em>${inline(part.slice(1, -1))}</em>`;

  }).join('');

}

// Nothing in the text can become part of the page itself.
export function emailHtml(body: string): string {

  const p = (html: string) => `<p style="margin:0 0 12px;${FONT}">${html}</p>`;

  return `<div style="${FONT}">${blocksOf(body).map((b) => {

    if (b.kind === 'table') {

      const [head, ...rows] = b.rows;
      return `<table style="border-collapse:collapse;margin:0 0 12px"><thead><tr>${head.map((c) => `<th style="${CELL};background:#eef2f6">${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td style="${CELL}">${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table><p style="margin:0 0 4px;${FONT}"></p>`;

    }

    if (b.kind === 'text') {

      return `${b.before && p(inline(b.before))}${b.items.length ? `<ul style="margin:0 0 12px;padding-left:24px">${b.items.map((x) => `<li style="margin:0 0 6px;${FONT}">${inline(x)}</li>`).join('')}</ul>` : ''}`;

    }

    return b.kind === 'code' ? `<pre style="margin:0 0 12px;font-family:Consolas,monospace;font-size:10pt">${esc(b.text)}</pre>` : p(`<strong>${inline(b.text)}</strong>`);

  }).join('')}</div>`;

}

// For mail programs that take only text.
export function emailText(body: string): string {

  const plain = (t: string) => t.replace(LINK, (_, label: string, url: string) => `${label} (${url.replace(/^mailto:/i, '')})`).replace(/\*\*/g, '').replace(/`/g, '');

  return blocksOf(body).map((b) => {

    if (b.kind === 'table') {

      const [head, ...rows] = b.rows;
      return rows.map((r) => `- ${r.flatMap((c, i) => (c ? [`${head[i] ?? ''}: ${plain(c)}`] : [])).join(', ')}`).join('\n');

    }

    return b.kind === 'text' ? [b.before && plain(b.before), ...b.items.map((x) => `- ${plain(x)}`)].filter(Boolean).join('\n') : plain(b.text);

  }).join('\n\n');

}

// ── Opening the mail program ───────────────────────────────
//
// Opens a new email with the subject and the recipients, in Bcc so that they do not see each other.
// Outlook separates them with ";". The text does not go along, as it would lose its layout.
// @returns null when there are too many recipients for a link
//
export function mailtoLink(subject: string, recipients: string[]): string | null {

  const url = `mailto:?bcc=${recipients.map(encodeURIComponent).join(';')}&subject=${encodeURIComponent(subject)}`.replace(/%40/g, '@');
  return url.length > LONGEST_LINK ? null : url;

}
