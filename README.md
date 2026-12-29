# Schema Explorer

Create, edit and validate JSON Schemas (Draft-07, 2019-09, 2020-12) with a visual design view, a synced code editor and live data validation.

```bash
npm install
npm run dev        # client on http://localhost:5173, API on :3001
npm run build && npm start   # production: built client served by the API on :3001
npm run lint       # check code style (npm run lint:fix to apply)
```

The server listens on all interfaces, port 3001. Set `HOST` / `PORT` to change it. The API has no authentication.

## Files
Schemas and data are files in a folder on your own computer. Click **Folder** (or Ctrl+Shift+O) to open one; the browser remembers it and asks once per visit to allow access again. The server stores nothing, it only serves the app.
- The **Files** tab in the sidebar lists the folder's schemas (`*.schema.json`, or any file with a json-schema.org `$schema`) and data files. Click one to open it; "as data" / "as schema" opens it in the other pane.
- **Save** (Ctrl+S) writes the schema, and the data file if it has changes. The first save asks for a file name; sub-folders are allowed (`common/address.schema.json`).
- Opening local folders needs Chrome or Edge. In other browsers, Open and Download work with single files.

## Git
The **Git** tab in the sidebar works with GitHub from the browser:
- **Clone**: open an empty folder, paste an `https://github.com/owner/repo` URL.
- **Pull** fast-forwards the folder from GitHub. If both sides have new commits, resolve it with git on your computer.
- **Commit & push**: tick the changed files, write a message. Unsaved editor changes are not included until you save.
- **History**: commits that changed the open schema; compare any of them with the editor, or load one back.
- **Git settings** holds a GitHub fine-grained personal access token (Contents: read and write) and your commit name and email. They are remembered in this browser on this computer; use *Forget token* to remove it.
- GitHub does not accept git requests from web pages directly, so they go through this app's server (`/git-proxy`), which only forwards to github.com and stores nothing. Without HTTPS to the server, the token crosses the network in plain text.

## Shortcuts
| Keys | Action |
|---|---|
| Ctrl+S / Ctrl+Shift+S | Save / save schema as |
| Ctrl+O / Ctrl+Shift+O | Open a single file / open folder |
| Ctrl+Alt+N | New schema from template |
| F1 | Keyword help |
| Ctrl+Space | Keyword / value suggestions |
| Ctrl+1 / 2 / 3 | Design / Split / Code view |

In the design tree: arrows to move around, Insert to add a property, F2 to rename, Del to delete, Alt+↑/↓ to reorder, Ctrl+D to duplicate, Ctrl+Z/Y to undo and redo, right-click for all actions. Drag properties to reorder them.

## Tools
- **Generate schema from JSON**: infers types, required properties, formats and (optionally) enums from the Data pane or pasted JSON.
- **Generate sample data**: fills the Data pane with an example that satisfies the schema (handles $ref, allOf/oneOf, if/then/else, formats and simple patterns).
- **Form view**: the Data pane's Form tab is a live form generated from the schema; edits write back to the JSON, with errors shown inline.
- **Migrate**: converts between Draft-07, 2019-09 and 2020-12 (definitions↔$defs, dependencies, tuples, anchors, recursive/dynamic refs, $ref siblings) and lists every change first. Switching draft offers it automatically.
- **$ref**: definitions show how many references they have. The inspector lists "Used by". External refs are resolved from the open folder: by relative path (`../common/address.schema.json`) or by a schema's `$id`. Remote URLs are not fetched. Click a reference to open that file.

## Layout
- `client/src/lib/keywords.ts`: the keyword reference per draft. It drives the help panel, editor hovers, autocomplete and unknown-keyword warnings.
- `client/src/lib/validator.ts`: Ajv validation, plain-English errors, and mapping errors to text positions.
- `client/src/lib/schema-model.ts`, `schema-edits.ts`: the design-view tree, and text-preserving edits.
- `server/src/index.ts`: REST API (`/api/schemas`, version history, `/api/resolve` for external refs).

## Tests
`npm test` runs the Vitest suite (client/src/lib/__tests__).

## Code style
Follows the MKC coding style guide. `eslint.config.js` enforces the TypeScript rules: braces on every block, blank lines inside blocks and around control structures, single quotes, trailing commas and 2-space indentation. Every source file starts with a Name / Author / Purpose header.
