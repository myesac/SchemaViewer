// ----------------------------------------------------------------------------------
//  Name:    drafts.ts
//  Author:  Mark Casey
//
//  Purpose: Supported JSON Schema drafts and draft detection from $schema.
//
//  Exported API:
//   • Draft                        → type
//   • DRAFTS                       → constant
//   • draftUri                     → constant
//   • draftLabel                   → constant
//   • detectDraft()                → function
// ----------------------------------------------------------------------------------

export type Draft = 'draft-07' | '2019-09' | '2020-12';

export const DRAFTS: { id: Draft; label: string; uri: string }[] = [
  { id: 'draft-07', label: 'Draft-07', uri: 'http://json-schema.org/draft-07/schema#' },
  { id: '2019-09', label: '2019-09', uri: 'https://json-schema.org/draft/2019-09/schema' },
  { id: '2020-12', label: '2020-12', uri: 'https://json-schema.org/draft/2020-12/schema' },
];

export const draftUri = (d: Draft) => DRAFTS.find((x) => x.id === d)!.uri;
export const draftLabel = (d: Draft) => DRAFTS.find((x) => x.id === d)!.label;

//
// Work out the draft from a schema's $schema value.
//
export function detectDraft(schema: unknown): Draft | null {

  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {

    return null;

  }

  const s = (schema as Record<string, unknown>).$schema;

  if (typeof s !== 'string') {

    return null;

  }

  if (s.includes('draft-07') || s.includes('draft-06') || s.includes('draft-04')) {

    return 'draft-07';

  }

  if (s.includes('2019-09')) {

    return '2019-09';

  }

  if (s.includes('2020-12')) {

    return '2020-12';

  }

  return null;

}
