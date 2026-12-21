-- Teacher's per-lesson choice of whether students see a recorded meeting,
-- overriding the schedule rule. lesson_id is the Drive file id the API uses
-- as the lesson id (the recording's, or the notes' when there's no video).
CREATE TABLE lesson_visibility (
    lesson_id  TEXT PRIMARY KEY,
    visible    BOOLEAN NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
