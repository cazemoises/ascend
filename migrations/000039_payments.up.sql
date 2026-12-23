-- Courses sold through the payment provider, and recordings only for who is
-- in a class. See openspec/changes/pagamentos-e-homologacao.
BEGIN;

ALTER TABLE courses
  -- NULL: not sold through the site.
  ADD COLUMN price_cents INT CHECK (price_cents >= 500),
  ADD COLUMN billing TEXT NOT NULL DEFAULT 'monthly' CHECK (billing IN ('monthly', 'once'));

-- The class buyers of a course go into; created on the first payment.
ALTER TABLE classes ADD COLUMN buyers_of UUID UNIQUE REFERENCES courses(id) ON DELETE SET NULL;

CREATE TABLE purchases (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id    UUID        NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  billing      TEXT        NOT NULL CHECK (billing IN ('monthly', 'once')),
  price_cents  INT         NOT NULL CHECK (price_cents > 0),
  -- pending: never paid. active: paid at least once. canceled: no more charges.
  status       TEXT        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'canceled')),
  -- The subscription or charge at the provider; NULL until it's created.
  provider_ref TEXT        UNIQUE,
  -- The oldest unpaid charge, if there is one.
  invoice_url  TEXT        NOT NULL DEFAULT '',
  invoice_due  DATE,
  -- What the payments give: paid_until is NULL when paid once and for all.
  paid         BOOLEAN     NOT NULL DEFAULT false,
  paid_until   DATE,
  synced_at    TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX purchases_one_open ON purchases (course_id, user_id) WHERE status <> 'canceled';

-- Until now a student in no class saw the recordings, which would include
-- anyone who comes to buy a course. The students there are become a class.
WITH mentoring AS (
  INSERT INTO classes (name, sees_recordings) SELECT 'Mentoria', true
   WHERE EXISTS (SELECT 1 FROM users u WHERE u.role = 'student'
                  AND NOT EXISTS (SELECT 1 FROM class_members m WHERE m.email = lower(u.email)))
  RETURNING id)
INSERT INTO class_members (class_id, email)
SELECT DISTINCT mentoring.id, lower(u.email) FROM mentoring, users u
 WHERE u.role = 'student' AND NOT EXISTS (SELECT 1 FROM class_members m WHERE m.email = lower(u.email));

CREATE OR REPLACE FUNCTION sees_recordings(viewer_email TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM class_members m JOIN classes k ON k.id = m.class_id
     WHERE m.email = lower(viewer_email) AND k.sees_recordings AND membership_active(m.expires_on))
$$;

COMMIT;
