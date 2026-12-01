import { describe, expect, it } from 'vitest';
import { planCpus } from './topology';

const hyperthreaded = (cpu: number) => String(cpu % 4);

describe('CPU plan', () => {
  it('gives the stack one thread per core and says that cores are shared', () => {
    const plan = planCpus(8, 4, hyperthreaded);
    expect(plan.stack).toBe('0,1,2,3');
    expect(plan.load).toBe('4,5,6,7');
    expect(plan.note).toContain('share physical cores');
  });

  it('prefers separate cores when there are enough', () => {
    expect(planCpus(8, 4, String).note).toContain('separate physical cores');
  });

  it('shares everything on a small machine', () => {
    expect(planCpus(4, 4, String).load).toBeUndefined();
  });
});
