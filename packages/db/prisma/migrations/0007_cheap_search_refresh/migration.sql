-- Registering a person rebuilt their search rows through `only_user IS NULL OR user_id = only_user`,
-- which cannot use an index: every insert scanned the whole search table (34 ms at 54 000 people,
-- and a visible difference between a new and an existing e-mail). One person is now looked up by
-- key; the full rebuild (`NULL`) keeps its own statements.
CREATE OR REPLACE FUNCTION refresh_search(only_user integer) RETURNS void LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF only_user IS NULL THEN
    DELETE FROM search_words;
    INSERT INTO search_words (user_id, word)
    SELECT DISTINCT u.id, w.word
    FROM users u
    CROSS JOIN LATERAL unnest(
      array[u.username, lower(u.name)] || regexp_split_to_array(lower(u.name), '\s+')
    ) AS w(word)
    WHERE w.word <> '';
    INSERT INTO search_keys (key, word)
    SELECT forms.key, forms.word
    FROM (SELECT DISTINCT word FROM search_words WHERE position(' ' IN word) = 0) s
    CROSS JOIN LATERAL (
      SELECT left(s.word, 6) AS key, s.word
      UNION ALL
      SELECT left(left(s.word, 6), i - 1) || substr(left(s.word, 6), i + 1), s.word
      FROM generate_series(1, char_length(left(s.word, 6))) i
    ) forms
    WHERE forms.key <> ''
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM search_words WHERE user_id = only_user;
    INSERT INTO search_words (user_id, word)
    SELECT DISTINCT u.id, w.word
    FROM users u
    CROSS JOIN LATERAL unnest(
      array[u.username, lower(u.name)] || regexp_split_to_array(lower(u.name), '\s+')
    ) AS w(word)
    WHERE u.id = only_user AND w.word <> '';
    INSERT INTO search_keys (key, word)
    SELECT forms.key, forms.word
    FROM (
      SELECT DISTINCT word FROM search_words WHERE user_id = only_user AND position(' ' IN word) = 0
    ) s
    CROSS JOIN LATERAL (
      SELECT left(s.word, 6) AS key, s.word
      UNION ALL
      SELECT left(left(s.word, 6), i - 1) || substr(left(s.word, 6), i + 1), s.word
      FROM generate_series(1, char_length(left(s.word, 6))) i
    ) forms
    WHERE forms.key <> ''
    ON CONFLICT DO NOTHING;
  END IF;
END
$$;

-- Posts take their ids without a global lock again: one publisher that stalls must not stop
-- everybody else from posting. A post that commits late (a transaction that took its id first)
-- can sit below the cursor of a feed that is already being scrolled; a refresh shows it.
CREATE OR REPLACE FUNCTION next_post_id() RETURNS bigint LANGUAGE sql VOLATILE AS $$
  SELECT ((floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint - 1577836800000) << 22)
         | (nextval('post_id_seq') % 4194304)
$$;
