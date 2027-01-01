// ----------------------------------------------------------------------------------
//  Name:    notices.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests what subscribers are told: finding the changes, the record, the templates, the
//           email itself, and reading a list of people.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATES, emailHtml, emailText, fillIn, loadTemplate, mailtoLink, resetTemplate, saveTemplate, templateProblems, valuesFor } from '../emails';
import { announce, changesSince, loadNotice, newFolders, schemaOfFolder } from '../notices';
import { peopleIn } from '../people';
import { checkCatalog, loadCatalog, type Catalog, type CatalogFile, type CatalogSchema } from '../registry';
import { Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

// ── Fixtures ───────────────────────────────────────────────
const DAY = '2027-01-01';
const url = (v: string) => `https://git.example.com/tree/main/venue-schemas/${v}/venue.json`;

const venue: CatalogSchema = {
  id: 'venue', title: 'Venue', latest_version: '2.0.0', source_path: 'venue-schemas', documentation_url: 'https://docs.example.com/venue',
  subscribers: [{ name: 'Ada', email: 'ada@example.com' }],
  versions: [
    { version: '2.0.0', url: url('2.0.0'), source_path: 'venue-schemas/2.0.0/venue.json', released: '2026-12-01', breaking: true },
    { version: '1.0.0', url: url('1.0.0'), source_path: 'venue-schemas/1.0.0/venue.json', released: '2026-01-01' },
  ],
};
const other: CatalogSchema = { id: 'offer', title: 'Offer', source_path: 'offer-schemas', subscribers: [], versions: [] };
const catalog: Catalog = { maintainer: { name: 'Mark', email: 'mark@example.com' }, schemas: [venue, other] };

const open = async (more: Record<string, string> = {}) => {

  const folder = fakeFolder({
    'registry/catalog.json': JSON.stringify(catalog), 'venue-schemas/2.0.0/venue.json': '{"a":1}', 'venue-schemas/1.0.0/venue.json': '{}',
    'venue-schemas/2.0.0/RELEASE-NOTES.md': '# Venue\n\n> Draft, complete it.', ...more,
  });
  const ws = new Workspace(folder.root, false);
  return { ws, text: folder.text, file: await loadCatalog(ws) as CatalogFile };

};

const kinds = (s: CatalogSchema, last: Parameters<typeof changesSince>[1], day = DAY) => changesSince(s, last, {}, {}, day).map((c) => `${c.version} ${c.kind}`);
const edit = (version: string, patch: object): CatalogSchema => ({ ...venue, versions: venue.versions.map((v) => (v.version === version ? { ...v, ...patch } : v)) });
const known = { date: DAY, deprecated: false, versions: { '2.0.0': {}, '1.0.0': {} } };

// ── Tests ──────────────────────────────────────────────────
describe('finding the changes', () => {

  it('counts only the latest version as new when nothing was announced', () => {

    expect(kinds(venue, null)).toEqual(['2.0.0 added']);
    expect(kinds(other, null)).toEqual([]);

  });

  it('finds added, deprecated and removed versions, and end dates', () => {

    expect(kinds(venue, known)).toEqual([]);
    expect(kinds({ ...venue, deprecated: true }, known)).toEqual([' deprecated']);
    expect(kinds(edit('1.0.0', { deprecated: true, eol_date: '2027-09-01' }), known)).toEqual(['1.0.0 deprecated']);
    expect(kinds(edit('1.0.0', { eol_date: '2027-09-01' }), known)).toEqual(['1.0.0 end']);
    expect(kinds({ ...venue, versions: venue.versions.slice(0, 1) }, known)).toEqual(['1.0.0 removed']);
    expect(kinds(venue, { ...known, versions: { '1.0.0': { deprecated: true } } })).toEqual(['2.0.0 added', '1.0.0 restored']);

  });

  it('reminds once, in the 30 days before an end date', () => {

    const s = edit('1.0.0', { eol_date: '2027-01-31' }), last = (seen: object) => ({ ...known, versions: { '2.0.0': {}, '1.0.0': seen } });
    expect(kinds(s, last({ eol: '2027-01-31' }))).toEqual(['1.0.0 ending']);
    expect(kinds(s, last({ eol: '2027-01-31' }), '2026-12-31')).toEqual([]);
    expect(kinds(s, last({ eol: '2027-01-31' }), '2027-02-01')).toEqual([]);
    expect(kinds(s, last({ eol: '2027-01-31', reminded: '2027-01-31' }))).toEqual([]);

  });

});

describe('the record', () => {

  it('knows everything after it was announced, and notices a file that is edited, not one that is laid out again', async () => {

    const { ws, file, text } = await open();
    const first = await loadNotice(ws, file, venue, DAY);
    expect(first.changes.map((c) => c.kind)).toEqual(['added']);
    expect(first.changes[0].text).toContain('RELEASE-NOTES.md');
    expect(first.drafts).toEqual(['2.0.0']);

    expect(await announce(ws, file, first, DAY)).toBe('registry/announced.json');
    expect(text('registry/announced.json')).not.toContain('ada');
    await ws.write('venue-schemas/2.0.0/venue.json', '{\n  "a": 1\n}\n');
    expect((await loadNotice(ws, file, venue, DAY)).changes).toEqual([]);
    await ws.write('venue-schemas/2.0.0/venue.json', '{"a":2}');
    expect((await loadNotice(ws, file, venue, DAY)).changes.map((c) => c.kind)).toEqual(['edited']);

  });

  it('keeps what was announced for other schemas, also in the meantime', async () => {

    const { ws, file, text } = await open();
    const a = await loadNotice(ws, file, venue, DAY), b = await loadNotice(ws, file, other, DAY);
    await announce(ws, file, a, DAY);
    await announce(ws, file, b, DAY);
    expect(Object.keys(JSON.parse(text('registry/announced.json')!).schemas)).toEqual(['offer', 'venue']);

  });

  it('never overwrites a record that it cannot read', async () => {

    const { ws, file, text } = await open({ 'registry/announced.json': '<<<<<<< HEAD' });
    await expect(loadNotice(ws, file, venue)).rejects.toThrow('not valid JSON');
    expect(text('registry/announced.json')).toBe('<<<<<<< HEAD');

  });

  it('offers folders of schemas that are not in the catalog', async () => {

    const { ws, file } = await open({ 'airline-definition-schemas/x.md': '', 'proposed-schemas/y.json': '', 'fonts/z': '' });
    expect(await newFolders(ws, file, catalog)).toEqual(['airline-definition-schemas']);
    const added = schemaOfFolder('airline-definition-schemas');
    expect(added).toMatchObject({ id: 'airline-definition', title: 'Airline Definition Schema' });
    expect(checkCatalog({ schemas: [added] }, new Set())).toEqual([]);

  });

});

describe('the templates', () => {

  it('uses that of the schema, else the shared one, else that of the app', async () => {

    const { ws, file } = await open(), from = async () => (await loadTemplate(ws, file, 'state', 'venue')).from;
    expect(await from()).toBe('original');
    await saveTemplate(ws, file, 'state', '', 'Subject: all\n\n{{versions}}');
    expect(await from()).toBe('shared');
    expect(await saveTemplate(ws, file, 'state', 'venue', 'Subject: own\n\n{{versions}}')).toBe('registry/email-templates/venue/current-state.md');
    expect(await from()).toBe('own');
    await resetTemplate(ws, file, 'state', 'venue');
    expect(await from()).toBe('shared');

  });

  it('says what is wrong with one', () => {

    expect(templateProblems(DEFAULT_TEMPLATES.changes, 'changes')).toEqual([]);
    expect(templateProblems(DEFAULT_TEMPLATES.state, 'state')).toEqual([]);
    expect(templateProblems('Hello {{chnages}}', 'changes')).toHaveLength(3);

  });

});

describe('the email', () => {

  it('is filled in, without empty parts, and leaves what the message says alone', async () => {

    const { ws, file } = await open(), notice = await loadNotice(ws, file, venue, DAY);
    const mail = fillIn(DEFAULT_TEMPLATES.changes, valuesFor(notice, catalog, '', DAY));
    expect(mail.subject).toBe('Venue: 2.0.0 released (breaking)');
    expect(mail.body).not.toMatch(/\{\{|\n\n\n/);
    expect(fillIn('Subject: {{latest}}\n{{message}}', valuesFor(notice, catalog, 'use {{schema}}', DAY))).toEqual({ subject: 'The latest version is 2.0.0, released on 2026-12-01.', body: 'use {{schema}}' });

  });

  it('has links and a table, and nothing that runs', async () => {

    const { ws, file } = await open(), notice = await loadNotice(ws, file, venue, DAY);
    const { body } = fillIn(DEFAULT_TEMPLATES.state, valuesFor(notice, catalog, '<img src=x onerror=alert(1)> [a](javascript:alert(1)) [b](https://x.y/"onclick="z)', DAY)), html = emailHtml(body);
    expect(html).toContain(`<strong><a href="${url('2.0.0')}"`);
    expect(html).toContain('href="mailto:mark@example.com"');
    expect(html).toContain('<th');
    expect(html).not.toMatch(/<img|href="javascript|"onclick/);
    expect(emailText(body)).toContain(`Version: 2.0.0 (${url('2.0.0')}), Status: Latest`);

  });

  it('opens with the recipients in Bcc, unless the link gets too long', () => {

    expect(mailtoLink('A & B', ['a@x.com', 'b+c@x.com'])).toBe('mailto:?bcc=a@x.com;b%2Bc@x.com&subject=A%20%26%20B');
    expect(mailtoLink('A', Array.from({ length: 100 }, (_, i) => `someone.${i}@example.com`))).toBeNull();

  });

});

describe('reading a list of people', () => {

  it('reads recipients from Outlook, columns from Excel, and bare addresses', () => {

    expect(peopleIn('Casey, Mark <mark.casey@x.com>; Ada Byron <ada@x.com>')).toEqual([{ name: 'Mark Casey', email: 'mark.casey@x.com' }, { name: 'Ada Byron', email: 'ada@x.com' }]);
    expect(peopleIn('Name\tEmail\r\nAda Byron\tada@x.com\r\nbob@x.com\tBob Hope')).toEqual([{ name: 'Ada Byron', email: 'ada@x.com' }, { name: 'Bob Hope', email: 'bob@x.com' }]);
    expect(peopleIn('c_Raul.Lukacs@x.com, daniel.tomkins@x.com\nRAUL <C_raul.lukacs@x.com>').map((p) => p.name)).toEqual(['Raul Lukacs', 'Daniel Tomkins']);

  });

});
