BEGIN;
DROP FUNCTION IF EXISTS sees_recordings(TEXT);
DROP FUNCTION IF EXISTS can_see_challenge(TEXT, UUID);
DROP FUNCTION IF EXISTS has_course_access(TEXT, UUID);
DROP FUNCTION IF EXISTS membership_active(DATE);
ALTER TABLE challenges DROP COLUMN IF EXISTS course_only;
DROP TABLE IF EXISTS course_requests, class_members, class_courses, classes,
  course_lessons_done, course_lesson_items, course_lessons, courses;
COMMIT;
