-- Courses with recorded lessons, and the classes that give access to them.
-- See openspec/changes/cursos-e-turmas.
BEGIN;

CREATE TABLE courses (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title       TEXT        NOT NULL,
  tagline     TEXT        NOT NULL DEFAULT '',
  description TEXT        NOT NULL DEFAULT '',
  -- How to buy, in Markdown; shown to whoever doesn't have the course.
  offer       TEXT        NOT NULL DEFAULT '',
  published   BOOLEAN     NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE course_lessons (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id   UUID        NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  ordinal     INT         NOT NULL,
  title       TEXT        NOT NULL,
  summary     TEXT        NOT NULL DEFAULT '',
  notes       TEXT        NOT NULL DEFAULT '',
  minutes     INT         NOT NULL DEFAULT 0 CHECK (minutes >= 0),
  video_kind  TEXT        CHECK (video_kind IN ('drive', 'youtube')),
  video_ref   TEXT,
  published   BOOLEAN     NOT NULL DEFAULT false,
  -- Open to everyone who can see the course, as a sample.
  preview     BOOLEAN     NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((video_kind IS NULL) = (video_ref IS NULL))
);
CREATE INDEX idx_course_lessons_course ON course_lessons (course_id, ordinal);
CREATE INDEX idx_course_lessons_video ON course_lessons (video_ref) WHERE video_kind = 'drive';

CREATE TABLE course_lesson_items (
  lesson_id      UUID NOT NULL REFERENCES course_lessons(id) ON DELETE CASCADE,
  ordinal        INT  NOT NULL,
  challenge_id   UUID REFERENCES challenges(id) ON DELETE CASCADE,
  design_case_id UUID REFERENCES design_cases(id) ON DELETE CASCADE,
  PRIMARY KEY (lesson_id, ordinal),
  CHECK (num_nonnulls(challenge_id, design_case_id) = 1)
);
CREATE INDEX idx_course_lesson_items_challenge ON course_lesson_items (challenge_id);

CREATE TABLE course_lessons_done (
  lesson_id UUID        NOT NULL REFERENCES course_lessons(id) ON DELETE CASCADE,
  user_id   UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  done_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (lesson_id, user_id)
);

CREATE TABLE classes (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT        NOT NULL,
  -- Whether its students see the mentoring recordings (GET /lessons).
  sees_recordings BOOLEAN     NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE class_courses (
  class_id  UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (class_id, course_id)
);

-- By e-mail: a user row only exists after the first login.
CREATE TABLE class_members (
  class_id   UUID        NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  email      TEXT        NOT NULL CHECK (email = lower(email)),
  -- Last day with access, inclusive; NULL never ends.
  expires_on DATE,
  added_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, email)
);
CREATE INDEX idx_class_members_email ON class_members (email);

CREATE TABLE course_requests (
  course_id  UUID        NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, user_id)
);

-- Listed and solved only by who can open a lesson that uses it.
ALTER TABLE challenges ADD COLUMN course_only BOOLEAN NOT NULL DEFAULT false;

-- Whether a membership with this last day is still valid.
CREATE FUNCTION membership_active(expires_on DATE) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT expires_on IS NULL OR expires_on >= (now() AT TIME ZONE 'America/Sao_Paulo')::date
$$;

-- The one definition of "has the course". Everything that opens paid content
-- goes through it. Teachers are checked by the API, not here.
CREATE FUNCTION has_course_access(viewer_email TEXT, course UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1
      FROM class_members m
      JOIN class_courses cc ON cc.class_id = m.class_id
     WHERE cc.course_id = course AND m.email = lower(viewer_email) AND membership_active(m.expires_on))
$$;

CREATE FUNCTION can_see_challenge(viewer_email TEXT, challenge UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM challenges ch WHERE ch.id = challenge AND NOT ch.course_only)
      OR EXISTS (
    SELECT 1
      FROM course_lesson_items i
      JOIN course_lessons l ON l.id = i.lesson_id AND l.published
      JOIN courses c ON c.id = l.course_id AND c.published
     WHERE i.challenge_id = challenge AND viewer_email <> ''
       AND (l.preview OR has_course_access(viewer_email, c.id)))
$$;

-- Students in no class keep seeing the mentoring recordings, as before
-- classes existed.
CREATE FUNCTION sees_recordings(viewer_email TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS (SELECT 1 FROM class_members m WHERE m.email = lower(viewer_email))
      OR EXISTS (
    SELECT 1 FROM class_members m JOIN classes k ON k.id = m.class_id
     WHERE m.email = lower(viewer_email) AND k.sees_recordings AND membership_active(m.expires_on))
$$;

COMMIT;
