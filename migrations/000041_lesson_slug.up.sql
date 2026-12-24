-- A lesson's address says what it is (/cursos/x/aulas/o-que-um-computador-faz)
-- instead of an id. The database names it, so a lesson created by the version
-- still running during the deploy gets one too. The name stays when the title
-- changes: links already sent keep working. Ids keep working as well.
BEGIN;

CREATE FUNCTION slugify(title TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT trim(BOTH '-' FROM regexp_replace(
    translate(lower(title), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', '-', 'g'))
$$;

ALTER TABLE course_lessons ADD COLUMN slug TEXT;

CREATE FUNCTION name_course_lesson() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  base TEXT := COALESCE(NULLIF(slugify(NEW.title), ''), 'aula');
  try  TEXT := base;
  n    INT  := 1;
BEGIN
  -- "nova" is the address of the form that adds a lesson.
  WHILE try = 'nova' OR EXISTS (SELECT 1 FROM course_lessons WHERE course_id = NEW.course_id AND slug = try AND id <> NEW.id) LOOP
    n := n + 1;
    try := base || '-' || n;
  END LOOP;
  NEW.slug := try;
  RETURN NEW;
END
$$;

CREATE TRIGGER course_lesson_slug BEFORE INSERT OR UPDATE ON course_lessons
  FOR EACH ROW WHEN (NEW.slug IS NULL) EXECUTE FUNCTION name_course_lesson();

-- One at a time, so two lessons with the same title see each other.
DO $$
DECLARE l RECORD;
BEGIN
  FOR l IN SELECT id FROM course_lessons ORDER BY course_id, ordinal, created_at LOOP
    UPDATE course_lessons SET slug = NULL WHERE id = l.id;
  END LOOP;
END
$$;

CREATE UNIQUE INDEX idx_course_lessons_slug ON course_lessons (course_id, slug);

COMMIT;
