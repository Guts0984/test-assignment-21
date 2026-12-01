import { existsSync } from 'node:fs';

const required = ['apps/api', 'apps/worker', 'apps/web', 'packages/shared'];
const missing = required.filter((dir) => !existsSync(`${dir}/package.json`));
if (missing.length > 0) {
  console.error(`Missing workspaces: ${missing.join(', ')}`);
  process.exit(1);
}
console.log('layout: ok');
