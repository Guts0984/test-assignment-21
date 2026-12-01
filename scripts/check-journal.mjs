// Every figure in the README journal must be the one in the results file it names, and every
// results file of an optimization must appear in the journal.
import { readdirSync, readFileSync } from 'node:fs';
import { rows } from './journal-table.mjs';

const readme = readFileSync('README.md', 'utf8');
const squeeze = (line) => line.replace(/\s*\|\s*/g, '|').trim();
const lines = new Set(readme.split('\n').map(squeeze));

const markers = [
  ...readme.matchAll(/<!-- journal: before=(\S+) after=(\S+) processes=([\d,]+) -->/g),
];
const problems = [];
if (markers.length === 0) problems.push('the README has no journal tables');
for (const [, before, after, processes] of markers) {
  for (const row of rows(before, after, processes.split(',').map(Number))) {
    if (!lines.has(squeeze(row))) problems.push(`${after}: README lacks or differs: ${row}`);
  }
}
const shown = new Set(markers.flatMap(([, before, after]) => [before, after]));
for (const file of readdirSync('bench/results')) {
  const label = file.replace(/\.json$/, '');
  if (/^(baseline|o\d+.*|final)$/.test(label) && !shown.has(label)) {
    problems.push(`bench/results/${file} is not in the journal`);
  }
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`journal: ok (${markers.length} tables)`);
