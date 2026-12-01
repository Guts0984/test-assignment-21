import { readFileSync } from 'node:fs';

export type CpuPlan = {
  readonly logical: number;
  /** One thread of each core first, so that the stack gets whole cores when it can. */
  readonly stack: string;
  /** `undefined`: too few CPUs to keep the load generator apart. */
  readonly load: string | undefined;
  readonly note: string;
};

const siblingsKey = (cpu: number): string => {
  try {
    return readFileSync(`/sys/devices/system/cpu/cpu${cpu}/topology/thread_siblings_list`, 'utf8');
  } catch {
    // No topology information: treat every CPU as its own core.
    return String(cpu);
  }
};

export const planCpus = (
  logical: number,
  wanted: number,
  coreOf: (cpu: number) => string = siblingsKey,
): CpuPlan => {
  const all = Array.from({ length: logical }, (_, cpu) => cpu);
  const seen = new Set<string>();
  const first: number[] = [];
  const rest: number[] = [];
  for (const cpu of all) {
    const core = coreOf(cpu);
    (seen.has(core) ? rest : first).push(cpu);
    seen.add(core);
  }
  const ordered = [...first, ...rest];
  const stack = ordered.slice(0, Math.min(wanted, logical));
  const load = ordered.slice(stack.length);
  const shared = load.some((cpu) => stack.some((s) => coreOf(s) === coreOf(cpu)));
  return {
    logical,
    stack: stack.join(','),
    load: load.length > 0 ? load.join(',') : undefined,
    note:
      load.length === 0
        ? 'load generator shares the stack CPUs'
        : shared
          ? 'load generator on separate logical CPUs that share physical cores with the stack'
          : 'load generator on separate physical cores',
  };
};
