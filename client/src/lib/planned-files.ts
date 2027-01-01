// ----------------------------------------------------------------------------------
//  Name:    planned-files.ts
//  Author:  Mark Casey
//
//  Purpose: A folder as it will be after changes that are not written yet, so that the next change
//           can be planned on top of them.
//
//  Exported API:
//   • Folder                       → interface
//   • PlannedFiles                 → class
// ----------------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────
// What planning needs of a folder; a Workspace has it too.
export interface Folder {
  read(path: string): Promise<string>;
  has(path: string): Promise<boolean>;
  list(folder: string): Promise<string[]>;
  folder(path: string): Promise<{ topFolders(): Promise<string[]> } | null>;
}

// ── Folder ─────────────────────────────────────────────────
export class PlannedFiles implements Folder {
  private readonly disk: Folder;

  private readonly planned = new Map<string, string | null>();      // by path; null = it goes away

  constructor(disk: Folder) {

    this.disk = disk;

  }

  write(path: string, text: string): void {

    this.planned.set(path, text);

  }

  remove(path: string): void {

    this.planned.set(path, null);

  }

  // Every file that gets a text, with that text.
  get written(): { path: string; text: string }[] {

    return [...this.planned].flatMap(([path, text]) => (text === null ? [] : [{ path, text }]));

  }

  async read(path: string): Promise<string> {

    const text = this.planned.get(path);

    if (text === null) {

      throw new Error(`${path} is not there any more`);

    }

    return text ?? this.disk.read(path);

  }

  async has(path: string): Promise<boolean> {

    return this.planned.has(path) ? this.planned.get(path) !== null : this.disk.has(path);

  }

  async list(folder: string): Promise<string[]> {

    const now = new Set(await this.disk.list(folder));

    for (const [name, text] of this.inside(folder)) {

      if (!name.includes('/')) {

        text === null ? now.delete(name) : now.add(name);

      }

    }

    return [...now].sort();

  }

  async folder(path: string): Promise<{ topFolders(): Promise<string[]> } | null> {

    const dir = await this.disk.folder(path), added = this.inside(path).filter(([name, text]) => text !== null && name.includes('/')).map(([name]) => name.split('/')[0]);
    return dir || added.length ? { topFolders: async () => [...new Set([...await dir?.topFolders() ?? [], ...added])].sort() } : null;

  }

  // The planned files in a folder, by their path in it.
  private inside(folder: string): [string, string | null][] {

    const start = folder ? `${folder}/` : '';
    return [...this.planned].filter(([path]) => path.startsWith(start)).map(([path, text]) => [path.slice(start.length), text]);

  }
}
