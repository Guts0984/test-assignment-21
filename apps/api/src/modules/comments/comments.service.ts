import type { Db } from '@app/db';
import { toCursorPage } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Jobs } from '../../infra/jobs';
import { DB, JOBS } from '../../infra/tokens';
import { addComment, listComments } from './repo/comments.repo';

@Injectable()
export class CommentsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(JOBS) private readonly jobs: Jobs,
  ) {}

  async page(viewer: number, postId: string, before: string | undefined, limit: number) {
    const found = await listComments(this.db, viewer, postId, before, limit + 1);
    return found ? toCursorPage(found, limit) : undefined;
  }

  add(author: number, postId: string, text: string) {
    return addComment(this.jobs, author, postId, text);
  }
}
