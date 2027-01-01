// ----------------------------------------------------------------------------------
//  Name:    folder-fs.ts
//  Author:  Mark Casey
//
//  Purpose: A Node-style promises "fs" over a File System Access directory handle, so
//           isomorphic-git can read and write the folder the user opened. Paths are
//           absolute ("/" is the folder itself).
//
//  Exported API:
//   • FolderFs                     → interface
//   • folderFs()                   → FolderFs
//   • withLineEndings()            → FolderFs
// ----------------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────
type Dir = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
type Writable = { write(data: string | Uint8Array): Promise<void>; close(): Promise<void> };

interface Stats {
  type:  'file' | 'dir';
  mode:  number;
  size:  number;
  ino:   number;
  mtimeMs: number;
  ctimeMs: number;
  uid: number; gid: number; dev: number;
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
}

export interface FolderFs {
  promises: {
    readFile(path: string, opts?: { encoding?: string } | string): Promise<Uint8Array | string>;
    writeFile(path: string, data: Uint8Array | string, opts?: unknown): Promise<void>;
    unlink(path: string): Promise<void>;
    readdir(path: string): Promise<string[]>;
    mkdir(path: string): Promise<void>;
    rmdir(path: string): Promise<void>;
    stat(path: string): Promise<Stats>;
    lstat(path: string): Promise<Stats>;
    readlink(path: string): Promise<string>;
    symlink(target: string, path: string): Promise<void>;
    chmod(path: string, mode: number): Promise<void>;
  };
}

// ── Errors ─────────────────────────────────────────────────
function fsError(code: 'ENOENT' | 'EEXIST' | 'ENOTDIR' | 'ENOTEMPTY' | 'ENOTSUP', path: string): Error {

  return Object.assign(new Error(`${code}: ${path}`), { code });

}

const notFound = (e: unknown) => ['NotFoundError', 'TypeMismatchError'].includes((e as Error)?.name);

// ── Paths ──────────────────────────────────────────────────
const parts = (path: string) => path.split('/').filter((p) => p && p !== '.');

// ── Adapter ────────────────────────────────────────────────
//
// @param root - the directory handle the user opened
//
export function folderFs(root: FileSystemDirectoryHandle): FolderFs {

  const dirAt = async (segs: string[], path: string): Promise<Dir> => {

    let d = root as Dir;

    for (const s of segs) {

      try {

        d = await d.getDirectoryHandle(s) as Dir;

      } catch (e) {

        throw notFound(e) ? fsError('ENOENT', path) : e;

      }

    }

    return d;

  };

  const split = async (path: string) => {

    const segs = parts(path);

    if (!segs.length) {

      throw fsError('EEXIST', path);

    }

    return { dir: await dirAt(segs.slice(0, -1), path), name: segs[segs.length - 1] };

  };

  const statOf = (type: 'file' | 'dir', size: number, mtime: number): Stats => ({
    type, mode: type === 'dir' ? 0o40755 : 0o100644, size, ino: 0, mtimeMs: mtime, ctimeMs: mtime, uid: 1, gid: 1, dev: 1,
    isFile: () => type === 'file', isDirectory: () => type === 'dir', isSymbolicLink: () => false,
  });

  const stat = async (path: string): Promise<Stats> => {

    const segs = parts(path);

    if (!segs.length) {

      return statOf('dir', 0, 0);

    }

    const dir = await dirAt(segs.slice(0, -1), path);
    const name = segs[segs.length - 1];

    try {

      const file = await (await dir.getFileHandle(name)).getFile();
      return statOf('file', file.size, file.lastModified);

    } catch (e) {

      if (!notFound(e)) {

        throw e;

      }

    }

    try {

      await dir.getDirectoryHandle(name);
      return statOf('dir', 0, 0);

    } catch (e) {

      throw notFound(e) ? fsError('ENOENT', path) : e;

    }

  };

  const promises: FolderFs['promises'] = {
    async readFile(path, opts) {

      const { dir, name } = await split(path);
      let file: File;

      try {

        file = await (await dir.getFileHandle(name)).getFile();

      } catch (e) {

        throw notFound(e) ? fsError('ENOENT', path) : e;

      }

      const encoding = typeof opts === 'string' ? opts : opts?.encoding;
      return encoding === 'utf8' ? file.text() : new Uint8Array(await file.arrayBuffer());

    },

    async writeFile(path, data) {

      const { dir, name } = await split(path);
      const out = await (await dir.getFileHandle(name, { create: true }) as unknown as { createWritable(): Promise<Writable> }).createWritable();
      await out.write(data);
      await out.close();

    },

    async unlink(path) {

      const { dir, name } = await split(path);

      try {

        await dir.getFileHandle(name);
        await dir.removeEntry(name);

      } catch (e) {

        throw notFound(e) ? fsError('ENOENT', path) : e;

      }

    },

    async readdir(path) {

      const s = await stat(path);

      if (!s.isDirectory()) {

        throw fsError('ENOTDIR', path);

      }

      const names: string[] = [];

      for await (const entry of (await dirAt(parts(path), path)).values()) {

        names.push(entry.name);

      }

      return names;

    },

    async mkdir(path) {

      const { dir, name } = await split(path);

      try {

        await dir.getFileHandle(name);
        throw fsError('EEXIST', path);

      } catch (e) {

        if ((e as { code?: string }).code === 'EEXIST') {

          throw e;

        }

      }

      await dir.getDirectoryHandle(name, { create: true });

    },

    async rmdir(path) {

      const { dir, name } = await split(path);
      const entries = await promises.readdir(path);

      if (entries.length) {

        throw fsError('ENOTEMPTY', path);

      }

      await dir.removeEntry(name);

    },

    stat,
    lstat: stat,

    async readlink(path) {

      throw fsError('ENOTSUP', path);

    },

    async symlink(_target, path) {

      throw fsError('ENOTSUP', path);

    },

    async chmod() {

      // Browsers have no file modes.
    },
  };

  return { promises };

}

// ── Line endings ───────────────────────────────────────────
//
// On Windows, git usually keeps "\r\n" in the files and "\n" in the repository. That setting
// (core.autocrlf) is in a file outside the folder, which cannot be read here. Without it every line of
// a file would count as changed. So it is added to what is read from the configuration, unless the
// repository says something itself. Only for actions that do not save the configuration.
//
export function withLineEndings(fs: FolderFs): FolderFs {

  return { promises: { ...fs.promises, readFile: async (path, opts) => {

    const data = await fs.promises.readFile(path, opts);

    if (parts(path).join('/') !== '.git/config') {

      return data;

    }

    const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
    const full = /^\s*autocrlf\s*=/mi.test(text) ? text : `${text}\n[core]\n\tautocrlf = true\n`;
    return typeof data === 'string' ? full : new TextEncoder().encode(full);

  } } };

}
