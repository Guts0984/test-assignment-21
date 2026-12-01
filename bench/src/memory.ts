import type { Stack } from './stack';

/** Adds up the resident memory of every process in the container, 20 times a second. */
const SAMPLER = `
peak=0
while [ ! -e /tmp/bench-stop ]; do
  total=0
  for status in /proc/[0-9]*/status; do
    [ "\${status}" = "/proc/$$/status" ] && continue
    while read -r key value _; do
      [ "$key" = "VmRSS:" ] && total=$((total + value))
    done < "$status" 2>/dev/null
  done
  [ "$total" -gt "$peak" ] && peak=$total && echo "$peak" > /tmp/bench-peak
  sleep 0.05
done`;

export type MemoryWatch = { readonly stop: () => Promise<number> };

/** Peak memory of the worker in MB, between this call and `stop`. */
export const watchWorkerMemory = async (stack: Stack): Promise<MemoryWatch> => {
  const worker = await stack.one('worker');
  await stack.docker('exec', worker, 'rm', '-f', '/tmp/bench-stop', '/tmp/bench-peak');
  await stack.docker('exec', '--detach', worker, 'bash', '-c', SAMPLER);
  return {
    stop: async () => {
      await stack.docker('exec', worker, 'touch', '/tmp/bench-stop');
      const sampled = Number(await stack.docker('exec', worker, 'cat', '/tmp/bench-peak'));
      // The kernel's own high-water mark of the main process catches spikes between samples.
      const status = await stack.docker('exec', worker, 'cat', '/proc/1/status');
      const highWater = Number(/VmHWM:\s+(\d+)/.exec(status)?.[1] ?? 0);
      return Math.max(sampled, highWater) / 1024;
    },
  };
};

/** Starts the next measurement from a fresh process, so earlier peaks do not count. */
export const restartWorker = async (stack: Stack): Promise<void> => {
  await stack.docker('restart', await stack.one('worker'));
};
