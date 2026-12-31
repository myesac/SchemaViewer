// ----------------------------------------------------------------------------------
//  Name:    optimiser.ts
//  Author:  Mark Casey
//
//  Purpose: Reviews a schema with fixed rules: what works well, what could be better, a score,
//           and the changes that can be made. Nothing here is guessed or sent anywhere.
//
//  Exported API:
//   • Priority                     → type
//   • Finding                      → interface
//   • Metrics                      → interface
//   • StepOffer                    → interface
//   • Review                       → interface
//   • MAX_PLACES                   → constant
//   • measure()                    → Metrics
//   • reviewSchema()               → Review
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { draftLabel, olderDraft, type Draft } from './drafts';
import { DEFAULT_STEPS, isKnownDraft, optimise, runStep, sameWhenExpanded, STEPS, type StepId } from './optimiser-steps';
import { getKeyword, KEYWORDS } from './keywords';
import { resolveLocalRef } from './sample';
import { findRefs } from './schema-edits';
import { COMBINATORS, isObj, jsonType, typesOf, type Obj, type Seg } from './schema-model';
import { eachSchema, type Place } from './schema-walk';
import { count, pretty } from './text';

// ── Types ──────────────────────────────────────────────────
export type Priority = 'Critical' | 'High' | 'Medium' | 'Low';

export interface Finding {
  id:       string;
  priority: Priority;
  proven:   boolean;                       // certainly a problem, not only a possible improvement
  today:    string;                        // what the schema does now
  change:   string;                        // what to do
  why:      string;
  impact:   string;
  breaking: 'Yes' | 'No' | 'Potentially';
  quick:    boolean;                       // a quick win, not a larger piece of work
  step?:    StepId;                        // the change that takes care of it
  places:   Seg[][];                       // the first MAX_PLACES
  total:    number;
}

export interface Metrics {
  size:         number;                    // characters, without spaces
  lines:        number;
  schemas:      number;
  definitions:  number;
  refs:         number;
  depth:        number;
  choices:      number;                    // allOf, anyOf, oneOf and not
  conditions:   number;                    // if
}

export interface StepOffer { id: StepId; count: number; made: string[]; on: boolean }

export interface Review {
  draft:     Draft;
  purpose:   string;
  summary:   string;
  score:     number;                       // out of 10
  scoreWhy:  string;
  good:      string[];
  structure: string[];
  findings:  Finding[];                    // most important first
  steps:     StepOffer[];                  // the ones that have something to do
  text:      string;                       // the optimised schema
  changed:   boolean;
  proven:    boolean | null;               // the shared parts are the same as what they replace; null = none shared
  before:    Metrics;
  after:     Metrics;
  questions: string[];
}

// ── Constants ──────────────────────────────────────────────
export const MAX_PLACES = 50;
const ORDER: Priority[] = ['Critical', 'High', 'Medium', 'Low'];
// What each finding takes off the score of 10.
const COST: Record<Priority, number> = { Critical: 3, High: 1.5, Medium: 0.7, Low: 0.2 };
const DEEP = 10;                           // levels of schemas inside each other
const MANY_CHOICES = 4;                    // schemas in a oneOf, all of which are always tried
const FEW_DESCRIBED = 0.5;
const MIXED_NAMES = 0.1;                   // the share of names that is more than an exception

// Which types each group of keywords works on.
const WORKS_ON: Partial<Record<string, string[]>> = { Strings: ['string'], Numbers: ['number', 'integer'], Arrays: ['array'], Objects: ['object'] };
const ANNOTATIONS = ['title', 'description', '$comment', 'default', 'examples', 'deprecated', 'readOnly', 'writeOnly'];
const LIMITS = [['minLength', 'maxLength'], ['minItems', 'maxItems'], ['minProperties', 'maxProperties'], ['minimum', 'maximum'], ['minContains', 'maxContains']];
const plainName = (k: string) => k.toLowerCase().replace(/[^a-z]/g, '');
const PLAIN_KEYWORDS = new Map(KEYWORDS.map((k) => [plainName(k.name), k.name]));
const NAME_FORMAT = /(?:^|[_-])(e?mail|ur[il]|date)$|[a-z](Email|Ur[il]|URL|Date)$/;

// ── Rules ──────────────────────────────────────────────────
type Rule = Omit<Finding, 'id' | 'places' | 'total' | 'today'> & { today(n: number, detail: string[]): string };

const some = (d: string[]) => [...new Set(d)].slice(0, 4).join(', ') + (new Set(d).size > 4 ? '…' : '');

const RULES = {
  'broken-ref': { priority: 'Critical', proven: true, quick: true, breaking: 'No', impact: 'Validation',
    today: (n, d) => `${count(n, '$ref')} to something that is not in the schema: ${some(d)}.`,
    change: 'Correct the $ref, or add the definition it needs.', why: 'The schema cannot be used until every $ref leads somewhere.' },
  'unknown-draft': { priority: 'High', proven: true, quick: true, breaking: 'Potentially', impact: 'Validation', step: 'schema-uri',
    today: (_, d) => `$schema is ${d[0]}, which is not a JSON Schema draft.`,
    change: 'Set $schema to the draft the schema is written for.', why: 'Other tools use $schema to choose their rules. Many refuse a draft they do not know, or guess.' },
  'impossible-limits': { priority: 'High', proven: true, quick: true, breaking: 'Yes', impact: 'Validation',
    today: (n) => `${count(n, 'place')} where the lower limit is above the upper limit.`,
    change: 'Correct the limits.', why: 'No value can pass, so correct data is refused.' },
  'misspelt': { priority: 'High', proven: false, quick: true, breaking: 'Yes', impact: 'Validation',
    today: (n, d) => `${count(n, 'keyword')} that JSON Schema does not know but that look like one it does: ${some(d)}.`,
    change: 'Use the exact keyword, then check your data again, as the rule starts to work.', why: 'Validators ignore keywords they do not know, so these rules are never checked.' },
  'wrong-values': { priority: 'High', proven: true, quick: true, breaking: 'Yes', impact: 'Validation',
    today: (n) => `${count(n, 'enum or const value')} that the "type" beside it does not allow.`,
    change: 'Correct the value or the type.', why: 'These values can never pass, although the schema lists them as allowed.' },
  'wrong-type-rule': { priority: 'Medium', proven: true, quick: true, breaking: 'Potentially', impact: 'Validation',
    today: (n, d) => `${count(n, 'rule')} for another type than the one the schema allows: ${some(d)}.`,
    change: 'Remove the rule, or correct the type.', why: 'The rule never does anything, for example "minLength" on a number. It is often a sign of a mistake.' },
  'no-if': { priority: 'Medium', proven: true, quick: true, breaking: 'Potentially', impact: 'Validation',
    today: (n) => `${count(n, 'then or else')} without an "if" beside it.`,
    change: 'Add the "if", or remove the rule.', why: 'Without "if" they are ignored.' },
  'loose-if': { priority: 'Medium', proven: false, quick: true, breaking: 'Potentially', impact: 'Validation',
    today: (n) => `${count(n, '"if"')} that also matches when the property it tests is missing.`,
    change: 'Add the property to "required" inside the "if", unless this is what you want.', why: '"properties" says nothing about a missing property, so the "then" rules also apply to data without it.' },
  'undeclared-required': { priority: 'Medium', proven: false, quick: true, breaking: 'Potentially', impact: 'Validation, maintainability',
    today: (n, d) => `${count(n, 'required property').replace(/propertys$/, 'properties')} not described under "properties": ${some(d)}.`,
    change: 'Describe the property, or correct its name in "required".', why: 'The property has to be there, but anything is accepted as its value. It is often a spelling mistake.' },
  'open-object': { priority: 'Medium', proven: false, quick: false, breaking: 'Yes', impact: 'Validation',
    today: (n) => `${count(n, 'object')} that accept${n === 1 ? 's' : ''} properties the schema does not describe.`,
    change: 'Add "additionalProperties": false where no others are expected. Check real data first.', why: 'A misspelt optional property passes without a word.' },
  'any-value': { priority: 'Medium', proven: false, quick: true, breaking: 'Potentially', impact: 'Validation',
    today: (n) => `${count(n, 'property').replace(/propertys$/, 'properties')} that accept${n === 1 ? 's' : ''} any value.`,
    change: 'Add at least a "type".', why: 'Nothing about the value is checked.' },
  'any-items': { priority: 'Medium', proven: false, quick: true, breaking: 'Potentially', impact: 'Validation',
    today: (n) => `${count(n, 'array')} without "items".`,
    change: 'Describe the items.', why: 'Anything can be in the array.' },
  'slow-pattern': { priority: 'Medium', proven: false, quick: true, breaking: 'Potentially', impact: 'Performance',
    today: (n) => `${count(n, 'pattern')} with a repeat inside a repeat, such as (a+)+.`,
    change: 'Rewrite the pattern without the inner repeat.', why: 'Some texts can make such a pattern take extremely long.' },
  'many-choices': { priority: 'Medium', proven: false, quick: false, breaking: 'Potentially', impact: 'Performance, clearer errors',
    today: (n) => `${count(n, 'oneOf')} with ${MANY_CHOICES} or more schemas.`,
    change: 'Where only one can match anyway, use anyOf, or if/then on the property that tells them apart.', why: 'oneOf always tries every schema, and its errors do not say which one was meant.' },
  'repeated': { priority: 'Medium', proven: true, quick: true, breaking: 'No', impact: 'Size, maintainability', step: 'share',
    today: (n) => `${count(n, 'place')} written out in full that repeat another part of the schema.`,
    change: 'Keep one definition and use $ref.', why: 'A change has to be made in every copy, and one is easily missed.' },
  'unique-objects': { priority: 'Low', proven: false, quick: false, breaking: 'Potentially', impact: 'Performance',
    today: (n) => `${count(n, 'array')} of objects with "uniqueItems".`,
    change: 'Keep it if the arrays are short. For long ones, check for duplicates in the code that reads the data.', why: 'Each object is compared with every other, so the work grows with the square of the length.' },
  'no-effect': { priority: 'Low', proven: true, quick: true, breaking: 'No', impact: 'Readability', step: 'no-effect',
    today: (n) => `${count(n, 'place')} with rules that do nothing, such as "minLength": 0.`,
    change: 'Remove them.', why: 'They look like checks but are not.' },
  'single-choice': { priority: 'Low', proven: true, quick: true, breaking: 'No', impact: 'Readability', step: 'unwrap',
    today: (n) => `${count(n, 'allOf, anyOf or oneOf').replace(/s$/, '')} with only one schema in ${n === 1 ? 'it' : 'them'}.`,
    change: 'Use that schema directly.', why: 'There is nothing to choose from.' },
  'unused': { priority: 'Low', proven: false, quick: true, breaking: 'Potentially', impact: 'Size', step: 'unused',
    today: (n, d) => `${count(n, 'definition')} not used in this schema: ${some(d)}.`,
    change: 'Remove them if no other file uses them.', why: 'They have to be read and kept up to date for nothing.' },
  'no-draft': { priority: 'Medium', proven: true, quick: true, breaking: 'No', impact: 'Compatibility', step: 'schema-uri',
    today: () => 'There is no $schema.',
    change: 'Add $schema with the draft the schema is written for.', why: 'Tools have to guess which rules apply.' },
  'old-draft': { priority: 'Medium', proven: true, quick: false, breaking: 'Potentially', impact: 'Compatibility',
    today: (_, d) => `The schema is written for ${d[0]}.`,
    change: 'Move to a newer draft with Tools › Migrate to another draft.', why: 'Tools are dropping support for the oldest drafts.' },
  'no-id': { priority: 'Low', proven: true, quick: true, breaking: 'Potentially', impact: 'Versioning',
    today: () => 'There is no $id.',
    change: 'Add an $id, with the version in it if several versions are in use.', why: 'Other schemas cannot refer to it by name, and a copy does not show which version it is.' },
  'no-limit': { priority: 'Low', proven: false, quick: false, breaking: 'Yes', impact: 'Validation',
    today: (n) => `${count(n, 'text or list').replace(/texts or list$|text or lists$/, 'texts and lists')} without an upper limit.`,
    change: 'Add "maxLength", "pattern", "enum" or "maxItems" where you know the limit.', why: 'Data of any length passes.' },
  'format-hint': { priority: 'Low', proven: false, quick: true, breaking: 'Yes', impact: 'Validation',
    today: (n, d) => `${count(n, 'text')} named like an email, address or date but without "format": ${some(d)}.`,
    change: 'Add the matching "format".', why: 'Any text is accepted.' },
  'deep': { priority: 'Low', proven: false, quick: false, breaking: 'No', impact: 'Readability',
    today: (n, d) => `Schemas are nested up to ${d[0]} levels deep, in ${count(n, 'place')}.`,
    change: 'Move the main parts into named definitions.', why: 'Deep nesting is hard to read. It does not by itself make checking slower.' },
  'few-descriptions': { priority: 'Low', proven: false, quick: false, breaking: 'No', impact: 'Readability',
    today: (_, d) => `${d[0]} have a title or description.`,
    change: 'Describe the ones whose name does not say enough.', why: 'Descriptions are shown in editors and in this app.' },
  'mixed-names': { priority: 'Low', proven: false, quick: false, breaking: 'Yes', impact: 'Maintainability',
    today: (_, d) => `Property names are written in different styles: ${d.join(', ')}.`,
    change: 'Choose one style for new properties. Renaming the old ones breaks existing data.', why: 'With one style, names are easier to guess and to spell.' },
} satisfies Record<string, Rule>;

type RuleId = keyof typeof RULES;

// ── Measuring ──────────────────────────────────────────────
export function measure(schema: unknown, draft: Draft): Metrics {

  const m: Metrics = { size: JSON.stringify(schema).length, lines: pretty(schema).split('\n').length, schemas: 0, definitions: 0, refs: findRefs(schema).length, depth: 0, choices: 0, conditions: 0 };

  eachSchema(schema, draft, (s, at) => {

    m.schemas++; m.depth = Math.max(m.depth, at.depth);

    if (['$defs', 'definitions'].includes(String(at.path[at.path.length - 2]))) {

      m.definitions++;

    }

    if (isObj(s)) {

      m.choices += [...COMBINATORS, 'not'].filter((k) => k in s).length;
      m.conditions += 'if' in s ? 1 : 0;

    }

  });

  return m;

}

// ── Looking for problems ───────────────────────────────────
type Add = (id: RuleId, path: Seg[], detail?: string) => void;

const fits = (v: unknown, types: string[]) => !types.length || types.includes(jsonType(v)) || (typeof v === 'number' && types.includes('number'));

// The checks of a single schema object.
function checkObject(s: Obj, { path, branch, required, depth }: Place, draft: Draft, add: Add): void {

  // typesOf() also works a type out from other keywords; here only what is written counts.
  const types = 'type' in s ? typesOf(s) : [];
  const props = isObj(s.properties) ? s.properties : undefined;

  for (const key of Object.keys(s)) {

    const kw = getKeyword(key), meant = kw ? undefined : PLAIN_KEYWORDS.get(plainName(key));

    if (meant && !key.startsWith('x-')) {

      add('misspelt', [...path, key], `${key} (${meant})`);

    }

    const on = kw && key !== 'format' ? WORKS_ON[kw.category] : undefined;

    if (on && types.length && !types.some((t) => on.includes(t))) {

      add('wrong-type-rule', [...path, key], `${key} on ${types.join(' or ')}`);

    }

  }

  for (const [low, high] of LIMITS) {

    if (typeof s[low] === 'number' && typeof s[high] === 'number' && s[low] > s[high]) {

      add('impossible-limits', [...path, low]);

    }

  }

  for (const v of [...(Array.isArray(s.enum) ? s.enum : []), ...('const' in s ? [s.const] : [])]) {

    if (!fits(v, types)) {

      add('wrong-values', path);

    }

  }

  if (typeof s.pattern === 'string' && /\((?:\?:)?(?:\[[^\]]*\]|\\?.)[+*]\)[+*{]/.test(s.pattern)) {

    add('slow-pattern', [...path, 'pattern']);

  }

  if (('then' in s || 'else' in s) && !('if' in s)) {

    add('no-if', path);

  }

  const own = Array.isArray(s.required) ? s.required as string[] : [];

  if (isObj(s.if) && isObj(s.if.properties)) {

    const sure = [...required, ...own, ...(Array.isArray(s.if.required) ? s.if.required as string[] : [])];

    if (Object.keys(s.if.properties).some((k) => !sure.includes(k))) {

      add('loose-if', [...path, 'if']);

    }

  }

  if (Array.isArray(s.oneOf) && s.oneOf.length >= MANY_CHOICES) {

    add('many-choices', [...path, 'oneOf']);

  }

  if (s.uniqueItems === true && isObj(s.items) && typesOf(s.items).includes('object')) {

    add('unique-objects', [...path, 'uniqueItems']);

  }

  if (depth === DEEP) {

    add('deep', path);

  }

  // Inside allOf, if and so on a schema is only part of the rules, so gaps in it say nothing.
  if (branch) {

    return;

  }

  const combined = [...COMBINATORS, 'if', '$ref', '$dynamicRef', '$recursiveRef'].some((k) => k in s);

  if (props) {

    for (const k of own) {

      if (!(k in props) && !combined && !s.patternProperties && !isObj(s.additionalProperties)) {

        add('undeclared-required', [...path, 'required'], k);

      }

    }

    if (!('additionalProperties' in s) && !('unevaluatedProperties' in s)) {

      add('open-object', path);

    }

  }

  const fixed = 'enum' in s || 'const' in s || combined;

  if (!fixed && types.includes('array') && !('items' in s) && !('prefixItems' in s) && !('contains' in s)) {

    add('any-items', path);

  }

  if (!fixed && ((types.includes('string') && !('maxLength' in s) && !('pattern' in s) && !('format' in s)) || (types.includes('array') && !('maxItems' in s)))) {

    add('no-limit', path);

  }

  const name = String(path[path.length - 1]);

  if (!fixed && path[path.length - 2] === 'properties' && types.includes('string') && !('format' in s) && !('pattern' in s) && NAME_FORMAT.test(name)) {

    add('format-hint', path, name);

  }

  if (draft && path[path.length - 2] === 'properties' && Object.keys(s).every((k) => ANNOTATIONS.includes(k) || k.startsWith('x-'))) {

    add('any-value', path);

  }

}

const styleOf = (n: string) => (/^[a-z][a-z0-9]*$/.test(n) || /^[A-Z]+$/.test(n) ? '' : /^[a-z0-9]+(_[a-z0-9]+)+$/.test(n) ? 'snake_case' : /^[a-z][a-zA-Z0-9]*$/.test(n) ? 'camelCase'
  : /^[A-Z][a-zA-Z0-9]*$/.test(n) ? 'PascalCase' : /^[a-z0-9]+(-[a-z0-9]+)+$/.test(n) ? 'kebab-case' : '');

function findAll(schema: unknown, draft: Draft, steps: Map<StepId, { paths: Seg[][] }>): Finding[] {

  const hits = new Map<RuleId, { places: Seg[][]; total: number; detail: string[] }>();

  const add: Add = (id, path, detail) => {

    const h = hits.get(id) ?? { places: [], total: 0, detail: [] };
    hits.set(id, h); h.total++;

    if (h.places.length < MAX_PLACES) {

      h.places.push(path);

    }

    if (detail) {

      h.detail.push(detail);

    }

  };

  const names = new Set<string>();
  let props = 0, described = 0;

  eachSchema(schema, draft, (s, at) => {

    if (isObj(s)) {

      checkObject(s, at, draft, add);

    }

    if (at.path[at.path.length - 2] === 'properties' && !at.branch) {

      names.add(String(at.path[at.path.length - 1])); props++;
      described += isObj(s) && (s.title || s.description) ? 1 : 0;

      if (s === true) {

        add('any-value', at.path);

      }

    }

  });

  for (const { ref, path } of findRefs(schema)) {

    // Anchors and names below another $id are left to the validator.
    if ((ref === '#' || ref.startsWith('#/')) && resolveLocalRef(schema, ref) === undefined) {

      add('broken-ref', path, ref);

    }

  }

  if (isObj(schema)) {

    const old = olderDraft(schema);

    if (!('$schema' in schema)) {

      add('no-draft', []);

    } else if (old) {

      add('old-draft', ['$schema'], old);

    } else if (!isKnownDraft(schema.$schema)) {

      add('unknown-draft', ['$schema'], String(schema.$schema));

    }

    if (typeof schema.$id !== 'string') {

      add('no-id', []);

    }

  }

  const fromSteps: [StepId, RuleId][] = [['share', 'repeated'], ['no-effect', 'no-effect'], ['unwrap', 'single-choice'], ['unused', 'unused']];

  for (const [step, rule] of fromSteps) {

    steps.get(step)?.paths.forEach((p) => add(rule, p, String(p[p.length - 1] ?? '')));

  }

  if (props > 4 && described / props < FEW_DESCRIBED) {

    add('few-descriptions', [], `${described} of ${props} properties`);

  }

  const styles = new Map<string, number>();

  for (const n of names) {

    const style = styleOf(n);

    if (style) {

      styles.set(style, (styles.get(style) ?? 0) + 1);

    }

  }

  const styled = [...styles.values()].reduce((a, b) => a + b, 0);
  const common = [...styles].filter(([, n]) => n / styled >= MIXED_NAMES).sort((a, b) => b[1] - a[1]);

  if (common.length > 1) {

    common.forEach(([style, n]) => add('mixed-names', [], `${style} (${n})`));

  }

  const depth = hits.get('deep');

  if (depth) {

    depth.detail = [String(measure(schema, draft).depth)];

  }

  return [...hits].map(([id, h]): Finding => ({ ...RULES[id] as Rule, id, places: h.places.filter((p) => p.length), total: h.total, today: (RULES[id] as Rule).today(h.total, h.detail) }))
    .sort((a, b) => ORDER.indexOf(a.priority) - ORDER.indexOf(b.priority) || Number(b.proven) - Number(a.proven));

}

// ── Describing the schema ──────────────────────────────────
function describePurpose(schema: unknown): string {

  if (!isObj(schema)) {

    return 'The schema is a single true or false, so it accepts everything or nothing.';

  }

  const about = [schema.title, schema.description].filter((x) => typeof x === 'string' && x).join(': ');
  const names = Object.keys(isObj(schema.properties) ? schema.properties : {});
  const types = typesOf(schema).join(' or ');
  return `${about ? `${about.replace(/[.\s]+$/, '')}. ` : ''}It describes ${types ? `${/^[aeiou]/.test(types) ? 'an' : 'a'} ${types}` : 'a value of any type'}`
    + `${names.length ? ` with ${names.length === 1 ? '1 property' : `${names.length} properties`}: ${names.slice(0, 8).join(', ')}${names.length > 8 ? ' and more' : ''}` : ''}.`;

}

function goodPoints(schema: unknown, m: Metrics, ids: Set<string>, draft: Draft): string[] {

  const has = (...list: RuleId[]) => list.some((id) => ids.has(id));
  let objects = 0, withRequired = 0, checked = 0;

  eachSchema(schema, draft, (s, at) => {

    if (isObj(s) && isObj(s.properties) && !at.branch) {

      objects++; withRequired += Array.isArray(s.required) && s.required.length ? 1 : 0;

    }

    if (isObj(s) && ['enum', 'const', 'pattern', 'format', 'minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'minItems', 'maxItems'].some((k) => k in s)) {

      checked++;

    }

  });

  return [
    !has('unknown-draft', 'no-draft', 'old-draft') && isObj(schema) && 'It says which draft it is written for.',
    m.refs > 0 && !has('broken-ref') && 'Every $ref inside the schema leads somewhere.',
    m.refs > 0 && !has('repeated') && 'Shared parts are used through $ref, and nothing sizeable is repeated.',
    objects > 0 && !has('open-object') && 'Objects say what to do with properties that are not described.',
    objects > 0 && withRequired / objects >= 0.5 && `${withRequired} of ${objects} objects say which properties are required.`,
    checked > 0 && `${count(checked, 'place')} check${checked === 1 ? 's' : ''} more than the type, with lists of values, patterns, formats or limits.`,
    !has('impossible-limits', 'wrong-values', 'wrong-type-rule', 'misspelt') && 'No rules were found that contradict each other or are ignored.',
    !has('many-choices', 'slow-pattern', 'unique-objects') && 'No rules were found that are known to be slow.',
  ].filter((x) => typeof x === 'string');

}

function questionsFor(schema: unknown, ids: Set<string>, made: number): string[] {

  const ask = (id: RuleId, q: string) => ids.has(id) && q;
  return [
    ask('unknown-draft', `Which draft is meant by ${isObj(schema) ? String(schema.$schema) : ''}?`),
    ask('open-object', 'Should properties the schema does not describe be refused, or are they left open on purpose?'),
    ask('loose-if', 'Should the "then" rules apply when the property tested by "if" is missing?'),
    ask('undeclared-required', 'Are the required properties without a description spelt correctly?'),
    ask('misspelt', 'Were the ignored keywords meant as rules, or as notes?'),
    ask('no-limit', 'What are the longest texts and lists to accept?'),
    ask('unused', 'Do other files use the definitions that this schema does not?'),
    ask('no-id', 'What address should the schema be known by, and how are its versions named?'),
    made > 0 && 'Do other files have a $ref to a part inside this schema? Its place is the same, but what is inside it may have moved to a definition.',
    made > 0 && 'Do the new definitions have the names you want? They are taken from the properties that use them. The Design view can rename them, with every $ref.',
  ].filter((x) => typeof x === 'string');

}

// ── Review ─────────────────────────────────────────────────
//
// @param chosen - the steps to use for the optimised schema
//
export function reviewSchema(schema: unknown, draft: Draft, chosen: StepId[] = DEFAULT_STEPS): Review {

  const results = new Map(STEPS.map((s) => [s.id, runStep(s.id, schema, draft)]));
  const findings = findAll(schema, draft, results);
  const ids = new Set(findings.map((f) => f.id));
  const steps = STEPS.map((s) => ({ id: s.id, count: results.get(s.id)!.paths.length, made: results.get(s.id)!.made, on: chosen.includes(s.id) })).filter((s) => s.count);
  const on = steps.filter((s) => s.on).map((s) => s.id);
  const value = optimise(schema, draft, on);
  // Sharing is proven on its own, against the schema just before it.
  const unshared = optimise(schema, draft, on.filter((id) => ['no-effect', 'unwrap'].includes(id)));
  const proven = on.includes('share') ? sameWhenExpanded(unshared, runStep('share', unshared, draft).value) : null;
  const text = pretty(value), changed = text !== pretty(schema);
  const before = measure(schema, draft), after = measure(value, draft);
  const lost = findings.reduce((n, f) => n + COST[f.priority], 0);
  const score = Math.max(1, Math.round((10 - lost) * 10) / 10);
  const per = ORDER.map((p) => ({ p, n: findings.filter((f) => f.priority === p).length })).filter((x) => x.n);
  const made = steps.filter((s) => s.on).reduce((n, s) => n + s.made.length, 0);
  const smaller = Math.round((1 - after.size / before.size) * 100);

  const verdict = !findings.length ? 'No problems were found. The schema can stay as it is.'
    : findings.some((f) => f.priority === 'Critical') ? 'The schema cannot be used until the critical finding is solved.'
      : findings.some((f) => f.priority === 'High') ? 'The schema has problems to solve before a release.'
        : findings.some((f) => f.priority === 'Medium') ? 'The schema is usable, with room for improvement.' : 'The schema is in good shape. What is left is optional.';

  return {
    draft, purpose: describePurpose(schema), score, findings, steps, text, changed, proven, before, after,
    summary: `${verdict}${changed ? ` The changes chosen below make it ${smaller > 0 ? `${smaller}% smaller` : smaller < 0 ? `${-smaller}% larger` : 'about the same size'}${made ? `, with ${count(made, 'new definition')}` : ''}.`
      : findings.length ? ' None of the changes chosen below alter it.' : ''}`,
    scoreWhy: `Starts at 10. Each finding takes off: critical ${COST.Critical}, high ${COST.High}, medium ${COST.Medium}, low ${COST.Low}.${per.length ? ` Found: ${per.map((x) => `${x.n} ${x.p.toLowerCase()}`).join(', ')}.` : ''}`,
    good: goodPoints(schema, before, ids, draft),
    structure: [
      `${draftLabel(draft)} rules are used for this review.`,
      `${count(before.schemas, 'schema')} in ${count(before.lines, 'line')}, up to ${count(before.depth, 'level')} deep.`,
      `${count(before.definitions, 'definition')}, used by ${count(before.refs, '$ref')}.`,
      `${count(before.choices, 'combination')} (allOf, anyOf, oneOf, not) and ${count(before.conditions, 'condition')} (if).`,
    ],
    questions: questionsFor(schema, ids, made),
  };

}
