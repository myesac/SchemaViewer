// ----------------------------------------------------------------------------------
//  Name:    files.ts
//  Author:  Mark Casey
//
//  Purpose: Opens and saves local files (File System Access API with fallbacks).
//
//  Exported API:
//   • openLocalFile()              → function
//   • saveLocalFile()              → function
// ----------------------------------------------------------------------------------

type Picker = { showOpenFilePicker?: (o: unknown) => Promise<FileSystemFileHandle[]>; showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> };
const w = window as unknown as Picker;
const types = [{ description: 'JSON', accept: { 'application/json': ['.json'] } }];
const markdown = [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }];

export async function openLocalFile(): Promise<{ name: string; text: string } | null> {

  if (w.showOpenFilePicker) {

    try {

      const [h] = await w.showOpenFilePicker({ types, multiple: false });
      const f = await h.getFile();
      return { name: f.name, text: await f.text() };

    } catch (e) {

      if ((e as Error).name === 'AbortError') {

        return null;

      }

      throw e;

    }

  }

  return new Promise((resolve) => {

    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });

    input.onchange = async () => {

      const f = input.files?.[0]; resolve(f ? { name: f.name, text: await f.text() } : null);

    };

    input.click();

  });

}

export async function saveLocalFile(name: string, text: string): Promise<boolean> {

  if (w.showSaveFilePicker) {

    try {

      const h = await w.showSaveFilePicker({ suggestedName: name, types: name.endsWith('.md') ? markdown : types });
      const s = await (h as unknown as { createWritable(): Promise<{ write(t: string): Promise<void>; close(): Promise<void> }> }).createWritable();
      await s.write(text); await s.close();
      return true;

    } catch (e) {

      if ((e as Error).name === 'AbortError') {

        return false;

      }

      throw e;

    }

  }

  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: name.endsWith('.md') ? 'text/markdown' : 'application/json' })), download: name });
  a.click(); URL.revokeObjectURL(a.href);
  return true;

}
