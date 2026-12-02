-- Posts become visible in the order of their ids, so a post can never commit below the cursor of a
-- feed that is already being read (that would be a gap). Taking the id waits for whoever is
-- publishing at that moment; the lock ends with the transaction, after its commit. The publish
-- transaction is a handful of statements, and it sets its own lock and idle timeouts (see
-- createPost), so a publisher that stalls delays the others for 2 s at most and then fails.
CREATE OR REPLACE FUNCTION next_post_id() RETURNS bigint LANGUAGE sql VOLATILE AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('publish', 0));
  SELECT ((floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint - 1577836800000) << 22)
         | (nextval('post_id_seq') % 4194304)
$$;
