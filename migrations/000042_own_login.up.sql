-- People who sign in on Ascend itself, instead of through Pangolin. Only the
-- hash is kept: whoever reads this table can't become anyone.
CREATE TABLE sessions (
  token_hash BYTEA PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);

-- A picture for the lesson before the video starts: a file of the site
-- (web/public/capas), or empty.
ALTER TABLE course_lessons ADD COLUMN cover TEXT NOT NULL DEFAULT '';

UPDATE course_lessons l SET cover = 'capas/' || l.slug || '.webp'
  FROM courses c
 WHERE c.id = l.course_id AND c.slug = 'programacao-do-zero'
   AND l.slug IN ('o-que-um-computador-faz', 'as-pecas-la-de-dentro');
