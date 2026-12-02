-- Every new like locked its post's row (FOR KEY SHARE) and its person's row to prove that they
-- exist, and the likes of a popular post all lock the same one. The statement that adds likes
-- joins the post anyway, the person comes from a verified token, and rows of posts and users are
-- never deleted (posts are only marked), so nothing is left for the keys to guard.
ALTER TABLE likes
  DROP CONSTRAINT likes_post_id_fkey,
  DROP CONSTRAINT likes_user_id_fkey;
