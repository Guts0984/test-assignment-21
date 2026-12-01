// Renders the journal's tables from the results files, so README figures are never typed by
// hand. usage: node scripts/journal-table.mjs <before-label|-> <after-label> <processes>
import { readFileSync } from 'node:fs';

/** The figures beyond p50/p95 that decide each process. */
const KEY_FIGURES = {
  1: ['paced requests', 'no think time pages per second'],
  2: ['posts repeated across pages', 'pages 46-50 p95 ms'],
  3: ['ordinary max ms', '50k author slowest ms', 'followers lacking a post'],
  4: ['kill -9 of an api copy p95 ms', 'steady failed', 'counter exact after ms'],
  5: [
    'people in the group',
    'smallest gap between messages ms',
    'jobs finished after last like ms',
  ],
  6: ['expected person missing', 'search failed'],
  7: ['slowest ready ms', 'worker peak MB', 'failed'],
  8: ['feed p95 growth %', 'worker peak MB', 'export p50 ms'],
  9: [
    'failed or wrong answers in the whole run',
    'feed recovered p95 ms',
    'likes recovered p95 ms',
  ],
  10: [
    'Lighthouse performance (median of 3)',
    'feed JS gzip KB',
    'most DOM nodes',
    'requests caused by Back',
  ],
};

export const loadResults = (label) =>
  JSON.parse(readFileSync(`bench/results/${label}.json`, 'utf8')).results;

const ms = (value) => (value === null || value === undefined ? '—' : `${value.toFixed(1)}`);

const cells = (result) => {
  if (!result) return ['—', '—', '—'];
  return [ms(result.p50), ms(result.p95), result.pass ? 'PASS' : 'FAIL'];
};

export const rows = (before, after, processes) =>
  processes.flatMap((id) => {
    const find = (label) =>
      label === '-' ? undefined : loadResults(label).find((r) => r.id === String(id));
    const [old, now] = [find(before), find(after)];
    const figure = (result, name) => result?.details[name] ?? '—';
    return [
      `| ${id} | p50 / p95 ms, result | ${cells(old).join(' / ')} | ${cells(now).join(' / ')} |`,
      ...KEY_FIGURES[id].map(
        (name) => `| ${id} | ${name} | ${figure(old, name)} | ${figure(now, name)} |`,
      ),
    ];
  });

export const render = (before, after, processes) =>
  [
    `<!-- journal: before=${before} after=${after} processes=${processes.join(',')} -->`,
    '',
    '| # | Figure | Before | After |',
    '| --- | --- | --- | --- |',
    ...rows(before, after, processes),
  ].join('\n');

if (import.meta.filename === process.argv[1]) {
  const [before, after, processes] = process.argv.slice(2);
  console.log(render(before, after, processes.split(',').map(Number)));
}
