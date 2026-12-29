// ----------------------------------------------------------------------------------
//  Name:    meta.ts
//  Author:  Mark Casey
//
//  Purpose: Builds the editing meta-schema Monaco uses for completion and hovers.
//
//  Exported API:
//   • editingMetaSchema()          → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { KEYWORDS, FORMATS, TYPES, kindFor, exampleFor, type Kind } from './keywords';
import { draftLabel, type Draft } from './drafts';

const REF = { $ref: '#/definitions/schema' };

function valueSchema(kind: Kind): Record<string, unknown> {

  switch (kind) {
    case 'schema': return REF;
    case 'schemaMap': return { type: 'object', additionalProperties: REF, defaultSnippets: [{ label: '{ }', body: { '$1': {} } }] };
    case 'schemaArray': return { type: 'array', items: REF, defaultSnippets: [{ label: '[ { } ]', body: [{}] }] };
    case 'items': return { anyOf: [REF, { type: 'array', items: REF }] };
    case 'dependencies': return { type: 'object', additionalProperties: { anyOf: [REF, { type: 'array', items: { type: 'string' } }] } };
    case 'string': return { type: 'string' };
    case 'number': return { type: 'number' };
    case 'nonNegInt': return { type: 'integer', minimum: 0 };
    case 'boolean': return { type: 'boolean' };
    case 'stringArray': return { type: 'array', items: { type: 'string' }, uniqueItems: true };
    case 'stringArrayMap': return { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } };
    case 'boolMap': return { type: 'object', additionalProperties: { type: 'boolean' } };
    case 'type': return { anyOf: [{ enum: TYPES }, { type: 'array', items: { enum: TYPES }, uniqueItems: true }] };
    case 'array': return { type: 'array' };
    case 'format': return { anyOf: [{ enum: FORMATS }, { type: 'string' }] };
    default: return {};
  }

}

export function editingMetaSchema(draft: Draft) {

  const properties: Record<string, unknown> = {};

  for (const k of KEYWORDS) {

    if (!k.drafts.includes(draft)) {

      continue;

    }

    const note = k.notes?.[draft] ? `\n\n**${draftLabel(draft)}:** ${k.notes[draft]}` : '';
    properties[k.name] = {
      ...valueSchema(kindFor(k, draft)),
      markdownDescription: `**${k.name}**: ${k.summary}${note}\n\n\`\`\`json\n${exampleFor(k, draft)}\n\`\`\``,
    };

  }

  return { definitions: { schema: { type: ['object', 'boolean'], properties } }, ...REF };

}
