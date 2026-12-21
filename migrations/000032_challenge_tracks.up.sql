-- Every challenge now sits in Trilha (challenge_groups) -> Nível
-- (challenge_collections). The two loose Python collections get their own
-- track, levels are named "Nível N — ..." everywhere, and tracks follow the
-- order students meet them in. Matches existing rows by title, so it is a
-- no-op on a database that never had them.
BEGIN;

INSERT INTO challenge_groups (teacher_id, title, ordinal)
SELECT g.teacher_id, 'Python: estruturas e memória', 1
  FROM challenge_groups g
 WHERE g.title = 'Lógica de Programação — Trilha de Evolução'
   AND NOT EXISTS (SELECT 1 FROM challenge_groups WHERE title = 'Python: estruturas e memória')
 LIMIT 1;

UPDATE challenge_groups SET title = 'Lógica de programação', ordinal = 0
 WHERE title = 'Lógica de Programação — Trilha de Evolução';
UPDATE challenge_groups SET ordinal = 2 WHERE title = 'SQL';

UPDATE challenge_collections
   SET title = 'Nível 1 — Listas e matrizes', ordinal = 0, updated_at = now(),
       group_id = (SELECT id FROM challenge_groups WHERE title = 'Python: estruturas e memória')
 WHERE title = '1. Listas e Matrizes (Básico)';
UPDATE challenge_collections
   SET title = 'Nível 2 — Mutabilidade e referências', ordinal = 1, updated_at = now(),
       group_id = (SELECT id FROM challenge_groups WHERE title = 'Python: estruturas e memória')
 WHERE title = '2. Mutabilidade e Referências na Memória';

UPDATE challenge_collections SET title = 'Nível 1 — Básico',        ordinal = 0, updated_at = now() WHERE title = 'SQL Básico';
UPDATE challenge_collections SET title = 'Nível 2 — Intermediário', ordinal = 1, updated_at = now() WHERE title = 'SQL Intermediário';
UPDATE challenge_collections SET title = 'Nível 3 — Avançado',      ordinal = 2, updated_at = now() WHERE title = 'SQL Avançado';

-- Logic levels keep their names; just make ordinals start at 0 within the track.
UPDATE challenge_collections cc SET ordinal = sub.rn - 1
  FROM (SELECT id, row_number() OVER (ORDER BY ordinal) AS rn
          FROM challenge_collections
         WHERE group_id = (SELECT id FROM challenge_groups WHERE title = 'Lógica de programação')) sub
 WHERE cc.id = sub.id;

COMMIT;
