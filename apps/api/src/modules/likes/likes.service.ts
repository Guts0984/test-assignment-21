import { Inject, Injectable } from '@nestjs/common';
import type { Jobs } from '../../infra/jobs';
import { JOBS } from '../../infra/tokens';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { setLike } from './repo/likes.repo';

@Injectable()
export class LikesService {
  constructor(
    @Inject(JOBS) private readonly jobs: Jobs,
    private readonly realtime: RealtimeGateway,
  ) {}

  async set(viewer: number, postId: string, liked: boolean) {
    const state = await setLike(this.jobs, viewer, postId, liked);
    // The same person's other tabs show the same heart and number.
    if (state) this.realtime.toUser(viewer, 'like.changed', { postId, ...state });
    return state;
  }
}
