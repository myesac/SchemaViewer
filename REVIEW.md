# Schema Explorer: Code and UI/UX Review

> **Kept for reference.** This describes the app as it was on 29 December 2026. File names, line numbers
> and sizes have changed since; `App.tsx` for one is now split into hooks and panels. See the README for how it works today.

Reviewed 29 December 2026, at commit `5a8e67c`, before a major release.

## Status (updated 29 December 2026)

Direction changed during the fixes: schemas and data now live in a local folder opened in the browser (File System Access API), and the server only serves the app. Git pull/push is planned next.

| Item | Status | Commit |
|---|---|---|
| C1 network exposure / open proxy | Remote fetching removed. No access control needed: the server stores no data. | fc8a96e, d911267, 57d768e |
| C2 tests | Vitest suite (54 tests) and CI on GitHub Actions | 48193e9, acf47ee |
| C3 / U2 slow validation | Compiled schema cached (data edits ~1 ms); validation in a Web Worker | 3877f55 |
| C4 bundle size | First download 3.9 MB → 0.96 MB (gzip, trimmed Monaco, cached chunk) | 14f8e5b |
| C5 stale $ref cache | References reload when the folder, its files or the document change | 57d768e |
| C6, C7 version restore / library delete | Fixed, then removed with the server library | d8c401c |
| C8 autosave | Fixed | d8c401c |
| C9 form preview | Fixed | 610994c |
| C10 remote fetch size | Removed with remote fetching | fc8a96e |
| C11 App.tsx size | 1,525 → ~1,200 lines: hooks, Toolbar, session. Further splitting (panes) possible | 44f98f1, d1f9970 |
| C12 virtualisation | Done: tree rows windowed above 300; diagram culls off-screen boxes above 150. Not yet profiled in a browser | |
| U1 generate overwrites | Fixed | 90b91ee |
| U3 accessibility | Tree, menus, dialogs, tabs, problems | 2de9958, e4cc323 |
| U4 contrast | Fixed | 9194db4 |
| U5 / U9 toolbar | File menu, icon-only below 1400/1180 px, overlay sidebar below 1100 px. **Not checked visually** | d1f9970 |
| U6 confirm() | In-app dialog with Save / Discard / Cancel | 90000fb |
| U7 loading message | Fixed | 810140a |
| U8 target size | Fixed | a2b082a |
| Ideas | Done: explain link, tree find box, CI, diagram focus mode. Dropped (no server library): library export/import, server status | |

## 1. Summary

**Overall health: good for a prototype.**

The code is cleanly layered:

- `lib/` holds pure logic with no React.
- `components/` holds the views.
- The server is a single, small Express module.

All checks are clean, including the dependency audit. The core idea is sound: design-view edits are applied as minimal text edits, so the design view, the code view and undo stay consistent.

The main gaps are release-readiness issues rather than broken features:

- There are no automated tests.
- The server is open to the local network.
- Validation does not scale to large schemas.
- Accessibility needs work.

**Five most important issues**

1. **C1:** the server listens on every network interface and has no authentication. Anyone on the same Wi-Fi can read, change or delete the library and use `/api/resolve` to fetch internal URLs.
2. **C2:** there are no automated tests. Every check so far has been a throwaway script.
3. **C3:** every keystroke runs a full Ajv rebuild on the main thread. That takes about 40 ms for a tiny schema and about 580 ms for a 142 KB schema, which freezes the UI on large schemas.
4. **U1:** "Generate schema from JSON" replaces the open schema without asking. If that schema came from the library, the next Ctrl+S overwrites it.
5. **U3/U4:** the tree and dialogs have no ARIA roles or focus management, and the secondary text colour fails contrast at about 2.6–3:1.

**What is done well**

- SQL uses parameterised statements throughout, so there is no SQL injection.
- The server only parses `application/json`, which blocks simple cross-site form posts (CSRF).
- React escaping covers all user content. Monaco hover markdown comes only from the static keyword table.
- The schema walker is driven by the keyword table in `lib/keywords.ts`, so help, autocomplete, linting and migration agree on the rules for each draft.
- Design edits preserve formatting and land in the editor's undo stack.
- Error messages are rewritten into plain English (`lib/validator.ts`, function `friendly`).
- No secrets were found in the repository.

**Tool results (Phase 1)**

| Check | Result |
|---|---|
| `npm run lint` | 0 problems |
| `npm run typecheck` | 0 errors |
| `npm audit` | 0 vulnerabilities |
| `npm run build` | Succeeds. Main chunk is 3.8 MB (1.0 MB gzipped). |
| Tests | None exist |

**Benchmark**

The benchmark was run with `tsx`:

| Operation | Time |
|---|---|
| `validateAll` on a tiny schema | 39.9 ms |
| `validateAll` on a 2,000-node (142 KB) schema | 576.6 ms |
| `buildTree` on the same schema | 18.4 ms |

### Architecture

- **Client:** React 19, Vite and TypeScript.
  - `App.tsx` owns all state. It holds the schema text, which is the single source of truth.
  - The parsed value, the design tree and validation are all derived from that text.
- **Server:** Express 5 with the built-in `node:sqlite` module, in `server/src/index.ts`.
  - It provides CRUD for schemas, version history, and `/api/resolve` for external `$ref` targets.
- **Data flow:** text → `parseJson` → `buildTree` (design and diagram views) and `validateAll`, debounced by 250 ms.
  - Design edits call `schema-edits`, which uses jsonc `modify` and returns new text.
  - Monaco receives a minimal diff of that text.

---

## 2. Code findings (by severity)

### C1 — Server is reachable from the network and `/api/resolve` is an open proxy
- **Severity:** High
- **Status:** Confirmed
- **Location:**
  - `server/src/index.ts:324`: `app.listen(PORT)` binds every network interface.
  - `server/src/index.ts:262–303`: the resolve endpoint.
- **Problem:**
  - Anyone on the same network can use the API, because no endpoint requires authentication. They can list, read, overwrite and delete schemas.
  - `/api/resolve?uri=` fetches any http(s) URL from the server and returns the response body, including addresses like `http://192.168.1.1/` or cloud metadata IPs. This is server-side request forgery (SSRF).
  - Redirects are followed, so blocking hosts by name alone would not be enough.
  - A webpage the user visits cannot read the response, because the server sends no CORS headers. It can still trigger the requests without seeing the results.
- **Fix:**
  - Bind to `127.0.0.1` by default, with a `HOST` environment variable to opt in to network access.
  - In resolve, reject private, loopback and link-local addresses after DNS lookup, and use `redirect: 'manual'` with a re-check on each hop.
  - Optionally add a per-session token if the app is ever shared.
- **Effort:** Small (bind address), Medium (SSRF guard)

### C2 — No automated tests
- **Severity:** High
- **Status:** Confirmed
- **Location:** the whole repository. There are no test files or test scripts.
- **Problem:**
  - The riskiest code is pure logic and very testable, but nothing protects it from regressions. That includes `schema-edits.ts` (566 lines), `migrate.ts`, `validator.ts` and `sample.ts`.
  - The recent style refactor touched almost every line and was checked only with throwaway scripts.
- **Fix:**
  - Add Vitest.
  - Turn the earlier throwaway checks into tests:
    - every template's sample validates in every draft
    - a migration round trip still validates
    - rename updates `$ref`s
    - delete cleans up `required`
    - diff and infer cases
  - Add API tests for the server's endpoints that run against a temporary database.
- **Effort:** Medium

### C3 — Validation rebuilds Ajv on every change, on the main thread
- **Severity:** High for large schemas, Low for typical ones
- **Status:** Confirmed by benchmark
- **Location:**
  - `client/src/lib/validator.ts:60` (`makeAjv`) and `:277`: a new Ajv instance, with the formats plugin and meta-schema, is created on every call.
  - `client/src/App.tsx:144`: called 250 ms after every keystroke in either editor.
- **Problem:**
  - About 40 ms of fixed cost per run.
  - About 580 ms for a 142 KB schema, which freezes typing.
  - Editing only the data still recompiles the schema.
- **Fix:**
  - Cache the compiled validator by schema text and draft, so data-only edits just call `validate(data)`.
  - Move `validateAll` into a Web Worker (it has no DOM dependencies).
  - Increase the debounce when the schema text is larger than about 50 KB.
- **Effort:** Small (cache), Medium (worker)

### C4 — Monaco is bundled with every language
- **Severity:** Medium
- **Status:** Confirmed by build output
- **Location:**
  - `client/src/lib/monaco.ts:14`: `import * as monaco from 'monaco-editor'`.
  - `client/vite.config.ts:7` raises the chunk-size warning limit to hide this.
- **Problem:** the main chunk is 3.8 MB (1.0 MB gzipped), plus about 80 language chunks. The app only needs JSON, so first load is slower than it should be.
- **Fix:** import `monaco-editor/esm/vs/editor/editor.api` plus the JSON contribution and the few editor features that are used (find, folding, format, suggest, hover).
- **Effort:** Small to Medium

### C5 — External `$ref` results are cached for the whole session and never retried
- **Severity:** Medium
- **Status:** Confirmed
- **Location:** `client/src/App.tsx:163–187`. The `externals` state only ever grows.
- **Problem:**
  - A transient failure, such as the server restarting, stays an error until the page is reloaded.
  - If a referenced library schema is edited, the referencing schema keeps validating against the old copy.
  - Entries are never removed when a `$ref` is deleted, and they are still added to every Ajv instance.
- **Fix:**
  - Key the cache by URI and the library `updated_at`.
  - Drop entries that are no longer referenced.
  - Add a "Reload references" command, and retry errors after a delay.
- **Effort:** Small

### C6 — Restoring a version has no error handling
- **Severity:** Low
- **Status:** Confirmed
- **Location:** `client/src/App.tsx:360–370`. `Promise.all([api.get, api.version])` has no try/catch.
- **Problem:** if the server is down, the rejection goes unhandled and the user sees nothing.
- **Fix:** wrap it in try/catch and show a toast with the error, as `openFromLibrary` already does.
- **Effort:** Small

### C7 — A failed library delete is treated as a success
- **Severity:** Low
- **Status:** Confirmed
- **Location:** `client/src/components/Dialogs.tsx:108–109`
- **Problem:** `onDeleted` runs even when `api.remove` fails. The open document is then detached from the library (its `id` is cleared), and the next save creates a duplicate.
- **Fix:** `try { await api.remove(id); onDeleted(id); } catch (e) { setError(e.message); }`
- **Effort:** Small

### C8 — Autosave can fail silently
- **Severity:** Low
- **Status:** Confirmed
- **Location:** `client/src/App.tsx:201`. `localStorage.setItem` runs inside a timeout.
- **Problem:** large schemas or data can exceed the roughly 5 MB storage quota. The call then throws an uncaught `QuotaExceededError`, and the session silently stops autosaving.
- **Fix:** wrap it in try/catch. On failure, save without `dataText` and show a one-time toast.
- **Effort:** Small

### C9 — The form preview's alternative picker and raw JSON fields go stale
- **Severity:** Low
- **Status:** Confirmed
- **Location:**
  - `client/src/components/FormPreview.tsx:340`: `useState(guess)` only uses its initial value.
  - `client/src/components/FormPreview.tsx:365`: `JsonInput` keeps its own text.
- **Problem:** if the JSON is edited so that it matches a different `oneOf` option, or an unknown key changes, the form keeps showing the old option or value.
- **Fix:** re-derive the selected option when the value no longer matches it. Give `JsonInput` a `key` based on `JSON.stringify(value)`.
- **Effort:** Small

### C10 — Remote fetch reads the whole body before checking its size
- **Severity:** Low
- **Status:** Confirmed
- **Location:** `server/src/index.ts:294`, plus an unbounded `remoteCache` at `:229`.
- **Problem:**
  - A large response is buffered in full before the 5 MB check runs.
  - The cache has no size limit.
  - On a localhost-only server this is minor, but it compounds C1.
- **Fix:**
  - Check `content-length` first, then stream the body with a byte cap.
  - Cap the cache, for example at 50 entries, evicting the oldest first.
- **Effort:** Small

### C11 — `App.tsx` does too much
- **Severity:** Medium (maintainability)
- **Status:** Confirmed
- **Location:** `client/src/App.tsx`, 1,214 lines with about 35 `useState` hooks.
- **Problem:**
  - Document state, persistence, library calls, external refs, layout, keyboard shortcuts, the command list and all the JSX live in one component.
  - Every keystroke rebuilds the command list (around 300 entries, including JSX icons; about lines 757–835).
  - The keyboard handler is re-registered on every render, because the effect has no dependency list (line 727).
  - Changes are hard to test in isolation.
- **Fix:** extract hooks and components with no change in behaviour:

  ```tsx
  // Before (App.tsx)
  const [schemaText, setSchemaText] = useState(...); const parsed = useMemo(...); const tree = ...;
  const apply = (op) => { ... }; const save = async () => { ... }; /* + 900 lines */

  // After
  const doc      = useSchemaDocument(initial);          // text, parsed, tree, apply, undo, dirty
  const library  = useLibrary(doc, notify);             // save, open, restore, compare
  const checks   = useValidation(doc.text, dataText, draft);  // worker + externals (C3, C5)
  const commands = useMemo(() => buildCommands(ctx), [deps]); // lib/commands.ts
  return <AppLayout toolbar={<Toolbar …/>} panes={…} sidebar={…} />;
  ```

  Add tests first (C2) for `apply`, save and restore.
- **Effort:** Large

### C12 — Design view needs virtualisation for very large schemas
- **Severity:** Low
- **Status:** Suspected
- **Location:**
  - `client/src/components/DesignView.tsx`: renders every visible row.
  - `client/src/components/DiagramView.tsx`: renders every box and edge.
- **Problem:** a schema with thousands of expanded nodes may lag when scrolling or selecting. `buildTree` itself is fast (18 ms for 2,000 nodes).
- **To confirm:** profile a 5,000-node schema in the browser with everything expanded.
- **Fix:** window the tree rows. Cull diagram boxes that are outside the viewport.
- **Effort:** Medium

### Sound areas (no action)
- SQL access
- JSON body limits
- Cross-site request handling
- Server input validation (`readBody`)
- Error rewriting
- jsonc path mapping
- Migration logic, which round-trips all templates
- Pointer escaping in `renameKey`
- Disposal of Monaco models and editors (`JsonEditor`, `DiffDialog`)
- Splitter and wheel listeners, which are all removed

---

## 3. UI/UX findings (by user impact)

> I could not run a browser in this session, so these findings come from the UI code. Findings marked **(visual check)** need confirming on screen.

### U1 — "Generate schema from JSON" can overwrite a library schema without warning
- **Severity:** High
- **Status:** Confirmed
- **Location:** Tools → Generate schema from JSON… (`App.tsx:1098–1100`)
- **Problem:**
  - Applying the result replaces the editor content and keeps the current library `id`.
  - A user who opened "Customer" and generated a schema from a sample can overwrite "Customer" with the next Ctrl+S.
  - Version history makes it recoverable, but few users will know that.
- **Fix:**
  - Ask before replacing unsaved changes (`confirmDiscard`).
  - Open the generated schema as a new "Untitled" document instead of reusing the current `id`.
  - Rename the button to "Create schema".
- **Effort:** Small

### U2 — Large schemas make typing stutter
- **Severity:** High for power users
- **Status:** Confirmed
- **Location:** both editors
- **Problem:** on schemas of 100 KB or more, the UI freezes for about half a second after each pause in typing (C3).
- **Fix:** see C3.
- **Effort:** Medium

### U3 — Tree, menus and dialogs are not usable with a screen reader
- **Severity:** Medium
- **Status:** Confirmed
- **Location:**
  - `DesignView.tsx:272/318`: the tree container and rows.
  - `DesignView.tsx:590`: the context menu.
  - `Dialogs.tsx:33`, `DiffDialog`, `CommandPalette`: the dialogs.
- **Problem:**
  - Rows have no `role="tree"`/`treeitem`, `aria-level`, `aria-expanded` or `aria-selected`. The tree reads as unlabelled text.
  - Dialogs have no `role="dialog"` or `aria-modal`, don't trap focus, and don't return focus when closed.
  - The context menu has `role="menu"` but no arrow-key navigation, and focus doesn't move into it.
  - Validation status changes are not announced (no `aria-live`).
- **Fix:**
  - Add tree roles, with a roving `aria-activedescendant` on the tree container.
  - Write a shared `<Modal>` with a focus trap, initial focus and focus return, and use it for all overlays.
  - Add arrow, Home and End navigation to menus.
  - Add `aria-live="polite"` on the status pills and toast.
- **Effort:** Medium

### U4 — Secondary text and accent buttons fail contrast
- **Severity:** Medium
- **Status:** Confirmed
- **Location:** `styles.css:16` (`--faint`), and the accent button styles
- **Problem:**

  | Colour pair | Contrast | Required |
  |---|---|---|
  | `--faint` on the dark panel | 2.98:1 | 4.5:1 |
  | `--faint` on white (light theme) | 2.64:1 | 4.5:1 |
  | White on the dark-theme accent `#7c83ff` | 3.21:1 | 4.5:1 |

  `--faint` is used for hints, JSON paths, descriptions and the problem path. The accent pair affects the selected draft, primary buttons and the view switch.
- **Fix:**
  - Dark theme: `--faint: #7d8292` (about 4.6:1).
  - Light theme: `--faint: #6e7385`.
  - Dark-theme accent fill `#5b62f0`, or dark text on the accent colour.
- **Effort:** Small

### U5 — Toolbar overflows on narrower screens and there is no mobile layout (visual check)
- **Severity:** Medium
- **Status:** Suspected
- **Location:** `.toolbar` at `styles.css:190`; the fixed 360 px sidebar at `styles.css:1357`
- **Problem:**
  - About 20 controls sit in a toolbar that never wraps. Below roughly 1,350 px wide, the draft and view switches are likely to be clipped.
  - On a laptop at 1,280 px, the sidebar plus three panes leaves editors under 300 px wide.
  - Phones are not supported at all.
- **Fix:**
  - Below 1,400 px, collapse the toolbar labels to icons and move New, Open, Library and Save into a "File" menu.
  - Below 1,100 px, show the sidebar as an overlay.
  - Set a `min-width` and show a "best on desktop" notice below 768 px.
- **Effort:** Medium

### U6 — Native browser `confirm()` dialogs
- **Severity:** Low
- **Status:** Confirmed
- **Location:** `App.tsx:257/604`, `Dialogs.tsx:102`
- **Problem:** the unstyled browser pop-ups break the polished look. They can't offer a third choice, such as "Save first", and they look different in every browser.
- **Fix:** add a styled confirm dialog with Save, Discard and Cancel, built on the shared Modal from U3.
- **Effort:** Small

### U7 — Wrong message while external references load
- **Severity:** Low
- **Status:** Confirmed
- **Location:** Problems panel → Data validation (`ProblemsPanel.tsx:81` with `validator.ts:320`)
- **Problem:** while external schemas are loading, the panel says "Fix the schema errors first", even though there are none.
- **Fix:** add a `loadingRefs` flag to the validation result and show "Loading referenced schemas…".
- **Effort:** Small

### U8 — Small touch and click targets on tree row actions
- **Severity:** Low
- **Status:** Confirmed
- **Location:** `.row-actions button` at `styles.css:1180`, about 20×20 px
- **Problem:** the buttons are below the WCAG 2.2 target size minimum of 24×24 px, and they only appear on hover, so touch screens can't reach them.
- **Fix:** make them at least 24 px, and always show them on the selected row (already done) and on `(pointer: coarse)` devices.
- **Effort:** Small

### U9 — Toolbar is crowded for first-time users
- **Severity:** Low
- **Status:** Confirmed by count
- **Location:** the toolbar
- **Problem:** the document name, five file buttons, Tools, the data toggle, two segmented controls and three icon buttons all have equal visual weight. The main next step, editing the schema, isn't signposted.
- **Fix:** group the file actions into a menu, keep Save visible, and move the draft picker next to the document name, since it describes the document.
- **Effort:** Small

### States (checked)
- **Empty states:** the inspector, library, problems panel and form preview all have helpful empty states.
- **Loading:** the library shows "Loading…".
- **Errors:** errors show as toasts and as a banner when JSON syntax is invalid.
- **Offline:** the server-down message is clear ("Cannot reach the server…").
- **Long names:** these are truncated with an ellipsis. Tooltips give the full text for descriptions only.

---

## 4. Improvement ideas (not defects)

**Code**
- Run `validateAll` and `buildTree` in one worker and send back both results. That makes the UI thread essentially idle while typing.
- Add a `/api/health` endpoint, and show a small "server offline" indicator rather than failing on Save.
- Add an export of the library to a zip, and import from one.
- Add a CI workflow (GitHub Actions) that runs lint, typecheck, tests and build on every push.

**UI**
- An "Explain this error" link from each data error to the matching help keyword. The data is already there: `Problem.keyword`.
- A **Find** box above the tree that filters it by name, using the palette's fuzzy matcher.
- Diagram: a "Focus on selection" mode that shows only the selected node's ancestors and descendants, for big schemas.
- In version comparison, show who changed what and when, if multi-user support is added.

---

## 5. Action plan

**Quick wins (Small, independent)**
1. C1a: bind to `127.0.0.1`.
2. U1: confirm before replacing, and generate into a new document.
3. U4: contrast tokens.
4. C6, C7, C8: error handling for restore, delete and autosave.
5. U7: message while references load.
6. U8: target sizes.
7. C9: stale form-preview state.

**Important fixes**
8. **C2: add Vitest and the core logic tests. Do this before any refactor.**
9. C3: cache compiled validators, then move validation to a Web Worker. Depends on 8, so behaviour can be compared.
10. C1b and C10: SSRF guard and bounded fetch for `/api/resolve`.
11. C5: refresh and expire the external `$ref` cache.
12. C4: slim the Monaco bundle. Check by eye that find, format and suggestions still work.
13. U3 and U6: shared accessible Modal, tree ARIA roles and menu keyboard navigation.

**Larger refactors (need tests first)**
14. C11: split `App.tsx` into hooks and components. Depends on 8. Do it before 15 to reduce conflicts.
15. U5 and U9: responsive toolbar and sidebar.
16. C12: virtualise the tree and diagram, if profiling confirms it's needed.

---

## 6. Assumptions, gaps and open questions

**Assumptions** (the brief left these blank)
- The app is used by one person on their own machine, with no accounts or sensitive data.
- It is desktop-first, so the lack of a mobile layout is a gap rather than a defect.
- Nothing is off limits.

**Not reviewed or not run**
- No browser session, so there are no screenshots. Visual and responsive findings are marked as needing a visual check.
- Screen reader testing and runtime memory profiling were not done.
- `node_modules` and the user's `savedfiles/` content were not reviewed.

**Open questions**
1. Will the server ever be shared on a network or deployed? That decides whether C1 needs authentication or just a localhost-only binding.
2. Is the remote `$ref` fetching needed? If library-only resolution is enough, removing remote fetching closes C1b and C10 entirely.
3. How large are the biggest real schemas? That decides whether C12 is needed.
