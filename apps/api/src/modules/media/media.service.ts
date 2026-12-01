import type { Db, Storage } from '@app/db';
import { err, ok, originalKey } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Jobs } from '../../infra/jobs';
import { DB, JOBS, STORAGE } from '../../infra/tokens';
import { inspectUpload } from './domain/upload';
import { findOwnPhoto, insertPhoto, viewablePhoto } from './repo/photos.repo';

const CONTENT_TYPE = { jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic' } as const;

@Injectable()
export class MediaService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(JOBS) private readonly jobs: Jobs,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  /** The object key is random: nothing the client sends becomes part of it. */
  async upload(
    owner: number,
    purpose: 'post' | 'avatar',
    source: AsyncIterable<Buffer>,
    length: number,
  ) {
    const inspected = await inspectUpload(source);
    if (!inspected.ok) return err(inspected.error);
    const id = randomUUID();
    const { body, kind } = inspected.value;
    await this.storage.put(originalKey(id), body, length, CONTENT_TYPE[kind]);
    try {
      await insertPhoto(this.jobs, owner, id, purpose);
    } catch (error) {
      // No row points at the file, so nothing would ever remove it.
      await this.storage.remove([originalKey(id)]).catch(() => undefined);
      throw error;
    }
    return ok({ id, status: 'processing' as const, errorCode: null });
  }

  status(owner: number, id: string) {
    return findOwnPhoto(this.db, owner, id);
  }

  viewable(viewer: number, id: string) {
    return viewablePhoto(this.db, viewer, id);
  }
}
