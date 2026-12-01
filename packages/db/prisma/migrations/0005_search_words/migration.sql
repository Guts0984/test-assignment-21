-- People search reads two derived tables instead of comparing the query with every user.
-- search_words: the nick, the full name and each word of the name, for prefix lookups.
CREATE TABLE search_words (
  user_id integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  word    text NOT NULL,
  PRIMARY KEY (user_id, word)
);
-- text_pattern_ops: byte order, so that a prefix is a range of the index.
CREATE INDEX search_words_word ON search_words (word text_pattern_ops, user_id);

-- search_keys: the first 6 letters of every single word, whole and with any one letter deleted.
-- A word one letter away from a query shares such a form with it ("symmetric delete"). Kept per
-- word, not per person, so that a name shared by thousands costs a handful of rows. A key whose
-- word nobody has any more is harmless: it finds no one.
CREATE TABLE search_keys (
  key  text NOT NULL,
  word text NOT NULL
);
-- Unique, and in byte order so that a prefix is a range of it.
CREATE UNIQUE INDEX search_keys_key ON search_keys (key text_pattern_ops, word text_pattern_ops);

CREATE FUNCTION one_deletions(word text) RETURNS SETOF text
  LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT word
  UNION
  SELECT left(word, i - 1) || substr(word, i + 1) FROM generate_series(1, char_length(word)) i
$$;

-- `NULL` rebuilds everybody, for data loaded with triggers switched off.
CREATE FUNCTION refresh_search(only_user integer) RETURNS void LANGUAGE sql VOLATILE AS $$
  DELETE FROM search_words WHERE only_user IS NULL OR user_id = only_user;
  INSERT INTO search_words (user_id, word)
  SELECT DISTINCT u.id, w.word
  FROM users u
  CROSS JOIN LATERAL unnest(
    array[u.username, lower(u.name)] || regexp_split_to_array(lower(u.name), '\s+')
  ) AS w(word)
  WHERE (only_user IS NULL OR u.id = only_user) AND w.word <> '';
  INSERT INTO search_keys (key, word)
  SELECT forms.key, forms.word
  FROM (
    SELECT DISTINCT word FROM search_words
    WHERE (only_user IS NULL OR user_id = only_user) AND position(' ' IN word) = 0
  ) s
  CROSS JOIN LATERAL (
    SELECT left(s.word, 6) AS key, s.word
    UNION ALL
    SELECT left(left(s.word, 6), i - 1) || substr(left(s.word, 6), i + 1), s.word
    FROM generate_series(1, char_length(left(s.word, 6))) i
  ) forms
  WHERE forms.key <> ''
  ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION users_search_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_search(NEW.id);
  RETURN NULL;
END
$$;

CREATE TRIGGER users_search_insert AFTER INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION users_search_trigger();
CREATE TRIGGER users_search_update AFTER UPDATE OF username, name ON users
  FOR EACH ROW WHEN (OLD.username IS DISTINCT FROM NEW.username OR OLD.name IS DISTINCT FROM NEW.name)
  EXECUTE FUNCTION users_search_trigger();

SELECT refresh_search(NULL);

DROP INDEX users_username_trgm;
DROP INDEX users_name_trgm;
