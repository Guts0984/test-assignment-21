import type { Db } from '@app/db';
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../../infra/tokens';
import { setLike } from './repo/likes.repo';

@Injectable()
export class LikesService {
  constructor(@Inject(DB) private readonly db: Db) {}

  set(viewer: number, postId: string, liked: boolean) {
    return setLike(this.db, viewer, postId, liked);
  }
}
