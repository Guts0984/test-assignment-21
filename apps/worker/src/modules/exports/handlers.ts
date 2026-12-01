import { rows } from '@app/db';
import type { JobPayload } from '@app/shared';
import type { Progress } from '../fanout/handlers';
import type { Emit } from '../realtime/emitter';
import { writeArchive, type ArchiveDeps } from './archive';

export type ExportDeps = ArchiveDeps & { readonly emit: Emit; readonly retentionHours: number };

export const exportArchive =
  (deps: ExportDeps) =>
  async ({ exportId }: JobPayload<'export'>, progress: Progress) => {
    const [job] = await rows<{ userId: number }>(
      deps.db.pool,
      `UPDATE exports SET status = 'running'
       WHERE id = $1 AND status IN ('pending', 'running') RETURNING user_id AS "userId"`,
      [exportId],
    );
    if (!job) return;
    const key = `exports/${exportId}.zip`;
    await writeArchive(deps, job.userId, key, () => progress());
    await deps.db.pool.query(
      `UPDATE exports SET status = 'ready', object_key = $2, size_bytes = $3,
         expires_at = clock_timestamp() + make_interval(hours => $4)
       WHERE id = $1`,
      [exportId, key, await deps.storage.size(key), deps.retentionHours],
    );
    deps.emit([job.userId], 'export.updated', { exportId });
  };
