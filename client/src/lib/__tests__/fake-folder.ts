// ----------------------------------------------------------------------------------
//  Name:    fake-folder.ts
//  Author:  Mark Casey
//
//  Purpose: In-memory stand-in for a File System Access directory handle, so the
//           workspace code can be tested without a browser.
//
//  Exported API:
//   • fakeFolder()                 → { root, files }
// ----------------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────
type Files = Map<string, string>;

// ── Fake handles ───────────────────────────────────────────
function fileHandle(files: Files, path: string, name: string) {

  return {
    kind: 'file' as const,
    name,
    async getFile() {

      const text = files.get(path) ?? '';
      return { size: text.length, text: async () => text };

    },
    async createWritable() {

      let buf = '';
      return { write: async (t: string) => void (buf += t), close: async () => void files.set(path, buf) };

    },
  };

}

function dirHandle(files: Files, prefix: string, name: string): unknown {

  const children = () => {

    const names = new Map<string, 'file' | 'directory'>();

    for (const p of files.keys()) {

      if (p.startsWith(prefix)) {

        const rest = p.slice(prefix.length).split('/');
        names.set(rest[0], rest.length > 1 ? 'directory' : 'file');

      }

    }

    return names;

  };

  return {
    kind: 'directory' as const,
    name,
    async *values() {

      for (const [n, k] of children()) {

        yield k === 'file' ? fileHandle(files, prefix + n, n) : dirHandle(files, `${prefix}${n}/`, n);

      }

    },
    async getDirectoryHandle(n: string) {

      return dirHandle(files, `${prefix}${n}/`, n);

    },
    async getFileHandle(n: string, o?: { create?: boolean }) {

      if (!files.has(prefix + n)) {

        if (!o?.create) {

          throw Object.assign(new Error(`${n} not found`), { name: 'NotFoundError' });

        }

        files.set(prefix + n, '');

      }

      return fileHandle(files, prefix + n, n);

    },
    async removeEntry(n: string) {

      files.delete(prefix + n);

    },
    async queryPermission() {

      return 'granted';

    },
    async requestPermission() {

      return 'granted';

    },
  };

}

//
// A fake folder holding the given files (path → text).
//
export function fakeFolder(initial: Record<string, string>, name = 'project') {

  const files: Files = new Map(Object.entries(initial));
  return { root: dirHandle(files, '', name) as never, files };

}
