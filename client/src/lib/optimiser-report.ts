// ----------------------------------------------------------------------------------
//  Name:    optimiser-report.ts
//  Author:  Mark Casey
//
//  Purpose: The texts of the Schema Optimiser that its window and its Markdown report share.
//
//  Exported API:
//   • SECTIONS                     → constant
//   • comparisonRows()             → [string, string, string, string][]
//   • performanceNote()            → string
//   • testNote()                   → string
//   • ADVICE                       → constant
//   • toMarkdown()                 → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Finding, Review } from './optimiser';
import type { OptimiserCheck } from './optimiser-check';
import { STEPS } from './optimiser-steps';
import { encodePointer } from './json-paths';
import { count } from './text';

// ── Constants ──────────────────────────────────────────────
export const SECTIONS = [
  ['summary', 'Summary'], ['score', 'Quality score'], ['findings', 'Key findings'], ['advice', 'Recommendations'], ['changes', 'Proposed changes'],
  ['schema', 'Optimised schema'], ['comparison', 'Comparison'], ['tests', 'Tests'], ['questions', 'Open questions'],
] as const;

export const ADVICE = [
  'Keep one real file that must pass, and one for each mistake that must be refused, beside the schema.',
  'For each limit, test the limit itself and one below or above it.',
  'For each "if", test data that matches it, data that does not, and data without the property.',
  'Before a release, check the files that passed the last version against the new one.',
];

// Below this, in ms, or closer together than this, times say nothing.
const TOO_SHORT = 1;
const SAME_TIME = 0.15;

// ── Texts ──────────────────────────────────────────────────
const ms = (n: number) => (n < TOO_SHORT ? 'under 1 ms' : n < 10 ? `${n.toFixed(1)} ms` : `${Math.round(n)} ms`);

function difference(a: number, b: number): string {

  return a === b ? 'same' : !a ? `+${b}` : `${b > a ? '+' : '−'}${Math.abs(Math.round((b / a - 1) * 100))}%`;

}

function timeDifference([a, b]: [number, number]): string {

  return a < TOO_SHORT || b < TOO_SHORT ? 'too short to compare' : Math.abs(b / a - 1) < SAME_TIME ? 'no clear difference' : difference(a, b);

}

// Rows of: what, original, optimised, difference.
export function comparisonRows({ before: a, after: b }: Review, check: OptimiserCheck | null): [string, string, string, string][] {

  const row = (what: string, x: number, y: number): [string, string, string, string] => [what, x.toLocaleString('en-GB'), y.toLocaleString('en-GB'), difference(x, y)];
  const rows = [
    row('Size (characters, without spaces)', a.size, b.size), row('Lines', a.lines, b.lines), row('Schemas to maintain', a.schemas, b.schemas), row('Definitions', a.definitions, b.definitions),
    row('Uses of $ref', a.refs, b.refs), row('Nesting depth', a.depth, b.depth), row('Combinations (allOf, anyOf, oneOf, not)', a.choices, b.choices), row('Conditions (if)', a.conditions, b.conditions),
  ];

  if (check?.status === 'done') {

    const { prepare, check: checks, cases } = check.timing;
    rows.push(['Time to prepare the schema', ms(prepare[0]), ms(prepare[1]), timeDifference(prepare)], [`Time to check ${count(cases, 'test case')}`, ms(checks[0]), ms(checks[1]), timeDifference(checks)]);

  }

  return rows;

}

export const performanceNote = 'Times were measured just now on this computer, with the validator this app uses. They vary from run to run, and other validators can differ. Sharing parts mainly makes a schema easier to maintain; it does not reduce how much of the data is checked.';

export function testNote(review: Review, check: OptimiserCheck): string {

  if (check.status === 'failed') {

    return check.reason;

  }

  const n = count(check.tested, 'test case');

  if (!check.same || review.proven === false) {

    return check.differs.length ? `The two schemas do not agree on ${check.differs.length} of ${n}: ${check.differs.slice(0, 3).join('; ')}. The optimised schema cannot be used. Turn off a change to find the cause.`
      : 'A shared part is not the same as what it replaces. The optimised schema cannot be used. Turn off “Share repeated parts”.';

  }

  const valid = check.rows.reduce((sum, r) => sum + r.valid, 0);
  return `Both schemas give the same result, with the same errors, for all ${n}.${review.proven ? ' Every shared part was also compared with what it replaces, and is the same.' : ''}`
    + `${valid ? '' : ' None of these were valid. Open a data file that should pass and run this again for a stronger test.'}`;

}

// ── Markdown ───────────────────────────────────────────────
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const table = (head: string[], rows: string[][]) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n');
const list = (items: string[], none = 'None.') => (items.length ? items.map((x) => `- ${x}`).join('\n') : none);

function findingText(f: Finding): string {

  const places = f.places.slice(0, 10).map((p) => `\`#${encodePointer(p)}\``);
  return `### ${f.today}\n\n${list([`Priority: ${f.priority}. ${f.proven ? 'A certain problem.' : 'A possible improvement.'}`, `Why: ${f.why}`, `Change: ${f.change}`,
    ...(places.length ? [`Where: ${places.join(', ')}${f.total > places.length ? ` and ${f.total - places.length} more` : ''}`] : [])])}`;

}

//
// The whole review as Markdown, in the order of SECTIONS.
//
export function toMarkdown(name: string, review: Review, check: OptimiserCheck | null): string {

  const advice = (quick: boolean) => {

    const rows = review.findings.filter((f) => f.quick === quick);
    return rows.length ? table(['Priority', 'Today', 'Recommended change', 'Why', 'Impact', 'Breaking'], rows.map((f) => [f.priority, f.today, f.change, f.why, f.impact, f.breaking])) : 'None.';

  };

  const body: Record<(typeof SECTIONS)[number][0], string> = {
    summary: `${review.purpose}\n\n${review.summary}`,
    score: `**${review.score} out of 10.** ${review.scoreWhy}`,
    findings: `### What works well\n\n${list(review.good)}\n\n### Structure\n\n${list(review.structure)}\n\n${review.findings.map(findingText).join('\n\n')}`,
    advice: `### Quick wins\n\n${advice(true)}\n\n### Larger improvements\n\n${advice(false)}`,
    changes: list(STEPS.flatMap((s) => {

      const o = review.steps.find((x) => x.id === s.id);
      return o ? [`${o.on ? '**Included**' : 'Not included'}: ${s.label} (${count(o.count, 'place')}). ${s.detail}${o.made.length ? ` New definitions: ${o.made.join(', ')}.` : ''}`] : [];

    }), 'There is nothing to change automatically.'),
    schema: review.changed ? `\`\`\`json\n${review.text}\n\`\`\`` : 'The schema stays as it is.',
    comparison: `${table(['', 'Original', 'Optimised', 'Difference'], comparisonRows(review, check))}\n\n${check?.status === 'done' ? performanceNote : ''}`,
    tests: `${check ? testNote(review, check) : 'Not tested.'}\n\n${check?.status === 'done' ? table(['Kind', 'Cases', 'Accepted by the original', 'Same result', 'Example'],
      check.rows.map((r) => [r.kind, String(r.total), String(r.valid), String(r.same), r.example ? `${r.example.what} (${r.example.valid ? 'accepted' : 'refused'})` : ''])) : ''}\n\n${list(ADVICE)}`,
    questions: list(review.questions),
  };

  return `# Schema review: ${name}\n\n${SECTIONS.map(([id, title], i) => `## ${i + 1}. ${title}\n\n${body[id].trim()}`).join('\n\n')}\n`;

}
