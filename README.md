# Schema Explorer

Create, edit and validate JSON Schemas (Draft-07, 2019-09, 2020-12) with a visual design view, a synced code editor and live data validation.

```bash
npm install
npm run dev        # client on http://localhost:5173, API on :3001
npm run build && npm start   # production: built client served by the API on :3001
npm run lint       # check code style (npm run lint:fix to apply)
```

## Sharing on a network
The server listens on all interfaces (`HOST`, default `0.0.0.0`; `PORT`, default 3001). Every `/api` request needs the access token:
- On first start it is generated into `server/data/access-token.txt`. Set `SCHEMA_EXPLORER_TOKEN` to choose your own.
- Users are asked for it once and the browser remembers it. You can also share a link with it: `http://<host>:3001/?token=<token>`. The token is removed from the address bar after it is read.
- Anyone with the token has full access to the library, so share it only with people you trust. To revoke access, change the token and restart the server.
- Without HTTPS the token travels in plain text. On an untrusted network, put the server behind an HTTPS reverse proxy.

Schemas are stored in `server/data/schemas.db` (SQLite, via Node's built-in `node:sqlite`; Node 22.5+ required).

## Shortcuts
| Keys | Action |
|---|---|
| Ctrl+S / Ctrl+Shift+S | Save to library / save to disk |
| Ctrl+O / Ctrl+Shift+O | Open file / open library |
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
- **$ref**: definitions show how many references they have. The inspector lists "Used by". External refs are resolved from library schemas, matched by `$id`. Remote URLs are not fetched.

## Layout
- `client/src/lib/keywords.ts`: the keyword reference per draft. It drives the help panel, editor hovers, autocomplete and unknown-keyword warnings.
- `client/src/lib/validator.ts`: Ajv validation, plain-English errors, and mapping errors to text positions.
- `client/src/lib/schema-model.ts`, `schema-edits.ts`: the design-view tree, and text-preserving edits.
- `server/src/index.ts`: REST API (`/api/schemas`, version history, `/api/resolve` for external refs).

## Code style
Follows the MKC coding style guide. `eslint.config.js` enforces the TypeScript rules: braces on every block, blank lines inside blocks and around control structures, single quotes, trailing commas and 2-space indentation. Every source file starts with a Name / Author / Purpose header.
