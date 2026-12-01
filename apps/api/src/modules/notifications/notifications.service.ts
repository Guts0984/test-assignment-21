import type { Db } from '@app/db';
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../../infra/tokens';
import { encodePosition } from './domain/cursor';
import { countUnread, listGroups, markRead, type Position } from './repo/notifications.repo';

@Injectable()
export class NotificationsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async page(recipient: number, after: Position | undefined, limit: number) {
    const [found, unreadCount] = await Promise.all([
      listGroups(this.db, recipient, after, limit + 1),
      countUnread(this.db, recipient),
    ]);
    const shown = found.slice(0, limit);
    const last = shown.at(-1);
    return {
      items: shown.map((entry) => entry.notification),
      nextCursor: found.length > limit && last ? encodePosition(last.position) : null,
      unreadCount,
      asOf: found[0]?.asOf ?? new Date().toISOString(),
    };
  }

  async unread(recipient: number) {
    return { count: await countUnread(this.db, recipient) };
  }

  async read(recipient: number, ids: readonly string[], asOf: string) {
    await markRead(this.db, recipient, ids, asOf);
    return this.unread(recipient);
  }
}
