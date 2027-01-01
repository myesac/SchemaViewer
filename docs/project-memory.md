# Project memory

Decisions and working notes for Viasat Schema Hub, for working on it from any computer. The rules, the code map and the pitfalls are in `CLAUDE.md`; what the app does is in `README.md`. This file says what was decided and why. Last updated: 2027-01-01 (version 1.2.0).

**This repository is public.** Write nothing here about people, customers, subscribers, tokens or the content of the schema data.

## Use it on another computer
1. Clone this repository and run `npm install` in its root folder.
2. Clone `adf-schemas` next to it. The app reads and writes files there; tests use copies.
3. Start Claude Code in this folder. `CLAUDE.md` is read by itself and points to this file.
4. To fill Claude's own memory there as well, say: "Read docs/project-memory.md and save it to your memory."

Not in git, so choose or copy again: the folders, settings and GitHub token that the browser remembers, and the personal coding style guide (its main rules are in `CLAUDE.md`).

## How to work
- Plan before changing code, make small separate changes, and run lint, types and tests after each one.
- Commit each tested stage locally, raise the version, then ask once before pushing.
- Look at `git fetch`, `git status` and `git log` first: work also happens in other sessions and is pushed from other places.
- Repeat open questions briefly at the end of a report.

## Decisions

### Hosting, files and git
- The app runs on a server in the network, without login or token gate. The server only hosts it and relays git to github.com.
- Files stay on the user's computer. There is no server-side storage; the first version's database was removed.
- Git runs in the browser: clone, pull, commit and push, history and diff. Pushing to another git server: not yet.
- Remote `$ref`s are not needed.
- The version is shown under the app name. When the server has a newer one the app offers to reload, and never reloads by itself.

### Pages
- The app is called Viasat Schema Hub. Storage keys and the repository keep older names.
- Tabs: Registry, Workspace, Airline files, Change requests. Registry is first.
- Every load opens the start page, "What do you want to do?". **Continue with …** goes back to the files that were open.
- Every page has a note: what you see, what you can do, what you end up with.
- The Design view is off by default. Long forms open with sections closed, except those with errors.
- Save and Ctrl+S save only the panel in use. Screens down to 768px wide; phones are not polished.

### Registry
- It opens on a map: registry, schemas, versions, change requests. List and Subscribers are the other views.
- A new schema is offered to the Registry, as a draft or as a release.
- Changes are saved on disk only, then the app offers **Commit & push**.
- Promote copies the schema into the folder of its version and leaves the working file alone. Data that does not match, missing or unapproved change requests, and a missing impact report give a warning, not a block, as a breaking version can be meant to reject old data.
- Airline files are different: promoting is blocked until the main file, the airline files and the schema agree.

### Change requests (SCRs)
- Each schema has its own, in `change-candidates` in its own folder, beside its versions: `venue-definition-schemas/change-candidates`, `tam-spreadsheet-schemas/change-candidates`. The app finds the folder through `source_path` in the catalog, and does not look in the older place, `change-candidates` in the root.
- Changing the **Folder** of a schema in the Registry moves its requests and corrects links; changing its ID does not move them.
- A number is used once over all schemas. The index of the main schema has the words and the template for all.
- A request is ticked only when the schema of its version names it. Names of keys or release notes alone give "Have a look".
- Ticks are shared in `applied.json`. Working on a branch other than `main` gives a warning, not a block.
- Decisions can be recorded one by one or together after a review, also for requests that are applied already.
- Release notes are drafted by the app, with one line and a link per request, and completed by a person.
- The impact report compares each definition with the version it names, leaves published releases out, converts nothing, and never replaces an earlier report.
- The page is called Change requests; code and folders keep the older name, candidates.

### Subscribers
- One list per schema in the catalog, shown as one table with a tick per schema.
- Emails go through the user's own mail program. Nothing is sent by the app or automatically.
- What was announced is recorded in `registry/announced.json`, without names or addresses.

### Checking data
- One **Check data files** page for one or many files, with its own folder for schemas. `splitfiles` folders are hidden at every visit.
- Entries are found at any depth. One cause can be corrected everywhere, after the user confirms the list.
- Errors are exported as CSV (for Excel) or JSON (to compare). The print page has no values, as it is for people outside the app.
- The Schema Optimiser uses fixed rules, no AI.

### Logo
- The logo in the app was made from a large original picture, which stays out of the repository: never add `client/images/ApplicationLogo-Dark.png`.

## Checking in a browser
The scripts are not in this repository, so write them again on a new computer. What works:
- `playwright-core` with `channel: 'chrome'`, and Vite on a port of its own (5199), as 5173 and 3001 can be in use.
- Fill the browser's private file system (`navigator.storage.getDirectory()`) with copies, and replace `showDirectoryPicker` and the permission methods.
- Set `splash-seen` in sessionStorage to skip the splash screen.
- Run two scripts at a time, not together with the tests, and do not edit the source while they run.
- The offer to reload only works in a built app: build to another folder and serve that.

## Open
- Should `_assets` in data count as an error in both **Check data files** and the impact report, or in neither? Now only the first one counts it. The venue definition schemas themselves must not allow it.
- Links in `adf-schemas` that broke when the change requests moved: `venue-definition-schemas/3.0.0/RELEASE-NOTES.md` needs `../change-candidates/` instead of `../../change-candidates/`, and SCR-024 should link to SCR-017 in `closed`.
- Suggested, not chosen yet: check route groups and tags against the lists in the same file; export the errors of one airline; add the airlines to the print summary.
- Not tested yet: a push from inside the app with a real token, a real Outlook, Firefox, a screen reader, updating the app on its server, and the "On GitHub" step of the map on a real repository.
