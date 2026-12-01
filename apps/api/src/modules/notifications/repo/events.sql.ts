import { notBlockedSql } from '@app/db';

/**
 * Nobody is stored in a notification group: its people are read from the likes, comments and
 * follows that exist now. So an unlike or a block removes a person with no further work, and a
 * repeated job cannot count anyone twice.
 *
 * Each relation yields (actor_id, at) for the group `g` of recipient `$1`.
 */
const visibleActor = (actor: string) => `${actor} <> $1 AND ${notBlockedSql('$1::int', actor)}`;

/** The UTC day a follow group stands for. */
const DAY_START = `(g.group_key::date::timestamp AT TIME ZONE 'UTC')`;

const likes = `SELECT l.user_id AS actor_id, l.created_at AS at FROM likes l
  WHERE g.type = 'like' AND l.post_id = g.post_id AND ${visibleActor('l.user_id')}`;

const comments = `SELECT c.author_id AS actor_id, c.created_at AS at FROM comments c
  WHERE g.type = 'comment' AND c.post_id = g.post_id AND ${visibleActor('c.author_id')}`;

/** The CASE keeps the date cast away from groups whose key is not a date. */
const follows = `SELECT f.follower_id AS actor_id, f.created_at AS at FROM follows f
  WHERE g.type = 'follow' AND f.followee_id = $1
    AND f.created_at >= CASE WHEN g.type = 'follow' THEN ${DAY_START} END
    AND f.created_at < CASE WHEN g.type = 'follow' THEN ${DAY_START} + interval '1 day' END
    AND ${visibleActor('f.follower_id')}`;

const requests = `SELECT r.follower_id AS actor_id, r.created_at AS at FROM follow_requests r
  WHERE g.type = 'follow_request' AND r.followee_id = $1 AND ${visibleActor('r.follower_id')}`;

export const EVENTS = [likes, comments, follows, requests].join('\nUNION ALL\n');

/** A like group of a popular post has too many rows to count: the post's counter minus the hidden. */
export const LIKE_COUNT = `
  coalesce((SELECT like_count FROM post_counters WHERE post_id = g.post_id), 0)
  - (SELECT count(*) FROM likes l WHERE l.post_id = g.post_id AND l.user_id = $1)::int
  - (SELECT count(*) FROM likes l
     WHERE l.post_id = g.post_id AND l.user_id IN (
       SELECT blocked_id FROM blocks WHERE blocker_id = $1
       UNION SELECT blocker_id FROM blocks WHERE blocked_id = $1))::int`;

/** The newest three people. Likes are unique per person, so the index gives them directly. */
export const LATEST_ACTORS = `
  CASE WHEN g.type = 'like' THEN ARRAY(
    SELECT l.user_id FROM likes l
    WHERE l.post_id = g.post_id AND ${visibleActor('l.user_id')}
    ORDER BY l.created_at DESC LIMIT 3)
  ELSE ARRAY(
    SELECT e.actor_id FROM (${EVENTS}) e
    GROUP BY e.actor_id ORDER BY max(e.at) DESC LIMIT 3)
  END`;

export const ACTOR_COUNT = `
  CASE WHEN g.type = 'like' THEN ${LIKE_COUNT}
  ELSE (SELECT count(DISTINCT e.actor_id) FROM (${EVENTS}) e)::int END`;

export const HAS_UNREAD = `
  (g.read_at IS NULL OR g.last_event_at > g.read_at) AND EXISTS (
    SELECT 1 FROM (${EVENTS}) e WHERE e.at > coalesce(g.read_at, '-infinity'))`;

/** A group about a post lives exactly as long as the post. */
export const GROUP_IS_ALIVE = `
  (g.post_id IS NULL OR EXISTS (
    SELECT 1 FROM posts p WHERE p.id = g.post_id AND p.deleted_at IS NULL))`;
