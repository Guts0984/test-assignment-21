import type { Db } from '@app/db';
import { err, ok, type LoginInput, type RegisterInput } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import type { Session } from '../../common/auth/context';
import type { Env } from '../../config/env.schema';
import { DB, ENV } from '../../infra/tokens';
import { hashRefreshToken, newRefreshToken, signAccessToken } from './domain/tokens';
import { familyOf, revokeFamily, rotate, startFamily } from './repo/refresh.repo';
import { findCredentials, findMe, insertUser, usernameTaken } from './repo/users.repo';

@Injectable()
export class AuthService {
  /** Verified when the e-mail is unknown, so both cases cost the same time. */
  private readonly decoy: Promise<string>;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.decoy = this.hash(randomUUID());
  }

  private hash(password: string) {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: this.env.ARGON2_MEMORY_KIB,
      timeCost: this.env.ARGON2_TIME,
    });
  }

  /** An e-mail that is already registered gets the same answer as a new one. */
  async register(input: RegisterInput) {
    const passwordHash = await this.hash(input.password);
    if (await usernameTaken(this.db, input.username)) return err('username_taken' as const);
    const outcome = await insertUser(this.db, input, passwordHash);
    if (outcome === 'duplicate' && (await usernameTaken(this.db, input.username))) {
      const owner = await findCredentials(this.db, input.email);
      if (!owner) return err('username_taken' as const);
    }
    return ok(undefined);
  }

  private async tokens(session: Session, refresh: string) {
    const access = await signAccessToken(
      this.env.JWT_ACCESS_SECRET,
      this.env.ACCESS_TTL_SEC,
      session,
    );
    return { access, refresh };
  }

  async login({ email, password }: LoginInput) {
    const found = await findCredentials(this.db, email);
    const valid = await argon2.verify(found?.password_hash ?? (await this.decoy), password);
    if (!found || !valid) return undefined;
    const session = { userId: found.id, familyId: randomUUID() };
    const refresh = newRefreshToken();
    await startFamily(
      this.db,
      session.userId,
      session.familyId,
      hashRefreshToken(this.env.REFRESH_TOKEN_PEPPER, refresh),
      this.env.REFRESH_TTL_DAYS,
    );
    const me = await findMe(this.db, found.id);
    return me ? { me, tokens: await this.tokens(session, refresh) } : undefined;
  }

  async refresh(token: string) {
    const next = newRefreshToken();
    const session = await rotate(
      this.db,
      hashRefreshToken(this.env.REFRESH_TOKEN_PEPPER, token),
      hashRefreshToken(this.env.REFRESH_TOKEN_PEPPER, next),
      this.env.REFRESH_TTL_DAYS,
    );
    return session ? this.tokens(session, next) : undefined;
  }

  async logout(token: string) {
    const found = await familyOf(this.db, hashRefreshToken(this.env.REFRESH_TOKEN_PEPPER, token));
    if (found) await revokeFamily(this.db, found.family_id);
  }

  me(userId: number) {
    return findMe(this.db, userId);
  }
}
