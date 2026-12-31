// ----------------------------------------------------------------------------------
//  Name:    split-files.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests which data files are listed.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { expect, it } from 'vitest';
import { dataFiles } from '../split-files';
import type { WorkspaceFile } from '../workspace';

const file = (path: string, kind = 'data') => ({ path, kind }) as WorkspaceFile;
const FILES = [file('Commair/all.json'), file('Commair/splitfiles/routes/AAL.json'), file('SplitFiles/x.json'), file('splitfiles.json'), file('my-splitfiles/y.json'), file('a.schema.json', 'schema')];

// ── Tests ──────────────────────────────────────────────────
it('leaves out the files in a splitfiles folder unless they are asked for', () => {

  const paths = (on: boolean) => dataFiles(FILES, on).map((f) => f.path);

  expect(paths(false)).toEqual(['Commair/all.json', 'splitfiles.json', 'my-splitfiles/y.json']);
  expect(paths(true)).toEqual(FILES.slice(0, 5).map((f) => f.path));

});
