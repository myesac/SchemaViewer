// ----------------------------------------------------------------------------------
//  Name:    fake-folder.ts
//  Author:  Mark Casey
//
//  Purpose: In-memory stand-in for a File System Access directory handle, so the
//           workspace and git code can be tested without a browser.
//
//  Exported API:
//   • fakeFolder()                 → { root, files, text }
// ----------------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────
type Files = Map<string, { data: Uint8Array; mtime: number }>;

const enc = new TextEncoder();
const dec = new TextDecoder();
const notFound = (n: string) => Object.assign(new Error(`${n} not found`), { name: 'NotFoundError' });
const bytes = (d: string | Uint8Array | ArrayBuffer) => (typeof d === 'string' ? enc.encode(d) : d instanceof Uint8Array ? d : new Uint8Array(d));
let clock = 1_700_000_000_000;

// ── Fake handles ───────────────────────────────────────────
function fileHandle(files: Files, path: string, name: string) {

  return {
    kind: 'file' as const,
    name,
    async getFile() {

      const f = files.get(path);

      if (!f) {

        throw notFound(name);

      }

      const data = f.data.slice();
      return { size: data.length, lastModified: f.mtime, text: async () => dec.decode(data), slice: (from: number, to: number) => ({ text: async () => dec.decode(data.slice(from, to)) }), arrayBuffer: async () => data.buffer };

    },
    async createWritable() {

      const chunks: Uint8Array[] = [];
      return {
        write: async (d: string | Uint8Array) => void chunks.push(bytes(d)),
        close: async () => {

          const all = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
          let at = 0;

          for (const c of chunks) {

            all.set(c, at); at += c.length;

          }

          files.set(path, { data: all, mtime: clock += 1000 });

        },
      };

    },
  };

}

// Where a fake folder is, for resolve().
const places = new WeakMap<object, { files: Files; prefix: string }>();

function dirHandle(files: Files, dirs: Set<string>, prefix: string, name: string): unknown {

  const children = () => {

    const names = new Map<string, 'file' | 'directory'>();

    for (const p of files.keys()) {

      if (p.startsWith(prefix)) {

        const rest = p.slice(prefix.length).split('/');
        names.set(rest[0], rest.length > 1 ? 'directory' : 'file');

      }

    }

    for (const d of dirs) {

      if (d.startsWith(prefix) && d !== prefix) {

        names.set(d.slice(prefix.length).split('/')[0], 'directory');

      }

    }

    return names;

  };

  const isDir = (p: string) => dirs.has(p) || [...files.keys()].some((k) => k.startsWith(p));

  const self = {
    kind: 'directory' as const,
    name,
    async *values() {

      for (const [n, k] of children()) {

        yield k === 'file' ? fileHandle(files, prefix + n, n) : dirHandle(files, dirs, `${prefix}${n}/`, n);

      }

    },
    async getDirectoryHandle(n: string, o?: { create?: boolean }) {

      const p = `${prefix}${n}/`;

      if (files.has(prefix + n)) {

        throw Object.assign(new Error('not a directory'), { name: 'TypeMismatchError' });

      }

      if (!isDir(p)) {

        if (!o?.create) {

          throw notFound(n);

        }

        dirs.add(p);

      }

      return dirHandle(files, dirs, p, n);

    },
    async getFileHandle(n: string, o?: { create?: boolean }) {

      if (isDir(`${prefix}${n}/`)) {

        throw Object.assign(new Error('is a directory'), { name: 'TypeMismatchError' });

      }

      if (!files.has(prefix + n)) {

        if (!o?.create) {

          throw notFound(n);

        }

        files.set(prefix + n, { data: new Uint8Array(), mtime: clock += 1000 });

      }

      return fileHandle(files, prefix + n, n);

    },
    async removeEntry(n: string) {

      const p = `${prefix}${n}/`;

      if (!files.delete(prefix + n)) {

        for (const k of [...files.keys()]) {

          if (k.startsWith(p)) {

            files.delete(k);

          }

        }

        for (const d of [...dirs]) {

          if (d.startsWith(p)) {

            dirs.delete(d);

          }

        }

      }

    },
    async resolve(dir: object) {

      const at = places.get(dir);
      return at?.files === files && at.prefix.startsWith(prefix) ? at.prefix.slice(prefix.length).split('/').filter(Boolean) : null;

    },
    async queryPermission() {

      return 'granted';

    },
    async requestPermission() {

      return 'granted';

    },
  };
  places.set(self, { files, prefix });
  return self;

}

//
// A fake folder holding the given files (path → text).
//
export function fakeFolder(initial: Record<string, string>, name = 'project') {

  const files: Files = new Map(Object.entries(initial).map(([k, v]) => [k, { data: enc.encode(v), mtime: clock += 1000 }]));
  const dirs = new Set<string>();

  const text = (path: string) => {

    const f = files.get(path);
    return f ? dec.decode(f.data) : undefined;

  };

  return { root: dirHandle(files, dirs, '', name) as never, files, text };

}
