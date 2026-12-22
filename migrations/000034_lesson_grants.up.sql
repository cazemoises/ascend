-- Drive permissions Ascend itself created so a student can play a recording
-- in Google's player. Only what is listed here is ever taken away when the
-- teacher hides the lesson: permissions given by hand in Drive stay.
CREATE TABLE lesson_grants (
    file_id       TEXT NOT NULL,
    email         TEXT NOT NULL,
    permission_id TEXT NOT NULL,
    granted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (file_id, email)
);
