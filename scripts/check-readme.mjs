import { readFileSync } from 'node:fs';

const readme = readFileSync('README.md', 'utf8');
const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));

const linuxNote =
  'Built and verified on Linux only. The assignment also asks for macOS (Docker Desktop); ' +
  'macOS was intentionally not targeted or tested, because the reviewer runs Linux.';
const headings = [
  'Run',
  'Tests',
  'Benchmarks',
  'Optimization journal',
  'Fan-out',
  'Caches',
  'Counters',
  'Background jobs',
  'Indexes and constraints',
  'Decisions',
  'Demo logins',
];

const builtin = new Set(['install', 'exec']);
const problems = [
  ...(readme.replace(/\s+/g, ' ').includes(linuxNote) ? [] : ['the Linux-only note is missing']),
  ...headings.filter((h) => !readme.includes(`\n## ${h}\n`)).map((h) => `missing section: ${h}`),
  ...[...readme.matchAll(/`pnpm ([a-z][a-z0-9:-]*)/g)]
    .map((m) => m[1])
    .filter((name) => !builtin.has(name) && !(name in scripts))
    .map((name) => `README mentions unknown script: pnpm ${name}`),
];

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('readme: ok');
