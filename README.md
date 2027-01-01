# Viasat Schema Hub

Open JSON files, generate JSON Schemas from them (Draft-07, 2019-09, 2020-12), check data against a schema, and release schemas to the ADF Registry.

- The **start page** (shown whenever the app is loaded, and by clicking the app name) leads to the main jobs: check data files, create a schema, manage the registry. **Continue with …** goes back to the files that were open. It lists the files you used last with the result of checking them; the list is kept in this browser only, and **Clear** empties it.
- The **Data** panel holds the JSON being checked, the **Schema** panel the schema. The line above them gives the result: how many entries match, and the most common cause of errors. The causes are listed at the bottom, the one that affects most entries first.
- **Check … against …** above the data chooses what the schema describes (the whole file, or every entry of a list in it, such as each airline) and which schema to use, including released versions from the registry. Entries are also found when they are spread over the file, such as `ACA › Definitions › ACA-Main` or one list of offers per airline. Published releases (in `Releases`, or with a `release_version`) are then left out, and the app says how many. The choice is remembered for each schema.
- Lines with errors are coloured, with the message beside them. Alt+F8 and Shift+Alt+F8 go to the next and previous error.

```bash
npm install
npm run dev        # client on http://localhost:5173, API on :3001
npm run build && npm start   # production: built client served by the API on :3001
npm run lint       # check code style (npm run lint:fix to apply)
```

The **version** is under the app name in the top bar; point at it to see when and from which commit it was built. **Settings › Folders and repository…** has it at the bottom, with **Copy** to paste it in a message about a problem. When the server has a newer version than the tab you have open, a line under the top bar offers to **Reload**. The app never reloads by itself, and asks first if something would be lost.

The number is in `package.json` in the root folder. To raise it: `npm version patch --no-git-tag-version` for fixes, `minor` for something new, `major` for a big change.

The server listens on all interfaces, port 3001. Set `HOST` / `PORT` to change it. The API has no authentication.

## Files
Schemas and data are files in a folder on your own computer. Choose **File › Open folder** (or press Ctrl+Shift+O) to open one; the app remembers it for the next visit. If the browser asks for access again, click **Reconnect** and, if offered, choose **Allow on every visit**; from then on the folder opens by itself. The server stores nothing, it only serves the app.
- The **Files** tab in the sidebar lists the folder's schemas (`*.schema.json`, or any file with a json-schema.org `$schema`) and data files. Click one to open it; "as data" / "as schema" opens it in the other pane.
- Each panel has its own **Save** button, which can be used when there is something to save. Ctrl+S saves only the panel you are in. The top bar shows both open files, with a dot on the ones that have unsaved changes; click one to go to its panel. The first save, and **Save as**, ask for a file name and a folder: pick one from the list, or **Browse…** to choose or create one. Choosing a folder outside the open one makes it the open folder.
- A data file over about 500 KB is not kept in the browser between visits; it is read from the folder again.
- Opening local folders needs Chrome or Edge. In other browsers, Open and Download work with single files.

### Settings
**Settings** (the cog in the top bar) **› Folders and repository** shows every folder the app uses, with what was found in it:
- **Root**: the folder with the repository, usually `adf-schemas`. Choose this one first; the others are then found in it.
- **Main schema** and **Registry**: folders inside the root, `venue-definition-schemas` and `registry` unless you choose others. The folders of the other schemas are in the catalog (**Folder** in the details of a schema).
- **Data** and **Schemas**: these can be anywhere on the computer.
- **Git repository**: the GitHub address that is offered for cloning.

A change is used at once and remembered in this browser. Folders and files are not moved or renamed.

## Git
The **Git** tab in the sidebar works with GitHub from the browser:
- **Repository root**: the address before the repository name, e.g. `https://github.com/owner/`. Change it in Git settings (the cog in the Git tab); it is remembered in this browser and used for new clones.
- **Clone**: open an empty folder and enter a repository name under the root (`adf-schemas.git`), or a full `https://github.com/owner/repo` URL.
- **Pull** fast-forwards the folder from GitHub. If both sides have new commits, resolve it with git on your computer.
- **Commit & push**: tick the changed files, write a message. Unsaved editor changes are not included until you save.
- **History**: commits that changed the open schema; compare any of them with the editor, or load one back.
- **Git settings** holds a GitHub fine-grained personal access token (Contents: read and write) and your commit name and email. They are remembered in this browser on this computer; use *Forget token* to remove it.
- Windows line endings in your files are no change: only the lines you changed are committed, as git for Windows does. A repository can say otherwise with `core.autocrlf` in its own configuration.
- GitHub does not accept git requests from web pages directly, so they go through this app's server (`/git-proxy`), which only forwards to github.com and stores nothing. Without HTTPS to the server, the token crosses the network in plain text.

## Shortcuts
| Keys | Action |
|---|---|
| Ctrl+S / Ctrl+Shift+S | Save / save as, for the panel you are in |
| Ctrl+O / Ctrl+Shift+O | Open a single file / open folder |
| Ctrl+Alt+N | Create schema from a template |
| F1 | Keyword help |
| Ctrl+Space | Keyword / value suggestions |
| Ctrl+1 / Ctrl+2 | Show or hide the Design view / Data panel |
| Ctrl+M | In an editor: switch Tab between indenting and leaving the editor |
| Ctrl+K | Command palette |
| ↑ / ↓ in the results | Go from error to error; Enter shows it |
| Alt+F8 / Shift+Alt+F8 | Next / previous data error |
| Arrow keys on a divider | Resize the panels |

In the design tree: arrows to move around, Insert to add a property, F2 to rename, Del to delete, Alt+↑/↓ to reorder, Ctrl+D to duplicate, Ctrl+Z/Y to undo and redo, right-click for all actions. Drag properties to reorder them.

## Tools
- **Check data files** (start page or File menu): tick data files, or whole folders, and choose one schema. `_assets`, which the tool that stores the definitions adds, is not counted as an error, here or in the Workspace. Each list has its own folder. Files in a `splitfiles` folder are listed only with **Show Split files** on; it is off at every visit, and is also on the two pages that create a schema. The schemas come from `proposed-schemas/Commair` in the open folder or the registry folder until you choose **use another folder**, which is remembered; the released versions are listed below them. A schema from another folder is saved back to that folder. **Check only this** beside a file opens just that one in the editor with its errors, and leaves the ticks as they are. Next time the same files are ticked already, with any new ones in a folder you ticked completely. A long check can be cancelled. One page then shows which files match, the causes with the files that have them, the result for each **airline** when the files are about several, **Export** for all errors together, as CSV or JSON, and **Summary (PDF)…** for one page to print or save as PDF, for people who do not use the app. Click an airline to see what is wrong in its data. Click a file to open it with its errors; the result stays until you choose other files. From the second check on, it also shows what is new, still there or fixed since the last one; for this, the errors (not the values) are kept in this browser until you choose **Forget them**. **Fix all…** beside a cause corrects it in all files: it lists the files first, then saves them, and **Put the files back** undoes that. In a git folder, the changed files can be committed and pushed from the same page. With a GitHub token saved, each check also asks GitHub whether there are newer commits, and offers to pull them first.
- **Create schema from an airline file** (start page, File menu, or **Airline files** in the top bar): takes a JSON file with several airlines to a released schema, in five steps on one page.
  1. **Split by ICAO**: `all-prospects.json` gives `all-prospects/AAL.json`, `all-prospects/ACA.json` and so on, each with exactly what the main file has for that airline. Airlines are found as keys (`"AAL": {…}`) or as items with an `icao` property; untick any you do not want. Splitting again shows what is new and changed first, and asks before it deletes the file of an airline that is gone.
  2. **Create the schema** from those files, or use one you have.
  3. **Check every file** against it. Errors are grouped by cause; click an airline to see them in its file.
  4. **Save the schema**.
  5. **Promote**: the main file, the airline files and the schema are read from disk and compared once more. If anything does not agree, nothing is released. Otherwise the airline files go with the schema, in `<folder>/<version>/examples/`, and are listed in the catalog.
- **Create schema from data** (start page or File menu): infers types, required properties, formats and (optionally) enums from the Data pane or pasted JSON. **List of samples** picks which array holds the samples: the top-level one, or one inside it (objects keyed by a code, such as one entry per airline, count too); the schema then describes a single item. With **Treat names that vary as keys**, objects such as `{ "ACA-Main": {…} }` get one schema for any name instead of one for each name.
- **Generate sample data**: fills the Data pane with an example that satisfies the schema (handles $ref, allOf/oneOf, if/then/else, formats and simple patterns).
- **Form view**: the Data pane's Form tab is a live form generated from the schema; edits write back to the JSON, with errors shown at the field they are about. Sections are closed, except those with errors, and **Only fields with errors** hides the rest. For a list, choose the entry to edit, or **Next with errors** to skip the ones that match; only that entry changes in the file. **Go to error** and the results list stay in the form while it is open. Ctrl+Z and Ctrl+Y undo and redo what was changed in the form.
- **Fix all…** (results list, beside a cause): corrects one cause everywhere. A table has a row for each place, with **Use for all** to give every row the same value, and **Paste from Excel…** to fill the rows by airline code from two copied columns; properties the schema does not allow can be removed. The data is checked again afterwards, and Ctrl+Z goes back.
- **Compare…** (results list): what is fixed, new or still there since an earlier version of the data, or since a file made with **Export** as JSON. When that file is about several files, the part about the open one is used.
- **Export** (results list): saves every error with its entry, place, value and line. **CSV** opens in Excel, to send to whoever owns the data. **JSON** can be used in Compare later; for one file or several the layout is the same: `files[].errors[]`. An export that is kept in the open folder is not listed as data.
- **Schema Optimiser**: reviews the open schema with fixed rules, in the browser; no AI, and nothing is sent anywhere. The report has a score, findings with their places, recommendations, a comparison and open questions, and can be saved as Markdown. It also makes an optimised version: repeated parts become definitions, and rules that do nothing are removed. That version can be used only after tests, with your open data and with examples and mistakes made from the schema, give the same results as the original.
- **Migrate**: converts between Draft-07, 2019-09 and 2020-12 (definitions↔$defs, dependencies, tuples, anchors, recursive/dynamic refs, $ref siblings) and lists every change first. Switching draft offers it automatically.
- **Design view** (Tools menu): a tree or diagram of the schema in the Schema panel, for editing without writing JSON.
- **Notes**: each page starts with a short note on what you see, what you can do and what you end up with. **Got it** closes it; the question mark at the top brings it back.
- **Map** (the first view of the ADF Registry): the registry in the middle, around it the schemas, their versions, and the change requests (SCRs) of the version you click. Colour and sign show how far each one is, and a moving dot means that something is still to do. Beside the map you see the steps of a version (requested, approved, in the schema, released, on GitHub, subscribers told) and what comes next. Drag to move, scroll to zoom, or use the arrow keys.
- **New schemas**: after you create one, the app offers to add it to the Registry (also in the "…" menu of the Schema panel): as a **draft**, which is listed with its owner and subscribers but has no version, or released at once.
- **ADF Registry**, the **List** view: what needs attention, an overview, and an editor for `registry/catalog.json`: schemas, versions and subscribers. The registry folder is chosen once and remembered separately from the data folder. Mistakes are pointed out, some with a one-click **Fix**, and the changes are shown before they are saved. Released versions open as copies, so Save cannot change them.
- **Subscribers** (in the ADF Registry): every schema has its own list in `registry/catalog.json`. The **Subscribers** view shows all people in one table, with a tick for each schema they follow. Type names, copy them from another schema, or use **Paste a list…** with names and addresses from Outlook or Excel. A change that removes three or more of them, or all, names them and has to be confirmed before it is saved, here and in Promote. A folder such as `airline-definition-schemas` that is not in the registry yet can be added with one click, so that it can have subscribers before its first version.
  - **Notify subscribers…** makes an email with **What changed** (versions released, edited, deprecated or removed, end dates, and a reminder in the 30 days before one) or the **Current versions**. You can add a message, leave people out, or send it to yourself first. **Copy and open in Outlook** opens a new email with the subscribers in Bcc; paste with Ctrl+V and send it. The app sends nothing by itself.
  - After **I sent it**, `registry/announced.json` remembers what was announced (no names or addresses), so the overview shows only what is new. Push it, and the whole team sees the same. If you left someone out, the changes stay listed.
  - **Edit the template…** changes the text of the emails, for all schemas or only for one. Fill-ins such as `{{changes}}` are replaced, and you see the result beside it. The templates are in `registry/email-templates`, and you can always go back to the original.
  - After promoting, and after saving the registry, the app offers to tell the subscribers. People you just added can get the current versions.
- **Promote** (also in the Schema panel): copies the schema to `<folder>/<version>/` in the registry folder and adds it to the catalog, as a new version or a new schema. If the open data does not match the schema, you have to tick a box to release it anyway. Change requests for that version that are not in the schema yet, or not approved, are listed as a warning. A request counts as approved when its status says so and the column Approved in `change-candidates/README.md` is filled in. It also warns when there is no impact report for the version, or when the schema is not the one the report was made with; **Make the impact report…** makes one right there, about the schema in the Schema panel, also when that is not saved. From the requests in the schema, a draft of `RELEASE-NOTES.md` can be written beside it, with one line and a link for each; you complete it in the same window. Notes that are there already stay as they are. Both this and the registry editor save to disk, then offer **Commit & push**.
- **Change requests** (top bar): choose a schema at the top. The requests of a schema are in `change-candidates` in its own folder, beside its versions, such as `venue-definition-schemas/change-candidates` and `tam-spreadsheet-schemas/change-candidates`, each with its own index and ticks. The words and the template in the index of the main schema count for all. A number is used only once for all schemas. When you give a schema another folder in the Registry, its change requests move there and links to them are corrected; you see this before you save. The page lists the requests (`SCR-….md`), by the schema version of the folder they are in, newest first. Those in `unassigned` are listed as open, those in `closed` at the end.
  - Each one is checked against the schema of its version, e.g. `venue-definition-schemas/3.0.0/venue-definition-schema.json`, and gets a tick when **that schema names it**: in the note at the top (`SCR-004, 005, 009; parts of 039`) or in the description or note of one of its parts. Click a request to read it, and click a place to see it in the schema.
  - **Have a look** means that only the release notes, or names that are new or gone since the version before, point to it. Decide yourself, and tick it.
  - A completed request is not checked again. New ones are checked when you open the page; **Full Review** checks all of them again and says what changed. A tick you set or removed yourself stays.
  - The ticks are in `change-candidates/applied.json`, so everyone who uses the repository has the same ones. The app makes this file at the first visit and offers **Commit & push** when it has changed. A tick you set or remove yourself has the name from your Git settings and the date.
  - A version that is not released yet is checked against its draft, `change-candidates/<version>/schema/…schema.json`, if that is in the folder. It says **In the draft**; the tick follows when the version is released.
  - **Update the status…** writes `Landed (3.0.0)` in the SCR files that are in a released schema, and in the table of `change-candidates/README.md`. You see each change first. What a longer status said is kept behind it.
  - **Assign…** beside an unassigned request moves it to a version, existing or new, with its row in `README.md` and the links to it. **Move to another version…** in an open request does the same for one that is not applied yet, also back to unassigned. Both can change the status too.
  - **New SCR…** makes a request with the next free number, from the template in `change-candidates/README.md`, and adds its row there. A question gets the headings for questions. Parts you leave empty keep the words of the template.
  - **Record a decision…** in an open request writes the decision, who made it and when, in the file and in the table of `README.md`. An approval also fills the column Approved. Deferred and rejected requests can leave their version at the same time. For a request that is in a released schema you can still write down a decision; it then stays in its version and keeps the status Landed.
  - **Edit the text…** in an open request opens its file beside how it reads. **Go to the next one** goes through the places that are still to write. When you change the title, status, priority or “Breaking?”, the row in `README.md` follows. **Edit the release notes…** under a version does the same for its `RELEASE-NOTES.md`. When a version was released without them, **Make a draft…** writes the same draft as a release does, from the requests in the schema and what the catalog says. You see and change it first; the file is made when you choose **Make the file**.
  - **Steering Review › Print the open requests…** prints the requests that are not decided yet, or saves them as PDF: what is asked, why, what happens without it, and room for the decision. Choose a version, and whether those without a version and the deferred ones come along.
  - **Steering Review › Enter the decisions…** is for after the meeting: all open requests in one list. Choose what was decided, give the reason, and say which version an approved request is for. Everything is saved in one go: all files, or none if something goes wrong. What you filled in is kept when you close the window, until you close the app.
  - **Impact report…** under a version checks the definitions in your data files with that schema, a draft or a released one, and compares each with the version it names now. It lists which definitions stop being valid, what causes the new errors, and which change requests name those properties. You can leave airlines out (`ZZ*, VIA`). Published releases are left out, and nothing is converted: for a version with a conversion, choose a folder with converted copies. **Save the report** makes `impact-report.md` in the folder of the version, or a file with the date in its name when there is one already. The window also opens the saved reports, and **Show what changed since** compares a report with an earlier one: which causes are solved or new, and which definitions changed.
  - The change requests are edited on the branch `main` only. On another branch the page says so, and the ticks that the check finds are not saved there.
- **$ref**: definitions show how many references they have. The inspector lists "Used by". External refs are resolved from the open folder: by relative path (`../common/address.schema.json`) or by a schema's `$id`. Remote URLs are not fetched. Click a reference to open that file.

## Screen sizes
The **View** menu shows and hides the panels and sidebar tabs. The panel in use has a thick, light border; that is the one Ctrl+S saves. In the inspector, Ctrl+S saves the schema. In windows up to 1000px wide, one panel is shown at a time, with tabs for Data, Schema and Design that show the open files. The app is meant for screens of 768px and wider.

## Layout
![Architecture: files from your folders pass through the workspace to the data and schema editors, are checked with Ajv in web workers, and are released to the ADF Registry, exported as results, or sent to GitHub through the git relay on the server](viasat-schema-hub-arch.svg)

- `client/src/lib/keywords.ts`: the keyword reference per draft. It drives the help panel, editor hovers, autocomplete and unknown-keyword warnings.
- `client/src/lib/validator.ts`: Ajv validation, plain-English errors, and mapping errors to text positions.
- `client/src/lib/schema-model.ts`, `schema-edits.ts`: the design-view tree, and text-preserving edits.
- `client/src/lib/optimiser.ts`, `optimiser-steps.ts`, `optimiser-check.ts`: the Schema Optimiser's rules, its changes, and the test that both versions agree.
- `client/build-info.ts` and `client/src/lib/app-version.ts`: the version of the app. The build also writes it to `version.json`, which open tabs compare with their own.
- `client/src/lib/find-airlines.ts`: finding the airlines in a file, and which airline a part of it is about.
- `client/src/lib/airline-files.ts`: splitting a file by ICAO, and checking that the files, the main file and the schema agree.
- `server/src/app.ts`: serves the built app, the git relay (`/git-proxy`) and a health check (`/api/health`).

## Tests
`npm test` runs the Vitest suites of the client (client/src/lib/__tests__) and the server (server/src/__tests__).

## Code style
Follows the MKC coding style guide. `eslint.config.js` enforces React's rules for hooks and the TypeScript rules: braces on every block, blank lines inside blocks and around control structures, single quotes, trailing commas and 2-space indentation. Every source file starts with a Name / Author / Purpose header.
