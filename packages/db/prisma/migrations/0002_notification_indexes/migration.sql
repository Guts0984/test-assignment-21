-- "Who followed me on this day" and "who asked to follow me", newest first.
CREATE INDEX follows_followee_recent ON follows (followee_id, created_at DESC);
