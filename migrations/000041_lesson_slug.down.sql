BEGIN;
DROP TRIGGER course_lesson_slug ON course_lessons;
DROP FUNCTION name_course_lesson();
ALTER TABLE course_lessons DROP COLUMN slug;
DROP FUNCTION slugify(TEXT);
COMMIT;
