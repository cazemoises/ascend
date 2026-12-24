BEGIN;
DELETE FROM courses WHERE slug = 'programacao-do-zero' AND NOT published;
DROP TABLE course_quiz_answers;
ALTER TABLE course_lessons DROP COLUMN quiz;
COMMIT;
