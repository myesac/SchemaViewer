// ----------------------------------------------------------------------------------
//  Name:    templates.ts
//  Author:  Mark Casey
//
//  Purpose: Starter schema templates with matching sample data.
//
//  Exported API:
//   • Template                     → interface
//   • TEMPLATES                    → constant
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { draftUri, type Draft } from './drafts';

export interface Template { id: string; name: string; description: string; build: (d: Draft) => object; sample?: unknown }

const defsKey = (d: Draft) => (d === 'draft-07' ? 'definitions' : '$defs');

export const TEMPLATES: Template[] = [
  { id: 'blank', name: 'Blank schema', description: 'An empty object schema',
    build: (d) => ({ $schema: draftUri(d), type: 'object', properties: {} }) },
  { id: 'person', name: 'Person', description: 'An object with required fields, formats and an enum',
    build: (d) => ({
      $schema: draftUri(d), $id: 'https://example.com/person.schema.json', title: 'Person', type: 'object',
      properties: {
        firstName: { type: 'string', minLength: 1 },
        lastName: { type: 'string', minLength: 1 },
        email: { type: 'string', format: 'email' },
        age: { type: 'integer', minimum: 0, maximum: 150 },
        role: { enum: ['admin', 'editor', 'viewer'], default: 'viewer' },
        tags: { type: 'array', items: { type: 'string' }, uniqueItems: true },
      },
      required: ['firstName', 'lastName', 'email'],
      additionalProperties: false,
    }),
    sample: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', age: 36, role: 'admin', tags: ['math'] } },
  { id: 'refs', name: 'Reusable definitions', description: 'Uses $defs/definitions and $ref',
    build: (d) => ({
      $schema: draftUri(d), title: 'Order', type: 'object',
      [defsKey(d)]: {
        address: { type: 'object', properties: { street: { type: 'string' }, city: { type: 'string' }, postcode: { type: 'string' } }, required: ['street', 'city'] },
      },
      properties: {
        id: { type: 'string', format: 'uuid' },
        billing: { $ref: `#/${defsKey(d)}/address` },
        shipping: { $ref: `#/${defsKey(d)}/address` },
      },
      required: ['id', 'billing'],
    }),
    sample: { id: '3fa85f64-5717-4562-b3fc-2c963f66afa6', billing: { street: '1 Main St', city: 'Springfield' } } },
  { id: 'union', name: 'Discriminated union', description: 'oneOf with a const discriminator',
    build: (d) => ({
      $schema: draftUri(d), title: 'Shape',
      oneOf: [
        { type: 'object', properties: { kind: { const: 'circle' }, radius: { type: 'number', exclusiveMinimum: 0 } }, required: ['kind', 'radius'] },
        { type: 'object', properties: { kind: { const: 'rect' }, width: { type: 'number' }, height: { type: 'number' } }, required: ['kind', 'width', 'height'] },
      ],
    }),
    sample: { kind: 'circle', radius: 2 } },
  { id: 'conditional', name: 'Conditional (if/then/else)', description: 'Requires different fields depending on a value',
    build: (d) => ({
      $schema: draftUri(d), type: 'object',
      properties: { country: { enum: ['US', 'UK'] }, zip: { type: 'string', pattern: '^\\d{5}$' }, postcode: { type: 'string' } },
      required: ['country'],
      if: { properties: { country: { const: 'US' } } },
      then: { required: ['zip'] },
      else: { required: ['postcode'] },
    }),
    sample: { country: 'US', zip: '12345' } },
];
