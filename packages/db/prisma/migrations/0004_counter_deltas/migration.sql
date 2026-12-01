-- Likes of a popular post must not queue on its counter row: each batch of likes appends one
-- row here in its own transaction, and the worker folds them into post_counters.
CREATE TABLE counter_deltas (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id bigint NOT NULL,
  likes   integer NOT NULL
);
CREATE INDEX counter_deltas_post ON counter_deltas (post_id);
