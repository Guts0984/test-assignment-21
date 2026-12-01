import type { Db } from '@app/db';
import { Inject, Injectable } from '@nestjs/common';
import type { Jobs } from '../../infra/jobs';
import { DB, JOBS } from '../../infra/tokens';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import * as repo from './repo/graph.repo';

@Injectable()
export class GraphService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(JOBS) private readonly jobs: Jobs,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Open screens drop what the change may have hidden, without waiting for a job. */
  private stale(reader: number, authorId: number) {
    this.realtime.toUser(reader, 'feed.stale', { authorId });
  }

  follow(me: number, other: number) {
    return repo.follow(this.jobs, me, other);
  }

  async unfollow(me: number, other: number) {
    await repo.unfollow(this.jobs, me, other);
    this.stale(me, other);
  }

  async block(me: number, other: number) {
    const result = await repo.block(this.jobs, me, other);
    if (result.ok) {
      this.stale(me, other);
      this.stale(other, me);
    }
    return result;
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
