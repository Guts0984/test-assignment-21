import type { Db } from '@app/db';
import { Inject, Injectable } from '@nestjs/common';
import type { Jobs } from '../../infra/jobs';
import { DB, JOBS } from '../../infra/tokens';
import * as repo from './repo/graph.repo';

@Injectable()
export class GraphService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(JOBS) private readonly jobs: Jobs,
  ) {}

  follow(me: number, other: number) {
    return repo.follow(this.jobs, me, other);
  }

  unfollow(me: number, other: number) {
    return repo.unfollow(this.jobs, me, other);
  }

  block(me: number, other: number) {
    return repo.block(this.jobs, me, other);
  }

  unblock(me: number, other: number) {
    return repo.unblock(this.db, me, other);
  }

  accept(me: number, followerId: number) {
    return repo.acceptRequest(this.jobs, me, followerId);
  }

  reject(me: number, followerId: number) {
    return repo.rejectRequest(this.jobs, me, followerId);
  }

  requests(me: number, after: number, limit: number) {
    return repo.listRequests(this.db, me, after, limit);
  }

  blocked(me: number, after: number, limit: number) {
    return repo.listBlocked(this.db, me, after, limit);
  }
}
