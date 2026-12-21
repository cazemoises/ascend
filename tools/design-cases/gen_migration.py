import json
from cases import CASES

RUNNER = "# [[ASCEND::RUNNER]]"


def q(text):
    """Dollar-quote a string for Postgres."""
    assert "$ASC$" not in text
    return f"$ASC${text}$ASC$"


out = ["""-- Design journey (DDD/POO): open-ended cases worked in four steps
-- (mark concepts in the story, model classes, prove the rules in code,
-- review a colleague's model). Seeds the first two cases and their
-- invariant-checking Python challenges.
BEGIN;

CREATE TABLE design_cases (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  summary      TEXT NOT NULL DEFAULT '',
  -- Markdown with [[key|texto]] spans the student classifies in step 1.
  context      TEXT NOT NULL,
  -- [{key, accept: [kind...], why}] — accepted kinds per span.
  concepts     JSONB NOT NULL CHECK (jsonb_typeof(concepts) = 'array'),
  -- [{key, text}] — rules every model must place somewhere (step 2).
  rules        JSONB NOT NULL CHECK (jsonb_typeof(rules) = 'array'),
  challenge_id UUID NULL REFERENCES challenges(id) ON DELETE SET NULL,
  ordinal      INT NOT NULL DEFAULT 0,
  published    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE design_marks (
  case_id    UUID NOT NULL REFERENCES design_cases(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  marks      JSONB NOT NULL CHECK (jsonb_typeof(marks) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, student_id)
);

CREATE TABLE design_models (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id      UUID NOT NULL REFERENCES design_cases(id) ON DELETE CASCADE,
  student_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model        JSONB NOT NULL CHECK (jsonb_typeof(model) = 'object'),
  submitted_at TIMESTAMPTZ NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (case_id, student_id)
);

CREATE TABLE design_reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id    UUID NOT NULL REFERENCES design_models(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_design_reviews_model ON design_reviews (model_id, created_at);

-- Track for the "prove it in code" challenges, owned by the same teacher as
-- the existing tracks (skipped on a database without them).
INSERT INTO challenge_groups (teacher_id, title, ordinal)
SELECT teacher_id, 'Design de domínio', 3 FROM challenge_groups
 WHERE title = 'Lógica de programação'
   AND NOT EXISTS (SELECT 1 FROM challenge_groups WHERE title = 'Design de domínio')
 LIMIT 1;
INSERT INTO challenge_collections (teacher_id, title, ordinal, group_id)
SELECT teacher_id, 'Nível 1 — Invariantes', 0, id FROM challenge_groups
 WHERE title = 'Design de domínio'
   AND NOT EXISTS (SELECT 1 FROM challenge_collections cc JOIN challenge_groups g ON g.id = cc.group_id
                    WHERE g.title = 'Design de domínio' AND cc.title = 'Nível 1 — Invariantes');
"""]

for ordinal, case in enumerate(CASES):
    ch = case["challenge"]
    starter = open(ch["stub"]).read().rstrip() + "\n\n\n" + RUNNER + "\n" + open(ch["harness"]).read()
    tests = json.load(open(ch["cases"]))
    out.append(f"""
INSERT INTO challenges (slug, title, description, difficulty, time_limit_ms, memory_limit_mb, starter_code, language, collection_id)
VALUES ({q(ch['slug'])}, {q(ch['title'])}, {q(ch['description'])}, 'medium', 3000, 128, {q(starter)}, 'python',
        (SELECT cc.id FROM challenge_collections cc JOIN challenge_groups g ON g.id = cc.group_id
          WHERE g.title = 'Design de domínio' AND cc.title = 'Nível 1 — Invariantes'))
ON CONFLICT (slug) DO NOTHING;
""")
    for i, t in enumerate(tests):
        out.append(
            f"INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) "
            f"SELECT id, {q(t['input'])}, {q(t['expected'])}, {'true' if t['sample'] else 'false'}, {i} "
            f"FROM challenges WHERE slug = {q(ch['slug'])};\n")
    concepts = [{"key": k, "accept": a, "why": w} for k, a, w in case["concepts"]]
    rules = [{"key": k, "text": t} for k, t in case["rules"]]
    out.append(f"""
INSERT INTO design_cases (slug, title, summary, context, concepts, rules, challenge_id, ordinal)
VALUES ({q(case['slug'])}, {q(case['title'])}, {q(case['summary'])}, {q(case['context'])},
        {q(json.dumps(concepts, ensure_ascii=False))}::jsonb, {q(json.dumps(rules, ensure_ascii=False))}::jsonb,
        (SELECT id FROM challenges WHERE slug = {q(ch['slug'])}), {ordinal});
""")

out.append("\nCOMMIT;\n")
open("../../migrations/000033_design_journey.up.sql", "w").write("".join(out))
open("../../migrations/000033_design_journey.down.sql", "w").write(
    """BEGIN;
DROP TABLE IF EXISTS design_reviews;
DROP TABLE IF EXISTS design_models;
DROP TABLE IF EXISTS design_marks;
DROP TABLE IF EXISTS design_cases;
DELETE FROM submissions WHERE challenge_id IN (SELECT id FROM challenges WHERE slug IN ('design-conta-bancaria', 'design-pedido-confeitaria'));
DELETE FROM test_cases  WHERE challenge_id IN (SELECT id FROM challenges WHERE slug IN ('design-conta-bancaria', 'design-pedido-confeitaria'));
DELETE FROM challenges  WHERE slug IN ('design-conta-bancaria', 'design-pedido-confeitaria');
DELETE FROM challenge_collections WHERE group_id IN (SELECT id FROM challenge_groups WHERE title = 'Design de domínio');
DELETE FROM challenge_groups WHERE title = 'Design de domínio';
COMMIT;
""")
