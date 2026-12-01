import { rows, type Db, type Queryable } from '@app/db';
import type { Jobs } from '../../../infra/jobs';

export type ExportRow = {
  id: string;
  status: 'pending' | 'running' | 'ready' | 'failed';
  createdAt: Date;
  expiresAt: Date | null;
  sizeBytes: number | null;
  objectKey: string | null;
};

const COLUMNS = `id, status, created_at AS "createdAt", expires_at AS "expiresAt",
  size_bytes::float AS "sizeBytes", object_key AS "objectKey"`;

const list = (db: Queryable, where: string, params: unknown[]) =>
  rows<ExportRow>(
    db,
    `SELECT ${COLUMNS} FROM exports WHERE ${where} ORDER BY created_at DESC LIMIT 5`,
    params,
  );

export const ownExports = (db: Db, owner: number) => list(db.pool, 'user_id = $1', [owner]);

export const ownExport = async (db: Db, owner: number, id: string) =>
  (await list(db.pool, 'user_id = $1 AND id = $2', [owner, id]))[0];

/** One active export per person: asking again returns the one already on its way. */
export const requestExport = (jobs: Jobs, owner: number): Promise<ExportRow | undefined> =>
  jobs.transaction(async (tx, emit) => {
    const [created] = await rows<ExportRow>(
      tx,
      `INSERT INTO exports (user_id) VALUES ($1)
       ON CONFLICT (user_id) WHERE status IN ('pending', 'running') DO NOTHING
       RETURNING ${COLUMNS}`,
      [owner],
    );
    if (created) {
      await emit('export', { exportId: created.id }, created.id);
      return created;
    }
    return (await list(tx, `user_id = $1 AND status IN ('pending', 'running')`, [owner]))[0];
  });
