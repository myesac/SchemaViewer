// ----------------------------------------------------------------------------------
//  Name:    workspace.ts
//  Author:  Mark Casey
//
//  Purpose: The local folder the user works in. Uses the File System Access API to
//           list, read, write and create JSON files, and remembers the folder between
//           visits (IndexedDB) so it can be reconnected with one click.
//
//  Exported API:
//   • MAX_FILES                    → number
//   • WORKSPACE_BASE               → string
//   • FileKind                     → type ('schema' | 'data')
//   • WorkspaceFile                → interface
//   • FolderKey                    → type
//   • isFolderAccessSupported()    → boolean
//   • Workspace                    → class
//   • openWorkspace()              → Promise<Workspace | null>
//   • pickInside()                 → Promise<string | null>
//   • pickSaveFolder()             → Promise<{ workspace, folder } | null>
//   • rememberWorkspace(), forgetWorkspace() → Promise<void>
//   • restoreWorkspace()           → Promise<{ workspace, granted } | null>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { idb } from './browser-db';
import { ERROR_EXPORT, OWN_FORMATS } from './config';

// ── Types ──────────────────────────────────────────────────
export type FileKind = 'schema' | 'data';
// The remembered folders: the one worked in, the one with the ADF registry, the one to choose schemas
// from, and the one the open schema is in when it is not in the first.
export type FolderKey = 'workspace' | 'registry' | 'schemas' | 'open-schema';

export interface WorkspaceFile {
  path:     string;          // relative to the folder, '/'-separated
  name:     string;
  kind:     FileKind;
  id?:      string;          // the schema's $id, if any
  handle:   FileSystemFileHandle;
}

// The parts of the File System Access API this module uses (not yet in lib.dom for all browsers).
interface PermissionHandle { queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>; requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState> }
type DirHandle = FileSystemDirectoryHandle & PermissionHandle & { values(): AsyncIterable<FileSystemHandle> };
type Writable = { write(data: string | ArrayBuffer): Promise<void>; close(): Promise<void> };

// What was found out about a file. One that this app made for itself, such as an export of errors, is
// neither data nor a schema, so it is not listed.
interface Known { stamp: string; info: WorkspaceFile; isOwn: boolean }

// ── Constants ──────────────────────────────────────────────
const SKIP_DIRS   = new Set(['node_modules', '.git', 'dist', 'build']);
const WRITE_TOGETHER = 8;
export const MAX_FILES = 2_000;
const MAX_BYTES   = 5 * 1024 * 1024;

// Base URI for files in the open folder (used to resolve relative $refs).
export const WORKSPACE_BASE = 'file:///workspace/';

// ── Support ────────────────────────────────────────────────
export function isFolderAccessSupported(): boolean {

  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;

}

// ── Workspace ──────────────────────────────────────────────
export class Workspace {
  readonly root: DirHandle;

  files: WorkspaceFile[] = [];

  folders: string[] = [];           // sub-folders, relative to the root

  truncated = false;             // the folder has more files than MAX_FILES; the rest are not listed

  private readonly listed: boolean;

  // What is known of each file, so a scan re-reads only the files that changed.
  private known = new Map<string, Known>();

  //
  // @param listed - false for a folder that is only read by path (scan() then finds nothing)
  //
  constructor(root: DirHandle, listed = true) {

    this.root = root;
    this.listed = listed;

  }

  get name(): string {

    return this.root.name;

  }

  //
  // Lists the folder's .json files (recursively), classifying schemas and data.
  // @returns {Promise<WorkspaceFile[]>}
  //
  async scan(): Promise<WorkspaceFile[]> {

    if (!this.listed) {

      return [];

    }

    const found: WorkspaceFile[] = [];
    const known: typeof this.known = new Map();
    const folders: string[] = [];
    let truncated = false;

    const walk = async (dir: DirHandle, prefix: string) => {

      for await (const entry of dir.values()) {

        if (entry.kind === 'directory') {

          if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) {

            folders.push(`${prefix}${entry.name}`);
            await walk(entry as DirHandle, `${prefix}${entry.name}/`);

          }

        } else if (entry.name.toLowerCase().endsWith('.json')) {

          if (found.length >= MAX_FILES) {

            truncated = true; return;

          }

          const path = `${prefix}${entry.name}`;
          const item = await describe(entry as FileSystemFileHandle, path, this.known.get(path));
          known.set(path, item);

          if (!item.isOwn) {

            found.push(item.info);

          }

        }

      }

    };

    await walk(this.root, '');
    found.sort((a, b) => a.path.localeCompare(b.path));
    this.files = found;
    this.truncated = truncated;
    this.known = known;
    this.folders = folders.sort((a, b) => a.localeCompare(b));
    return found;

  }

  // The text with plain \n line endings, as the editors use; write() puts the file's own back.
  async read(path: string): Promise<string> {

    const file = await (await this.fileHandle(path)).getFile();
    return (await file.text()).replace(/\r\n/g, '\n');

  }

  // Keeps Windows line endings in a file that already has them.
  async write(path: string, text: string): Promise<void> {

    const handle = await this.fileHandle(path, true);
    const windows = /\r\n/.test(await (await handle.getFile()).text());
    const plain = text.replace(/\r\n/g, '\n');
    const out = await (handle as unknown as { createWritable(): Promise<Writable> }).createWritable();
    await out.write(windows ? plain.replace(/\n/g, '\r\n') : plain);
    await out.close();

  }

  //
  // Writes many files, a few at a time.
  // @throws the first error, once nothing is being written any more
  //
  async writeAll(files: { path: string; content: string }[], onProgress?: (done: number) => void): Promise<void> {

    for (let i = 0; i < files.length; i += WRITE_TOGETHER) {

      onProgress?.(i);
      const results = await Promise.allSettled(files.slice(i, i + WRITE_TOGETHER).map((f) => this.write(f.path, f.content)));
      const failed = results.find((r) => r.status === 'rejected');

      if (failed) {

        throw failed.reason;

      }

    }

  }

  // Copies a file as it is, byte for byte.
  async copy(from: string, to: string): Promise<void> {

    const data = await (await (await this.fileHandle(from)).getFile()).arrayBuffer();
    const out = await (await this.fileHandle(to, true) as unknown as { createWritable(): Promise<Writable> }).createWritable();
    await out.write(data);
    await out.close();

  }

  async remove(path: string): Promise<void> {

    const parts = path.split('/');
    const dir = await this.dirHandle(parts.slice(0, -1));
    await dir.removeEntry(parts[parts.length - 1]);

  }

  // Whether a file is on disk now (exists() answers from the last scan).
  async has(path: string): Promise<boolean> {

    return this.fileHandle(path).then(() => true, () => false);

  }

  // The names of the folders directly inside the root.
  async topFolders(): Promise<string[]> {

    const out: string[] = [];

    for await (const e of this.root.values()) {

      if (e.kind === 'directory' && !e.name.startsWith('.')) {

        out.push(e.name);

      }

    }

    return out.sort();

  }

  // The names of the files directly inside a folder, now on disk; none if there is no such folder.
  async list(folder: string): Promise<string[]> {

    const dir = await this.dirHandle(folder.split('/').filter(Boolean)).catch(() => null) as DirHandle | null;
    const out: string[] = [];

    if (dir) {

      for await (const e of dir.values()) {

        if (e.kind === 'file') {

          out.push(e.name);

        }

      }

    }

    return out.sort();

  }

  // A folder inside this one, as a folder of its own; null if there is no such folder.
  async folder(path: string): Promise<Workspace | null> {

    const dir = await this.dirHandle(path.split('/').filter(Boolean)).catch(() => null);
    return dir && new Workspace(dir as DirHandle);

  }

  exists(path: string): boolean {

    return this.files.some((f) => f.path === path);

  }

  //
  // The file whose $id matches a URI (fragment ignored).
  //
  findById(uri: string): WorkspaceFile | undefined {

    const norm = (u: string) => u.replace(/#.*$/, '').replace(/\/$/, '');
    return this.files.find((f) => f.id && norm(f.id) === norm(uri));

  }

  private async dirHandle(parts: string[], create = false): Promise<FileSystemDirectoryHandle> {

    let dir: FileSystemDirectoryHandle = this.root;

    for (const p of parts) {

      dir = await dir.getDirectoryHandle(p, { create });

    }

    return dir;

  }

  private async fileHandle(path: string, create = false): Promise<FileSystemFileHandle> {

    const parts = path.split('/');
    const dir = await this.dirHandle(parts.slice(0, -1), create);
    return dir.getFileHandle(parts[parts.length - 1], { create });

  }
}

// ── Helpers ────────────────────────────────────────────────
async function describe(handle: FileSystemFileHandle, path: string, before?: Known): Promise<Known> {

  let stamp = '', isOwn = false;
  const info: WorkspaceFile = { path, name: handle.name, kind: /\.schema\.json$/i.test(handle.name) ? 'schema' : 'data', handle };

  try {

    const file = await handle.getFile();
    stamp = `${file.lastModified}-${file.size}`;

    if (before?.stamp === stamp) {

      return { ...before, info: { ...before.info, handle } };

    }

    if (file.size <= MAX_BYTES) {

      const v = JSON.parse(await file.text());

      if (v && typeof v === 'object' && !Array.isArray(v)) {

        if (typeof v.$schema === 'string' && /json-schema\.org/.test(v.$schema)) {

          info.kind = 'schema';

        }

        if (typeof v.$id === 'string') {

          info.id = v.$id;

        }

        isOwn = typeof v.format === 'string' && v.format.startsWith(OWN_FORMATS);

      }

    } else {

      isOwn = (await file.slice(0, 200).text()).includes(`"format": "${ERROR_EXPORT}"`);

    }

  } catch {

    // Unreadable or invalid JSON: list it by name only.
  }

  return { stamp, info, isOwn };

}

// ── Opening and remembering ────────────────────────────────
//
// Asks the user to pick a folder and remembers it.
// @returns {Promise<Workspace | null>} - null if the user cancels
//
export async function openWorkspace(key: FolderKey = 'workspace'): Promise<Workspace | null> {

  const root = await pickDirectory(undefined, key);

  if (!root) {

    return null;

  }

  const ws = new Workspace(root, key !== 'registry');
  await rememberWorkspace(ws, key);
  await ws.scan();
  return ws;

}

//
// Asks the user for a folder inside another one.
// @param from - the path to start in, if it is there
// @returns its path; null if the user cancels
// @throws if it is somewhere else
//
export async function pickInside(ws: Workspace, from: string): Promise<string | null> {

  const picked = await pickDirectory((await ws.folder(from) ?? ws).root, 'registry');

  if (!picked) {

    return null;

  }

  const inside = await ws.root.resolve(picked);

  if (!inside) {

    throw new Error(`Choose a folder inside “${ws.name}”, or choose another root folder first.`);

  }

  return inside.join('/');

}

//
// Asks the user for a folder to save in.
// @param known - workspaces to look in first; the picker starts in the first one
// @returns the known workspace and the path inside it, or a new workspace for a folder
//          outside them (not remembered yet); null if the user cancels
//
export async function pickSaveFolder(known: Workspace[]): Promise<{ workspace: Workspace; folder: string } | null> {

  const picked = await pickDirectory(known[0]?.root);

  if (!picked) {

    return null;

  }

  for (const ws of known) {

    const inside = await ws.root.resolve(picked);

    if (inside) {

      return { workspace: ws, folder: inside.join('/') };

    }

  }

  const workspace = new Workspace(picked);
  await workspace.scan();
  return { workspace, folder: '' };

}

export async function rememberWorkspace(ws: Workspace, key: FolderKey = 'workspace'): Promise<void> {

  await idb('readwrite', (s) => s.put(ws.root, key)).catch((e) => console.error('Could not remember the folder:', e));

}

export async function forgetWorkspace(key: FolderKey): Promise<void> {

  await idb('readwrite', (s) => s.delete(key));

}

// The browser's folder picker; null if the user cancels.
async function pickDirectory(startIn?: DirHandle, id: FolderKey = 'workspace'): Promise<DirHandle | null> {

  try {

    const w = window as unknown as { showDirectoryPicker(o: { mode: 'readwrite'; id: string; startIn?: DirHandle }): Promise<DirHandle> };
    return await w.showDirectoryPicker({ mode: 'readwrite', id, ...(startIn ? { startIn } : {}) });

  } catch (e) {

    if ((e as Error).name === 'AbortError') {

      return null;

    }

    throw e;

  }

}

//
// The folder from the last visit. "granted" is false when the browser needs the user
// to allow access again (that must happen from a click: call reconnect()).
//
export async function restoreWorkspace(key: FolderKey = 'workspace'): Promise<{ workspace: Workspace; granted: boolean } | null> {

  if (!isFolderAccessSupported()) {

    return null;

  }

  try {

    const root = await idb<DirHandle | undefined>('readonly', (s) => s.get(key));

    if (!root) {

      return null;

    }

    const ws = new Workspace(root, key !== 'registry');
    const granted = (await root.queryPermission({ mode: 'readwrite' })) === 'granted';

    if (granted) {

      await ws.scan();

    }

    return { workspace: ws, granted };

  } catch (e) {

    console.error('Could not restore the folder:', e);
    return null;

  }

}

//
// Asks the browser for access to a remembered folder again (needs a user click).
//
export async function reconnect(ws: Workspace): Promise<boolean> {

  const ok = (await ws.root.requestPermission({ mode: 'readwrite' })) === 'granted';

  if (ok) {

    await ws.scan();

  }

  return ok;

}
