import type { Db } from '@app/db';
import type { UpdateProfileInput } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../../infra/tokens';
import { findMe } from '../auth/repo/users.repo';
import { findProfile, updateProfile } from './repo/profiles.repo';

@Injectable()
export class ProfilesService {
  constructor(@Inject(DB) private readonly db: Db) {}

  find(viewer: number, username: string) {
    return findProfile(this.db, viewer, username);
  }

  async update(userId: number, input: UpdateProfileInput) {
    await updateProfile(this.db, userId, input);
    return findMe(this.db, userId);
  }
}
