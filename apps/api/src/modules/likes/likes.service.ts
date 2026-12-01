import { Inject, Injectable } from '@nestjs/common';
import type { Jobs } from '../../infra/jobs';
import { JOBS } from '../../infra/tokens';
import { setLike } from './repo/likes.repo';

@Injectable()
export class LikesService {
  constructor(@Inject(JOBS) private readonly jobs: Jobs) {}

  set(viewer: number, postId: string, liked: boolean) {
    return setLike(this.jobs, viewer, postId, liked);
  }
}
