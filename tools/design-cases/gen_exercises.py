"""Writes migration 000035 from exercises.py. Run from this directory."""
import json

from cases import CASES
from exercises import EXERCISES

HEADER = """-- Steps 2 and 3 of the design journey become guided questions with an answer
-- key, replacing the blank class editor and the peer review: students had no
-- way to tell whether what they drew was right.
--
-- design_models and design_reviews are no longer read; they stay in place so
-- the work students already saved isn't destroyed.
BEGIN;

ALTER TABLE design_cases
  -- {classes, pieces, decisions, code_note}; see design.Exercise.
  ADD COLUMN exercise JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(exercise) = 'object'),
  -- Shown to the student once their own solution is accepted.
  ADD COLUMN reference_code TEXT NOT NULL DEFAULT '';

CREATE TABLE design_answers (
  case_id     UUID NOT NULL REFERENCES design_cases(id) ON DELETE CASCADE,
  student_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  step        TEXT NOT NULL CHECK (step IN ('montar', 'proteger')),
  item        TEXT NOT NULL,
  solved      BOOLEAN NOT NULL,
  -- Wrong tries before getting it right.
  misses      INT NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, student_id, step, item)
);
"""


def q(text):
    assert "$ASC$" not in text
    return f"$ASC${text}$ASC$"


def check(ex):
    """The answer key must be consistent before it reaches a student."""
    rules = [k for k, _ in next(c for c in CASES if c["slug"] == ex["slug"])["rules"]]
    classes = {c[0] for c in ex["classes"]} | {"fora"}
    keys = [p[0] for p in ex["pieces"]]
    assert len(keys) == len(set(keys)), "repeated piece"
    for p in ex["pieces"]:
        assert p[2] in ("dado", "acao") and p[3] in classes and p[4] and p[5], p
    assert [d[0] for d in ex["decisions"]] == rules, "one decision per rule, in order"
    for _, _, answer, options in ex["decisions"]:
        assert answer in [o[0] for o in options] and all(o[3] for o in options)


out = [HEADER]
for ex in EXERCISES:
    check(ex)
    body = dict(
        classes=[dict(key=k, name=n, kind=t, about=a) for k, n, t, a in ex["classes"]],
        pieces=[{"key": k, "label": l, "part": p, "class": c, "why": w, "hint": h} for k, l, p, c, w, h in ex["pieces"]],
        decisions=[
            dict(rule=r, question=question, answer=answer,
                 options=[dict(key=k, text=t, code=c, why=w) for k, t, c, w in options])
            for r, question, answer, options in ex["decisions"]
        ],
        code_note=ex["code_note"],
    )
    ref = open(ex["reference"]).read().rstrip() + "\n"
    out.append(f"""
UPDATE design_cases
   SET exercise = {q(json.dumps(body, ensure_ascii=False, indent=1))}::jsonb,
       reference_code = {q(ref)}
 WHERE slug = '{ex['slug']}';
""")
out.append("\nCOMMIT;\n")
open("../../migrations/000035_design_answer_key.up.sql", "w").write("".join(out))
open("../../migrations/000035_design_answer_key.down.sql", "w").write("""BEGIN;
DROP TABLE IF EXISTS design_answers;
ALTER TABLE design_cases DROP COLUMN IF EXISTS exercise, DROP COLUMN IF EXISTS reference_code;
COMMIT;
""")
