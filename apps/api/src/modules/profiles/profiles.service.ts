import type { Db } from '@app/db';
import type { UpdateProfileInput } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Jobs } from '../../infra/jobs';
import { DB, JOBS } from '../../infra/tokens';
import { findMe } from '../auth/repo/users.repo';
import { findProfile, updateProfile } from './repo/profiles.repo';

@Injectable()
export class ProfilesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(JOBS) private readonly jobs: Jobs,
  ) {}

  find(viewer: number, username: string) {
    return findProfile(this.db, viewer, username);
  }

  async update(userId: number, input: UpdateProfileInput) {
    const outcome = await updateProfile(this.jobs, userId, input);
    return outcome === 'updated' ? findMe(this.db, userId) : outcome;
  }
}
