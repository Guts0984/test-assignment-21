import { spawnSync } from 'node:child_process';

const [command] = process.argv.slice(2);
const result = spawnSync('pnpm', ['--filter', '@app/db', 'run', command], { stdio: 'inherit' });
process.exit(result.status ?? 1);
