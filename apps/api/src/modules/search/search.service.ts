import type { Db } from '@app/db';
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../../infra/tokens';
import { searchUsers } from './repo/search.repo';

@Injectable()
export class SearchService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async users(viewer: number, query: string) {
    return { items: await searchUsers(this.db, viewer, query) };
  }
}
