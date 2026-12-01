// The throwaway stack of the cross-stack and e2e suites: its own project, ports and network,
// so the demo stack and its data are never touched.
import { spawnSync } from 'node:child_process';
import { testStack } from './test-stack.mjs';

const [command = 'up'] = process.argv.slice(2);
const actions = {
  up: ['up', '--detach', '--build', '--wait'],
  down: ['down', '--volumes', '--remove-orphans'],
  logs: ['logs', '--tail', '80'],
};
const action = actions[command];
if (!action) {
  console.error(`usage: node scripts/stack.mjs ${Object.keys(actions).join('|')}`);
  process.exit(2);
}
const result = spawnSync('docker', ['compose', ...testStack.composeArgs, ...action], {
  stdio: 'inherit',
  env: { ...process.env, ...testStack.env },
});
process.exit(result.status ?? 1);
