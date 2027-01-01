# Viasat Schema Hub

A web app to create, edit, check and release JSON Schemas. React 19, Vite, Monaco and Ajv in `client`; a small Express server in `server`. The repository and folder keep older names (SchemaViewer, SchemaExplorer). See `README.md` for what the app does. `docs/project-memory.md` has the decisions made so far and what is open: read it before you plan something, and keep it up to date. This repository is public, so write nothing private in either file.

## Commands
Run these from the repository root.
- `npm run dev`: client on 5173, server on 3001. These may already be running for the user; do not stop them.
- `npm run lint` (`npm run lint:fix`), `npm run typecheck`, `npm test`, `npm run build`. The first three can run at the same time.

## Rules
- **Ask before every `git push`.** Commit each tested stage locally, then ask once.
- **Raise the version before every push**, in a commit: `npm version patch --no-git-tag-version` for fixes, `minor` for something new, `major` for a big change. It is only in `package.json` and `package-lock.json` in the root folder.
- **Nothing is stored on the server.** Files stay in folders on the user's computer (File System Access API). The server serves the app and relays git to github.com (`/git-proxy`). No login or token gate.
- **Do not change the `adf-schemas` folder** next to this one: it holds real data. Test with copies.
- **Keep the `schema-explorer…` storage names** (localStorage keys and the IndexedDB name). Renaming them loses people's folders, settings and open work.
- Remote `$ref`s are not fetched.
- The Design view is off by default and has to stay reachable from the Tools menu.
- Save and Ctrl+S save only the panel in use, which has the thick border; for the inspector that is the schema.
- The app has to work down to 768px wide.

## Code style
ESLint enforces most of it; run `npm run lint:fix`.
- Every source file starts with a Name / Author / Purpose header, and a list of its exports where it has any. Keep that list up to date.
- `// ── Section ──` headers, braces on every block, blank lines inside blocks and around control structures.
- 2 spaces in TypeScript, 4 in CSS and HTML; single quotes.
- Text in the app is plain and short, and says what to do next.

## Where things are
- `client/src/App.tsx` only puts the page together. What it does is in `client/src/hooks`:
  - `use-documents`: the schema and data documents; opening, saving, and asking before changes are lost
  - `use-commands`: every command once; the menus, palette and shortcuts are made from that list
  - `use-airlines`: the Airline files page
  - `use-check-files`: the Check data files page, and its last result
  - `use-places`: the folders in the root folder (the one of the registry) that can be chosen in the settings
  - `use-candidates`: the Change requests page; which change requests (SCR files) are in the schema of their version, and the ticks, statuses, moves, decisions, texts, release notes and new requests that it saves
  - `use-release-requests`: the change requests of the version that is being promoted, and those that are not in the schema yet or not approved; also whether there is an impact report about this schema
  - `use-impact`: the impact report of a version, while its window is open. Two windows open it: the Change requests page, about the schema on disk, and Promote, about the one in the Schema panel
  - `use-map`: the change requests of all schemas for the map of the registry, and whether a version is on GitHub
  - `use-notices`: for each schema in the registry, what its subscribers were not told yet
  - `use-schema-folder`: the folder the schemas to check with come from. A schema that is not in the open folder has `outside` instead of `path`
  - `use-data-history`: undo and redo in the form
  - `use-recent`: the files used last, for the start page
  - `use-new-version`: whether the server has another version than this tab; works only in a built app, as `npm run dev` has no `version.json`
- `client/src/lib` has the logic, without React, and its tests in `__tests__`. `fake-folder.ts` there stands in for a folder on disk.
- `lib/config.ts` has the default folders and repository addresses.
- `client/images` has the logo of the top bar, one version for dark and one for light mode, and the icon of the browser tab.
- The splash screen is in `client/index.html`, so it shows before the app is downloaded. Its logo is a small pixel picture in the page itself. Its pixel font has only the characters it uses: add a glyph before using a new one.

## Easy to get wrong
- The check runs in a worker, so `result` can belong to an earlier text. Look at `current` or `checking` from `use-validation` before you act on it or call the data valid.
- A reload brings back the open files, but not what is only in memory. When you add something like that, such as a form that is kept after its window is closed, name it in `lostOnReload()`, so that the offer to reload asks first.
- Autosave starts again whenever a value of the session changes. Objects in the session have to stay the same between renders (`useMemo`), or saving is delayed.
- Preparing a very large schema can take many seconds. Do it in a worker (`validator.worker.ts`, `airline-check.worker.ts`, `check-files.worker.ts`, `impact.worker.ts`, `optimiser.worker.ts`), never on the page.
- ESLint adds blank lines around blocks, which separates an `eslint-disable-next-line` from its line. Put `eslint-disable-line` on the line itself.
- The Schema Optimiser uses fixed rules, no AI. A change that is on by default must not alter which data is valid; `optimiser-check.ts` tests this before the result can be used.
- `stateOf()` says what a status means, and `approvalGap()` whether a request is approved (the index counts too). Use these instead of reading a status yourself. A request in a released schema keeps the status Landed.
- Text from files goes into a page to print only through `esc()` or `markdownHtml()` (`print-page.ts`, `plain-markdown.ts`).
- A release writes the schema, its examples, a draft of the release notes and the catalog. Use `writeRelease()`, which puts everything back if one of them fails.
- A change request counts as applied only when the schema itself names it (`candidate-check.ts`). When you add one to a schema, name its SCR in the schema's first `$comment` or in a description.
- Each schema has its own change requests, in `change-candidates` in its own folder, beside its versions. The catalog names that folder (`source_path`); `places.released` is only that of the main schema. Use `schemaTypes()` or `typeOf()`, and never put the path together yourself. The index of the main schema has the words and the template for all. When the folder of a schema changes, `schema-rename.ts` moves its requests and corrects the links; when its ID changes, the record in `announced.json` goes along. Both are saved together with the catalog. The page is called Change requests; the code and the folder keep the older name, candidates. SCR numbers are unique over all schemas (`idsIn()`).
- `useCandidates` shows one schema at a time. What it read belongs to a `place`, and is not used for another one.
- The map (`schema-map.ts`, `MapView`, `MapDetails`) goes by the ticks and the index, and does not check the schemas itself. Its words for a state are in `TONE_TEXT` and `NEXT`.
- The notes above the pages are in `PageNote.tsx`. Change them when a page changes.
- The ticks are in `applied.json` beside the SCR files, which the team shares through git. Change them only with `changeTicks()`, and write nothing in it that differs from person to person for the same result, or git gets conflicts.
- The SCR files and their index are changed only after the user saw what changes (`candidate-files.ts`), and everything else in them stays as it is. `candidate-index.ts` has the tables of the index, `candidate-text.ts` the text of one request, `md-links.ts` the links, `text-gaps.ts` what is still to write.
- Several requests are changed together with `planEdits()` and `saveEdits()`, never one by one: they share the index and link to each other, and all of them are saved or none. `decisions.ts` has the rules for a decision, for one request and for many.
- The impact report (`impact.ts`) finds definitions at any depth by the names of their properties, and checks each with the version it names, else with the version before. Releases, and top-level names that start with `_`, do not count. A saved report never replaces an earlier one. `impact-compare.ts` reads saved reports back from their Markdown: when you change the columns or the last line of a report, change it there too. Reports that a person wrote are shown, but not compared.
- Subscribers are told through the user's own mail program: `NotifyDialog` copies the email and opens a `mailto:` link, and the app itself sends nothing. `notices.ts` finds the changes by comparing the catalog and the schema files with `announced.json`; `emails.ts` has the templates and fill-ins.
- Whatever saves a changed list of subscribers asks first when many are removed: `manyLost()` finds them, `LostSubscribers` shows them.
- `announced.json` is shared through git: no names or addresses in it. It changes only after the user says the email was sent to every subscriber.
- Text in an email goes through `emailHtml()`, which puts the styles on each element, as Outlook ignores others.
- The words, statuses and columns follow the README in `change-candidates`. A new request uses the template in that README, and `MAIN_BRANCH` is where these files may be changed.
- Git in the browser cannot read the settings of git on the computer. `withLineEndings()` stands in for `core.autocrlf`; without it a commit rewrites every line of a file with Windows line endings.
- What a schema describes is found in one place for the editor, the form, **Check data files** and the impact report: `find-entries.ts` (at any depth) and `sample-lists.ts` (lists). A list that has entries the search at any depth would miss goes first, so nothing is left out of a check without a word. Only a list that the user chose is remembered, never a guess.
- In data files, airlines can be keys (`"AAL": {…}`, also `aal` and `ETD_FFF`) or items with an `icao` property, with other values such as `lastRun` beside them. `find-airlines.ts` finds them, and `airlineFinder()` there says which airline a place in a file is about: the first one on the way down, as an airline can name its partners.
