import type { Db } from '@app/db';
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../../infra/tokens';
import * as repo from './repo/graph.repo';

@Injectable()
export class GraphService {
  constructor(@Inject(DB) private readonly db: Db) {}

  follow(me: number, other: number) {
    return repo.follow(this.db, me, other);
  }

  unfollow(me: number, other: number) {
    return repo.unfollow(this.db, me, other);
  }

  block(me: number, other: number) {
    return repo.block(this.db, me, other);
  }

  unblock(me: number, other: number) {
    return repo.unblock(this.db, me, other);
  }

  accept(me: number, followerId: number) {
    return repo.acceptRequest(this.db, me, followerId);
  }

  reject(me: number, followerId: number) {
    return repo.rejectRequest(this.db, me, followerId);
  }

  requests(me: number, after: number, limit: number) {
    return repo.listRequests(this.db, me, after, limit);
  }

  blocked(me: number, after: number, limit: number) {
    return repo.listBlocked(this.db, me, after, limit);
  }
}
