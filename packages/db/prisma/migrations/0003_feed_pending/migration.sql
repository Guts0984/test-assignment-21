-- The feed looks for undistributed posts newest first, whoever wrote them: there are only ever
-- a few. The index on (author_id, id) made it probe once per followed account instead.
CREATE INDEX posts_pending ON posts (id DESC) WHERE fanout = 'pending' AND deleted_at IS NULL;
DROP INDEX posts_author_pending;
