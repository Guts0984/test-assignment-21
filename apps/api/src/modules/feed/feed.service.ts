import type { Db } from '@app/db';
import { PAGE_SIZE_MAX, toCursorPage } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../../infra/tokens';
import { loadCards } from '../posts/repo/cards.repo';
import { newerThan } from './domain/newer-than';
import { newerFeedIds, olderFeedIds } from './repo/feed.repo';
import { visibleFeedIds } from './repo/visible.repo';

@Injectable()
export class FeedService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async page(viewer: number, before: string | undefined, limit: number) {
    const page = toCursorPage(await olderFeedIds(this.db.pool, viewer, before, limit + 1), limit);
    const ids = page.items.map((post) => post.id);
    return { items: await loadCards(this.db.pool, viewer, ids), nextCursor: page.nextCursor };
  }

  /** Without `since`, an empty feed asks whether anything has appeared at all. */
  async newer(viewer: number, since: string | undefined) {
    const after = since === undefined ? '0' : newerThan(since);
    const found = await newerFeedIds(this.db.pool, viewer, after, PAGE_SIZE_MAX + 1);
    const ids = found.slice(0, PAGE_SIZE_MAX).map((post) => post.id);
    return {
      items: await loadCards(this.db.pool, viewer, ids),
      hasMore: found.length > PAGE_SIZE_MAX,
    };
  }

  /** Which of the posts on screen may still be in this feed. */
  async stillVisible(viewer: number, ids: readonly string[]) {
    return { ids: await visibleFeedIds(this.db.pool, viewer, ids) };
  }
}
