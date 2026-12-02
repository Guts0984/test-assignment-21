import { readdirSync, readFileSync } from 'node:fs';
import { pause } from './load/drivers';

const ZONES = '/sys/class/thermal';
const THROTTLED = '/sys/devices/system/cpu/cpu0/thermal_throttle/package_throttle_total_time_ms';
const COOL_MILLIDEGREES = 55_000;
const COOL_DOWN_MS = 90_000;

const read = (path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf8').trim();
  } catch {
    return undefined;
  }
};

const packageZone = (): string | undefined => {
  try {
    return readdirSync(ZONES).find((zone) => read(`${ZONES}/${zone}/type`) === 'x86_pkg_temp');
  } catch {
    return undefined;
  }
};

/** How long the CPU has been slowed down by heat so far, or `undefined` where nobody counts. */
export const throttledMs = (): number | undefined => {
  const value = read(THROTTLED);
  return value === undefined ? undefined : Number(value);
};

/** Waits, a while at most, for a CPU that the work before has heated up. */
export const coolDown = async (): Promise<void> => {
  const zone = packageZone();
  if (zone === undefined) return;
  const deadline = Date.now() + COOL_DOWN_MS;
  while (Number(read(`${ZONES}/${zone}/temp`)) > COOL_MILLIDEGREES && Date.now() < deadline) {
    await pause(1_000);
  }
};
