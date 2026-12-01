import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import type { BenchEnv } from './config/env';
import { assertBenchProject } from './guard';
import type { CpuPlan } from './topology';

const run = promisify(execFile);
const PORTS = { postgres: 54431, redis: 63901, minio: 9300 } as const;

export const createStack = (env: BenchEnv, cpus: CpuPlan) => {
  const project = assertBenchProject(env.BENCH_PROJECT);
  const environment = {
    ...process.env,
    COMPOSE_PROJECT_NAME: project,
    NGINX_PORT: String(env.BENCH_PORT),
    PUBLIC_ORIGIN: `http://127.0.0.1:${env.BENCH_PORT}`,
    POSTGRES_HOST_PORT: String(PORTS.postgres),
    REDIS_HOST_PORT: String(PORTS.redis),
    MINIO_HOST_PORT: String(PORTS.minio),
    EDGE_SUBNET: '172.31.252.0/24',
    BACKEND_SUBNET: '172.31.247.0/24',
    BENCH_CPUSET: cpus.stack,
    SEED_ENABLED: 'false',
  };

  const docker = async (...args: string[]) =>
    (await run('docker', args, { maxBuffer: 20_000_000 })).stdout;

  const compose = (...args: string[]) =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(
        'docker',
        [
          'compose',
          '-p',
          project,
          '-f',
          'docker-compose.yml',
          '-f',
          'docker-compose.bench.yml',
          ...args,
        ],
        { env: environment, stdio: ['ignore', 'ignore', 'pipe'] },
      );
      let errors = '';
      child.stderr.on('data', (chunk: Buffer) => {
        errors = (errors + chunk.toString()).slice(-4000);
      });
      child.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`docker compose ${args.join(' ')} failed:\n${errors}`));
      });
    });

  const containers = async (service: string): Promise<string[]> =>
    (
      await docker(
        'ps',
        '--all',
        '--filter',
        `label=com.docker.compose.project=${project}`,
        '--filter',
        `label=com.docker.compose.service=${service}`,
        '--format',
        '{{.Names}}',
      )
    )
      .split('\n')
      .filter(Boolean)
      .sort();

  const one = async (service: string): Promise<string> => {
    const [name] = await containers(service);
    if (!name) throw new Error(`no ${service} container`);
    return name;
  };

  return {
    ports: PORTS,
    docker,
    containers,
    one,
    up: () => compose('up', '--detach', '--build', '--wait'),
    down: () => compose('down', '--volumes', '--remove-orphans'),
  } as const;
};

export type Stack = ReturnType<typeof createStack>;
