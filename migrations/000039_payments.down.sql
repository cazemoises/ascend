BEGIN;
CREATE OR REPLACE FUNCTION sees_recordings(viewer_email TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS (SELECT 1 FROM class_members m WHERE m.email = lower(viewer_email))
      OR EXISTS (
    SELECT 1 FROM class_members m JOIN classes k ON k.id = m.class_id
     WHERE m.email = lower(viewer_email) AND k.sees_recordings AND membership_active(m.expires_on))
$$;
DROP TABLE purchases;
ALTER TABLE classes DROP COLUMN buyers_of;
ALTER TABLE courses DROP COLUMN price_cents, DROP COLUMN billing;
COMMIT;
