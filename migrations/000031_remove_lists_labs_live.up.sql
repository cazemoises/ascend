-- Removes weekly lists (with their assessments and completions), live
-- sessions/rooms, HTTP labs (FastAPI challenges) and the "SQL Super
-- Iniciante" collection, all retired in favor of the design journey.
-- Destructive and irreversible: back up the database before applying.

BEGIN;

-- Challenges to delete: every FastAPI/HTTP lab and every challenge of the
-- "SQL Super Iniciante" collection. submissions and test_cases reference
-- challenges without ON DELETE CASCADE, so they go first.
DELETE FROM submissions WHERE challenge_id IN (
  SELECT c.id FROM challenges c LEFT JOIN challenge_collections cc ON cc.id = c.collection_id
   WHERE c.language = 'fastapi' OR c.lab_list_id IS NOT NULL OR c.lab_owner_id IS NOT NULL
      OR cc.title = 'SQL Super Iniciante');
DELETE FROM test_cases WHERE challenge_id IN (
  SELECT c.id FROM challenges c LEFT JOIN challenge_collections cc ON cc.id = c.collection_id
   WHERE c.language = 'fastapi' OR c.lab_list_id IS NOT NULL OR c.lab_owner_id IS NOT NULL
      OR cc.title = 'SQL Super Iniciante');
DELETE FROM challenges WHERE id IN (
  SELECT c.id FROM challenges c LEFT JOIN challenge_collections cc ON cc.id = c.collection_id
   WHERE c.language = 'fastapi' OR c.lab_list_id IS NOT NULL OR c.lab_owner_id IS NOT NULL
      OR cc.title = 'SQL Super Iniciante');
DELETE FROM challenge_collections WHERE title = 'SQL Super Iniciante';

-- Columns pointing at the tables dropped below.
ALTER TABLE submissions DROP COLUMN IF EXISTS http_requests;
ALTER TABLE submissions DROP COLUMN IF EXISTS live_room_id;
ALTER TABLE submissions DROP COLUMN IF EXISTS live_session_id;
ALTER TABLE challenges  DROP COLUMN IF EXISTS lab_list_id;
ALTER TABLE challenges  DROP COLUMN IF EXISTS lab_owner_id;

DROP TABLE IF EXISTS live_room_updates;
DROP TABLE IF EXISTS live_room_participants;
DROP TABLE IF EXISTS live_session_rooms;
DROP TABLE IF EXISTS live_session_rounds;
DROP TABLE IF EXISTS live_session_participants;
DROP TABLE IF EXISTS live_sessions;
DROP TABLE IF EXISTS list_assessment_attempts;
DROP TABLE IF EXISTS list_assessment_revisions;
DROP TABLE IF EXISTS list_item_completions;
DROP TABLE IF EXISTS list_items;
DROP TABLE IF EXISTS problem_lists;

COMMIT;
