import type { Db } from '@app/db';
import type { ExportInfo } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Env } from '../../config/env.schema';
import type { Jobs } from '../../infra/jobs';
import { DB, ENV, JOBS } from '../../infra/tokens';
import { downloadUrl, linkValid } from './domain/link';
import { ownExport, ownExports, requestExport, type ExportRow } from './repo/exports.repo';

@Injectable()
export class ExportsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(JOBS) private readonly jobs: Jobs,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private describe(owner: number, row: ExportRow): ExportInfo {
    const now = Date.now();
    const alive = row.status === 'ready' && (row.expiresAt?.getTime() ?? 0) > now;
    return {
      id: row.id,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt?.toISOString() ?? null,
      sizeBytes: row.sizeBytes,
      downloadUrl: alive
        ? downloadUrl(
            this.env.EXPORT_LINK_SECRET,
            row.id,
            owner,
            Math.floor(now / 1000) + this.env.EXPORT_LINK_TTL_SEC,
          )
        : null,
    };
  }

  async request(owner: number) {
    const row = await requestExport(this.jobs, owner);
    return row ? this.describe(owner, row) : undefined;
  }

  async list(owner: number) {
    const found = await ownExports(this.db, owner);
    return { items: found.map((row) => this.describe(owner, row)) };
  }

  /** The object to send, if the link is genuine, fresh and the caller owns the export. */
  async open(owner: number, exportId: string, expires: number, signature: string) {
    const valid = linkValid(
      this.env.EXPORT_LINK_SECRET,
      { exportId, owner, expires, signature },
      Math.floor(Date.now() / 1000),
    );
    if (!valid) return undefined;
    const row = await ownExport(this.db, owner, exportId);
    const alive = row?.status === 'ready' && (row.expiresAt?.getTime() ?? 0) > Date.now();
    return alive ? (row.objectKey ?? undefined) : undefined;
  }
}
