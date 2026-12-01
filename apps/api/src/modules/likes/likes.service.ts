import type { Db } from '@app/db';
import type { LikeState } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Env } from '../../config/env.schema';
import { DB, ENV } from '../../infra/tokens';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { createBatcher } from './domain/batcher';
import { applyLikes, type LikeOp } from './repo/likes.repo';

const BATCH_MAX = 500;

@Injectable()
export class LikesService {
  private readonly submit;

  constructor(
    @Inject(DB) db: Db,
    @Inject(ENV) env: Env,
    private readonly realtime: RealtimeGateway,
  ) {
    this.submit = createBatcher<LikeOp, LikeState | undefined>({
      run: (batch) => applyLikes(db, batch),
      keyOf: (op) => `${op.userId}:${op.postId}`,
      max: BATCH_MAX,
      windowMs: env.LIKE_BATCH_MS,
    });
  }

  /** Resolves after the batch that carries this like has committed. */
  async set(viewer: number, postId: string, liked: boolean) {
    const state = await this.submit({ userId: viewer, postId, liked });
    // The same person's other tabs show the same heart and number.
    if (state) this.realtime.toUser(viewer, 'like.changed', { postId, ...state });
    return state;
  }
}
