-- Posts become visible in the order of their ids. Without this a post that took its id first but
-- committed later appeared below a reader's cursor and was never seen. Taking the id waits for
-- whoever is publishing at that moment; the lock ends with the transaction, after its commit.
CREATE OR REPLACE FUNCTION next_post_id() RETURNS bigint LANGUAGE sql VOLATILE AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('publish', 0));
  SELECT ((floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint - 1577836800000) << 22)
         | (nextval('post_id_seq') % 4194304)
$$;
