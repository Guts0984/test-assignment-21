import type { Db } from '@app/db';
import { err, ok, toCursorPage, type CreatePostInput } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Jobs } from '../../infra/jobs';
import { DB, JOBS } from '../../infra/tokens';
import { loadCards } from './repo/cards.repo';
import { createPost, deletePost, profilePostIds } from './repo/posts.repo';

@Injectable()
export class PostsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(JOBS) private readonly jobs: Jobs,
  ) {}

  async find(viewer: number, id: string) {
    const [card] = await loadCards(this.db.pool, viewer, [id]);
    return card;
  }

  async create(author: number, input: CreatePostInput) {
    const created = await createPost(this.jobs, author, input);
    if (!created.ok) return created;
    const card = await this.find(author, created.value);
    return card ? ok(card) : err('photos_unavailable' as const);
  }

  delete(author: number, id: string) {
    return deletePost(this.jobs, author, id);
  }

  async ofProfile(viewer: number, username: string, before: string | undefined, limit: number) {
    const found = await profilePostIds(this.db, viewer, username, before, limit + 1);
    if (!found) return undefined;
    const page = toCursorPage(found, limit);
    const items = await loadCards(
      this.db.pool,
      viewer,
      page.items.map((post) => post.id),
    );
    return { items, nextCursor: page.nextCursor };
  }
}
