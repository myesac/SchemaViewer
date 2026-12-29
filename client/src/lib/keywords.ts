// ----------------------------------------------------------------------------------
//  Name:    keywords.ts
//  Author:  Mark Casey
//
//  Purpose: Keyword reference for each draft: drives help, completion and linting.
//
//  Exported API:
//   • Category                     → type
//   • Kind                         → type
//   • Keyword                      → interface
//   • KEYWORDS                     → constant
//   • CATEGORIES                   → constant
//   • FORMATS                      → constant
//   • TYPES                        → constant
//   • getKeyword                   → constant
//   • keywordsFor                  → constant
//   • kindFor                      → constant
//   • exampleFor                   → constant
//   • MAP_KINDS                    → constant
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Draft } from './drafts';

export type Category = 'Core' | 'Applicators' | 'Objects' | 'Arrays' | 'Validation' | 'Strings' | 'Numbers' | 'Annotations' | 'Content';

//
// Shape of the keyword's value: used for editor completion and for the schema walker.
//
export type Kind =
  | 'schema' | 'schemaMap' | 'schemaArray' | 'items' | 'dependencies'
  | 'string' | 'number' | 'nonNegInt' | 'boolean' | 'stringArray' | 'stringArrayMap'
  | 'type' | 'array' | 'any' | 'format' | 'boolMap';

export interface Keyword {
  name: string;
  category: Category;
  drafts: Draft[];
  kind: Kind | Partial<Record<Draft, Kind>>;
  summary: string;
  example: string;
  //
  // Per-draft notes, e.g. behaviour changes.
  //
  notes?: Partial<Record<Draft, string>>;
  //
  // Per-draft examples when the syntax differs.
  //
  examples?: Partial<Record<Draft, string>>;
  //
  // Keyword to use instead in drafts that do not have this one.
  //
  replacedBy?: string;
}

const ALL: Draft[] = ['draft-07', '2019-09', '2020-12'];
const MODERN: Draft[] = ['2019-09', '2020-12'];

export const KEYWORDS: Keyword[] = [
  // ── Core ────────────────────────────────────────────────
  { name: '$schema', category: 'Core', drafts: ALL, kind: 'string',
    summary: 'Declares which JSON Schema draft the schema is written against. Put it at the root.',
    example: '"$schema": "https://json-schema.org/draft/2020-12/schema"',
    examples: { 'draft-07': '"$schema": "http://json-schema.org/draft-07/schema#"', '2019-09': '"$schema": "https://json-schema.org/draft/2019-09/schema"' } },
  { name: '$id', category: 'Core', drafts: ALL, kind: 'string',
    summary: 'A URI that identifies the schema and is the base for resolving relative $ref values.',
    example: '"$id": "https://example.com/schemas/person.json"',
    notes: { 'draft-07': 'A fragment-only $id (e.g. "#address") creates a plain-name anchor. In 2019-09+ use $anchor instead.' } },
  { name: '$ref', category: 'Core', drafts: ALL, kind: 'string',
    summary: 'Reuses another schema by reference: a JSON Pointer (#/$defs/x), an anchor, or a URI.',
    example: '"$ref": "#/$defs/address"',
    examples: { 'draft-07': '"$ref": "#/definitions/address"' },
    notes: { 'draft-07': 'All keywords next to $ref are IGNORED. Wrap in allOf to combine $ref with other constraints.',
      '2019-09': '$ref is an ordinary applicator: sibling keywords are now applied too.',
      '2020-12': '$ref is an ordinary applicator: sibling keywords are now applied too.' } },
  { name: '$comment', category: 'Core', drafts: ALL, kind: 'string',
    summary: 'Notes for schema maintainers. Validators ignore it and it should not be shown to end users.',
    example: '"$comment": "Keep in sync with the billing API"' },
  { name: 'definitions', category: 'Core', drafts: ['draft-07'], kind: 'schemaMap', replacedBy: '$defs',
    summary: 'A place to keep reusable subschemas, referenced with "$ref": "#/definitions/name".',
    example: '"definitions": { "address": { "type": "object" } }' },
  { name: '$defs', category: 'Core', drafts: MODERN, kind: 'schemaMap', replacedBy: 'definitions',
    summary: 'A place to keep reusable subschemas, referenced with "$ref": "#/$defs/name". Replaces "definitions".',
    example: '"$defs": { "address": { "type": "object" } }' },
  { name: '$anchor', category: 'Core', drafts: MODERN, kind: 'string',
    summary: 'Gives a subschema a plain name so it can be referenced as "#name".',
    example: '"$anchor": "address"' },
  { name: '$recursiveRef', category: 'Core', drafts: ['2019-09'], kind: 'string', replacedBy: '$dynamicRef',
    summary: 'Like $ref, but resolves against the outermost schema that has "$recursiveAnchor": true. Used for extensible recursive schemas.',
    example: '"$recursiveRef": "#"' },
  { name: '$recursiveAnchor', category: 'Core', drafts: ['2019-09'], kind: 'boolean', replacedBy: '$dynamicAnchor',
    summary: 'Marks a schema as a target for $recursiveRef.',
    example: '"$recursiveAnchor": true' },
  { name: '$dynamicRef', category: 'Core', drafts: ['2020-12'], kind: 'string', replacedBy: '$recursiveRef',
    summary: 'A reference resolved dynamically at validation time to the outermost matching $dynamicAnchor. Used for extensible/generic recursive schemas.',
    example: '"$dynamicRef": "#node"' },
  { name: '$dynamicAnchor', category: 'Core', drafts: ['2020-12'], kind: 'string', replacedBy: '$recursiveAnchor',
    summary: 'Names a schema as a target for $dynamicRef.',
    example: '"$dynamicAnchor": "node"' },
  { name: '$vocabulary', category: 'Core', drafts: MODERN, kind: 'boolMap',
    summary: 'Used only in meta-schemas: lists the vocabularies a meta-schema uses and whether each is required.',
    example: '"$vocabulary": { "https://json-schema.org/draft/2020-12/vocab/core": true }' },

  // ── Applicators (combining) ─────────────────────────────
  { name: 'allOf', category: 'Applicators', drafts: ALL, kind: 'schemaArray',
    summary: 'Valid if the data is valid against ALL of the subschemas. Good for composition/extension.',
    example: '"allOf": [ { "$ref": "#/$defs/base" }, { "required": ["id"] } ]' },
  { name: 'anyOf', category: 'Applicators', drafts: ALL, kind: 'schemaArray',
    summary: 'Valid if the data is valid against AT LEAST ONE of the subschemas.',
    example: '"anyOf": [ { "type": "string" }, { "type": "number" } ]' },
  { name: 'oneOf', category: 'Applicators', drafts: ALL, kind: 'schemaArray',
    summary: 'Valid if the data is valid against EXACTLY ONE subschema. Use for discriminated unions; branches must not overlap.',
    example: '"oneOf": [ { "properties": { "kind": { "const": "a" } } }, { "properties": { "kind": { "const": "b" } } } ]' },
  { name: 'not', category: 'Applicators', drafts: ALL, kind: 'schema',
    summary: 'Valid if the data is NOT valid against the subschema.',
    example: '"not": { "type": "null" }' },
  { name: 'if', category: 'Applicators', drafts: ALL, kind: 'schema',
    summary: 'Conditional: if the data matches "if", it must match "then"; otherwise it must match "else".',
    example: '"if": { "properties": { "country": { "const": "US" } } },\n"then": { "required": ["zip"] },\n"else": { "required": ["postcode"] }' },
  { name: 'then', category: 'Applicators', drafts: ALL, kind: 'schema',
    summary: 'Applied when the data matches "if". Has no effect without "if".',
    example: '"then": { "required": ["zip"] }' },
  { name: 'else', category: 'Applicators', drafts: ALL, kind: 'schema',
    summary: 'Applied when the data does NOT match "if". Has no effect without "if".',
    example: '"else": { "required": ["postcode"] }' },

  // ── Objects ─────────────────────────────────────────────
  { name: 'properties', category: 'Objects', drafts: ALL, kind: 'schemaMap',
    summary: 'Schemas for named properties of an object. Listed properties are optional unless also in "required".',
    example: '"properties": { "name": { "type": "string" }, "age": { "type": "integer" } }' },
  { name: 'required', category: 'Objects', drafts: ALL, kind: 'stringArray',
    summary: 'Property names that must be present in the object.',
    example: '"required": ["name", "email"]' },
  { name: 'patternProperties', category: 'Objects', drafts: ALL, kind: 'schemaMap',
    summary: 'Schemas for properties whose names match a regular expression.',
    example: '"patternProperties": { "^x-": { "type": "string" } }' },
  { name: 'additionalProperties', category: 'Objects', drafts: ALL, kind: 'schema',
    summary: 'Schema for properties not matched by "properties" or "patternProperties". Use false to forbid extra properties.',
    example: '"additionalProperties": false',
    notes: { '2019-09': 'Does not "see" properties declared inside allOf/$ref. Use unevaluatedProperties for that.',
      '2020-12': 'Does not "see" properties declared inside allOf/$ref. Use unevaluatedProperties for that.',
      'draft-07': 'Does not "see" properties declared inside allOf/$ref, so combining it with allOf often rejects valid data.' } },
  { name: 'unevaluatedProperties', category: 'Objects', drafts: MODERN, kind: 'schema',
    summary: 'Like additionalProperties, but also takes into account properties validated by allOf, anyOf, oneOf, if/then/else and $ref.',
    example: '"unevaluatedProperties": false' },
  { name: 'propertyNames', category: 'Objects', drafts: ALL, kind: 'schema',
    summary: 'A schema every property NAME must match (names are strings).',
    example: '"propertyNames": { "pattern": "^[a-z_]+$" }' },
  { name: 'minProperties', category: 'Objects', drafts: ALL, kind: 'nonNegInt',
    summary: 'Minimum number of properties in the object.', example: '"minProperties": 1' },
  { name: 'maxProperties', category: 'Objects', drafts: ALL, kind: 'nonNegInt',
    summary: 'Maximum number of properties in the object.', example: '"maxProperties": 10' },
  { name: 'dependencies', category: 'Objects', drafts: ['draft-07'], kind: 'dependencies', replacedBy: 'dependentRequired / dependentSchemas',
    summary: 'If a property is present, require other properties (array form) or apply a schema (schema form).',
    example: '"dependencies": { "creditCard": ["billingAddress"] }' },
  { name: 'dependentRequired', category: 'Objects', drafts: MODERN, kind: 'stringArrayMap', replacedBy: 'dependencies',
    summary: 'If a property is present, these other properties are required too.',
    example: '"dependentRequired": { "creditCard": ["billingAddress"] }' },
  { name: 'dependentSchemas', category: 'Objects', drafts: MODERN, kind: 'schemaMap', replacedBy: 'dependencies',
    summary: 'If a property is present, the whole object must also match the given schema.',
    example: '"dependentSchemas": { "creditCard": { "required": ["billingAddress"] } }' },

  // ── Arrays ──────────────────────────────────────────────
  { name: 'items', category: 'Arrays', drafts: ALL,
    kind: { 'draft-07': 'items', '2019-09': 'items', '2020-12': 'schema' },
    summary: 'Schema for array items.',
    example: '"items": { "type": "string" }',
    notes: { 'draft-07': 'A single schema applies to every item. An ARRAY of schemas validates items by position (tuple); use additionalItems for the rest.',
      '2019-09': 'A single schema applies to every item. An ARRAY of schemas validates items by position (tuple); use additionalItems for the rest.',
      '2020-12': 'Must be a single schema. It applies to items AFTER those covered by prefixItems. Tuples now use prefixItems.' } },
  { name: 'prefixItems', category: 'Arrays', drafts: ['2020-12'], kind: 'schemaArray', replacedBy: 'items (array form)',
    summary: 'Validates array items by position (tuples). Combine with "items": false to forbid extra items.',
    example: '"prefixItems": [ { "type": "number" }, { "type": "number" } ],\n"items": false' },
  { name: 'additionalItems', category: 'Arrays', drafts: ['draft-07', '2019-09'], kind: 'schema', replacedBy: 'items',
    summary: 'When "items" is an array (tuple), the schema for any items beyond it.',
    example: '"items": [ { "type": "string" } ],\n"additionalItems": false' },
  { name: 'unevaluatedItems', category: 'Arrays', drafts: MODERN, kind: 'schema',
    summary: 'Schema for items not evaluated by items/prefixItems/contains, including through allOf, anyOf, oneOf and $ref.',
    example: '"unevaluatedItems": false' },
  { name: 'contains', category: 'Arrays', drafts: ALL, kind: 'schema',
    summary: 'At least one item must match this schema (adjust the count with minContains/maxContains).',
    example: '"contains": { "type": "integer" }' },
  { name: 'minContains', category: 'Arrays', drafts: MODERN, kind: 'nonNegInt',
    summary: 'Minimum number of items that must match "contains". Use 0 to make contains optional.', example: '"minContains": 2' },
  { name: 'maxContains', category: 'Arrays', drafts: MODERN, kind: 'nonNegInt',
    summary: 'Maximum number of items that may match "contains".', example: '"maxContains": 5' },
  { name: 'minItems', category: 'Arrays', drafts: ALL, kind: 'nonNegInt',
    summary: 'Minimum array length.', example: '"minItems": 1' },
  { name: 'maxItems', category: 'Arrays', drafts: ALL, kind: 'nonNegInt',
    summary: 'Maximum array length.', example: '"maxItems": 100' },
  { name: 'uniqueItems', category: 'Arrays', drafts: ALL, kind: 'boolean',
    summary: 'If true, all items must be distinct (deep equality).', example: '"uniqueItems": true' },

  // ── Generic validation ──────────────────────────────────
  { name: 'type', category: 'Validation', drafts: ALL, kind: 'type',
    summary: 'The allowed JSON type(s): string, number, integer, boolean, object, array, null. Can be one type or an array of them.',
    example: '"type": ["string", "null"]' },
  { name: 'enum', category: 'Validation', drafts: ALL, kind: 'array',
    summary: 'The value must equal one of the listed values.', example: '"enum": ["red", "green", "blue"]' },
  { name: 'const', category: 'Validation', drafts: ALL, kind: 'any',
    summary: 'The value must equal exactly this value. Useful as a discriminator in oneOf.', example: '"const": "circle"' },

  // ── Strings ─────────────────────────────────────────────
  { name: 'minLength', category: 'Strings', drafts: ALL, kind: 'nonNegInt',
    summary: 'Minimum string length (in Unicode characters).', example: '"minLength": 1' },
  { name: 'maxLength', category: 'Strings', drafts: ALL, kind: 'nonNegInt',
    summary: 'Maximum string length.', example: '"maxLength": 255' },
  { name: 'pattern', category: 'Strings', drafts: ALL, kind: 'string',
    summary: 'An ECMA-262 regular expression the string must match. It is NOT anchored: add ^ and $ to match the whole string.',
    example: '"pattern": "^[A-Z]{3}-\\\\d{4}$"' },
  { name: 'format', category: 'Strings', drafts: ALL, kind: 'format',
    summary: 'A semantic format such as date-time, email, uri, uuid, ipv4. This editor checks formats as assertions.',
    example: '"format": "email"',
    notes: { '2019-09': 'By default "format" is only an annotation, so other validators may not check it.',
      '2020-12': 'By default "format" is only an annotation (format-annotation vocabulary), so other validators may not check it.' } },

  // ── Numbers ─────────────────────────────────────────────
  { name: 'minimum', category: 'Numbers', drafts: ALL, kind: 'number', summary: 'The value must be ≥ this number.', example: '"minimum": 0' },
  { name: 'maximum', category: 'Numbers', drafts: ALL, kind: 'number', summary: 'The value must be ≤ this number.', example: '"maximum": 100' },
  { name: 'exclusiveMinimum', category: 'Numbers', drafts: ALL, kind: 'number',
    summary: 'The value must be > this number. (This is a number from draft-06 on; in draft-04 it was a boolean.)', example: '"exclusiveMinimum": 0' },
  { name: 'exclusiveMaximum', category: 'Numbers', drafts: ALL, kind: 'number',
    summary: 'The value must be < this number.', example: '"exclusiveMaximum": 1' },
  { name: 'multipleOf', category: 'Numbers', drafts: ALL, kind: 'number',
    summary: 'The value must be a multiple of this (positive) number.', example: '"multipleOf": 0.01' },

  // ── Annotations ─────────────────────────────────────────
  { name: 'title', category: 'Annotations', drafts: ALL, kind: 'string', summary: 'A short label for the schema.', example: '"title": "Customer"' },
  { name: 'description', category: 'Annotations', drafts: ALL, kind: 'string', summary: 'A longer explanation of what the schema is for.', example: '"description": "A registered customer account"' },
  { name: 'default', category: 'Annotations', drafts: ALL, kind: 'any', summary: 'A default value for documentation and tooling. Validators do not fill it in.', example: '"default": "pending"' },
  { name: 'examples', category: 'Annotations', drafts: ALL, kind: 'array', summary: 'An array of example values that should be valid.', example: '"examples": ["alice@example.com"]' },
  { name: 'readOnly', category: 'Annotations', drafts: ALL, kind: 'boolean', summary: 'The value is managed by the owner (e.g. server-generated) and should not be modified.', example: '"readOnly": true' },
  { name: 'writeOnly', category: 'Annotations', drafts: ALL, kind: 'boolean', summary: 'The value can be written but is never returned (e.g. passwords).', example: '"writeOnly": true' },
  { name: 'deprecated', category: 'Annotations', drafts: MODERN, kind: 'boolean', summary: 'Marks the property as deprecated: it may be removed in the future.', example: '"deprecated": true' },

  // ── Content ─────────────────────────────────────────────
  { name: 'contentEncoding', category: 'Content', drafts: ALL, kind: 'string', summary: 'How a string encodes binary data, e.g. base64.', example: '"contentEncoding": "base64"' },
  { name: 'contentMediaType', category: 'Content', drafts: ALL, kind: 'string', summary: 'The MIME type of the string\'s contents.', example: '"contentMediaType": "image/png"' },
  { name: 'contentSchema', category: 'Content', drafts: MODERN, kind: 'schema', summary: 'A schema for the decoded content (when contentMediaType is JSON).', example: '"contentSchema": { "type": "object" }' },
];

export const CATEGORIES: Category[] = ['Core', 'Validation', 'Objects', 'Arrays', 'Strings', 'Numbers', 'Applicators', 'Annotations', 'Content'];

export const FORMATS = ['date-time', 'date', 'time', 'duration', 'email', 'idn-email', 'hostname', 'idn-hostname', 'ipv4', 'ipv6',
  'uri', 'uri-reference', 'iri', 'iri-reference', 'uuid', 'uri-template', 'json-pointer', 'relative-json-pointer', 'regex'];

export const TYPES = ['string', 'number', 'integer', 'boolean', 'object', 'array', 'null'];

const byName = new Map(KEYWORDS.map((k) => [k.name, k]));
export const getKeyword = (name: string) => byName.get(name);
export const keywordsFor = (d: Draft) => KEYWORDS.filter((k) => k.drafts.includes(d));
export const kindFor = (k: Keyword, d: Draft): Kind => (typeof k.kind === 'string' ? k.kind : k.kind[d] ?? 'any');
export const exampleFor = (k: Keyword, d: Draft) => k.examples?.[d] ?? k.example;

//
// Keywords whose value is a map from user-defined names to schemas or values (their keys are not keywords).
//
export const MAP_KINDS: Kind[] = ['schemaMap', 'dependencies', 'stringArrayMap', 'boolMap'];
