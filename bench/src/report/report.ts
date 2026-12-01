export type Result = {
  readonly id: string;
  readonly name: string;
  /** Milliseconds, or `null` where the process has no latency to report. */
  readonly p50: number | null;
  readonly p95: number | null;
  readonly budget: string;
  readonly pass: boolean;
  /** Every measured figure and every condition, for the journal. */
  readonly details: Readonly<Record<string, number | string | boolean>>;
};

const ms = (value: number | null) => (value === null ? '—' : `${value.toFixed(1)} ms`);

export const table = (results: readonly Result[]): string =>
  [
    '| # | Process | p50 | p95 | Budget | Result |',
    '| --- | --- | --- | --- | --- | --- |',
    ...results.map(
      (r) =>
        `| ${r.id} | ${r.name} | ${ms(r.p50)} | ${ms(r.p95)} | ${r.budget} | ${r.pass ? 'PASS' : 'FAIL'} |`,
    ),
  ].join('\n');

/** Non-zero as soon as one budget is missed, and also when nothing was measured. */
export const exitCode = (results: readonly Result[]): number =>
  results.length > 0 && results.every((r) => r.pass) ? 0 : 1;
