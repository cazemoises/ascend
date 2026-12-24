-- Test data for staging: invented people, each in one situation worth
-- checking, and a course to buy. Dates are relative to today, so it never
-- goes stale. Described for the tester in docs/homologacao.md.
BEGIN;

CREATE TEMP TABLE hoje AS SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS d;

INSERT INTO users (email, password_hash, role)
SELECT v.name || '@example.com', '!teste', v.role FROM (VALUES
  ('professor',         'teacher'),
  ('mentorado',         'student'),
  ('assinante',         'student'),
  ('vence-hoje',        'student'),
  ('vencido-ontem',     'student'),
  ('comprou-uma-vez',   'student'),
  ('pediu-acesso',      'student'),
  ('visitante',         'student')
) AS v(name, role);

-- The owner of the trails isn't copied from production.
UPDATE challenge_groups SET teacher_id = (SELECT id FROM users WHERE email = 'professor@example.com');
UPDATE challenge_collections SET teacher_id = (SELECT id FROM users WHERE email = 'professor@example.com');

-- --- challenges: small ones, so the judge can be checked in a second --------
INSERT INTO challenges (slug, title, description, difficulty) VALUES
  ('teste-soma', 'Teste: soma de dois números', E'Leia dois inteiros, um por linha, e imprima a soma.', 'easy'),
  ('teste-so-no-curso', 'Teste: o dobro (só no curso)', E'Leia um inteiro e imprima o dobro.', 'easy')
ON CONFLICT (slug) DO NOTHING;
UPDATE challenges SET course_only = true WHERE slug = 'teste-so-no-curso';
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal)
SELECT c.id, v.input, v.output, v.sample, v.n FROM (VALUES
  ('teste-soma', E'2\n3\n', '5', true, 0),
  ('teste-soma', E'-10\n4\n', '-6', false, 1),
  ('teste-so-no-curso', E'21\n', '42', true, 0)
) AS v(slug, input, output, sample, n) JOIN challenges c ON c.slug = v.slug;

-- --- courses ----------------------------------------------------------------
INSERT INTO courses (slug, title, tagline, description, offer, price_cents, billing, published) VALUES
  ('teste-assinatura', 'Teste: curso por assinatura', 'Para testar compra, renovação e cancelamento.',
   E'Curso inventado, só existe em homologação.', E'Todas as aulas e exercícios corrigidos na hora.', 5990, 'monthly', true),
  ('teste-compra-unica', 'Teste: curso de compra única', 'Paga uma vez, fica para sempre.',
   E'Curso inventado, só existe em homologação.', '', 19900, 'once', true),
  ('teste-sem-preco', 'Teste: curso sem preço', 'Aqui a pessoa pede acesso e o professor aprova.',
   E'Curso inventado, só existe em homologação.', E'Fale comigo antes de pedir acesso.', NULL, 'monthly', true),
  ('teste-rascunho', 'Teste: curso em rascunho', 'Nenhum aluno pode ver este.', '', '', 5990, 'monthly', false);

INSERT INTO course_lessons (course_id, ordinal, title, summary, notes, minutes, video_kind, video_ref, preview, published)
SELECT c.id, v.n, v.title, v.summary, v.notes, v.minutes, v.kind, v.ref, v.preview, v.published
  FROM courses c CROSS JOIN (VALUES
    (0, 'Aula grátis', 'Abre para qualquer pessoa.', E'## Texto da aula\n\nCom **negrito** e código:\n\n```python\nprint("oi")\n```', 10, 'youtube', 'aqz-KE-bpKQ', true,  true),
    (1, 'Aula paga com exercícios', 'Só abre para quem tem o curso.', 'Resolva os dois exercícios.',                                    12, 'youtube', 'aqz-KE-bpKQ', false, true),
    (2, 'Aula paga sem vídeo', 'Só texto.', 'Esta aula não tem vídeo de propósito.',                                                      5, NULL,      NULL,          false, true),
    (3, 'Aula em rascunho', 'Nenhum aluno pode ver.', '',                                                                                 5, NULL,      NULL,          false, false)
  ) AS v(n, title, summary, notes, minutes, kind, ref, preview, published)
 WHERE c.slug LIKE 'teste-%';

INSERT INTO course_lesson_items (lesson_id, ordinal, challenge_id)
SELECT l.id, v.n, ch.id
  FROM (VALUES (0, 'teste-soma'), (1, 'teste-so-no-curso')) AS v(n, slug)
  JOIN challenges ch ON ch.slug = v.slug
  JOIN course_lessons l ON l.ordinal = 1
  JOIN courses c ON c.id = l.course_id AND c.slug = 'teste-assinatura';

-- The from-scratch course comes from production as a draft; here it is open.
UPDATE courses SET published = true WHERE slug = 'programacao-do-zero';
UPDATE course_lessons SET published = true WHERE course_id = (SELECT id FROM courses WHERE slug = 'programacao-do-zero');

-- --- classes ----------------------------------------------------------------
-- Production's schema comes without its rows, so "Mentoria" is made here.
INSERT INTO classes (name, sees_recordings, buyers_of) VALUES
  ('Mentoria', true, NULL),
  ('Turma de teste', false, NULL),
  ('Compradores: Teste: curso por assinatura', false, (SELECT id FROM courses WHERE slug = 'teste-assinatura')),
  ('Compradores: Teste: curso de compra única', false, (SELECT id FROM courses WHERE slug = 'teste-compra-unica'));
INSERT INTO class_courses (class_id, course_id) SELECT id, buyers_of FROM classes WHERE buyers_of IS NOT NULL
UNION ALL SELECT k.id, c.id FROM classes k, courses c WHERE k.name = 'Turma de teste' AND c.slug = 'teste-sem-preco';

INSERT INTO class_members (class_id, email, expires_on)
SELECT k.id, v.name || '@example.com', hoje.d + v.days FROM hoje, (VALUES
  ('Mentoria', 'mentorado', NULL::int),
  ('Compradores: Teste: curso por assinatura', 'assinante', 20),
  ('Compradores: Teste: curso por assinatura', 'vence-hoje', 0),
  ('Compradores: Teste: curso por assinatura', 'vencido-ontem', -1),
  ('Compradores: Teste: curso de compra única', 'comprou-uma-vez', NULL)
) AS v(class, name, days) JOIN classes k ON k.name = v.class;

INSERT INTO course_requests (course_id, user_id)
SELECT c.id, u.id FROM courses c, users u WHERE c.slug = 'teste-sem-preco' AND u.email = 'pediu-acesso@example.com';

-- --- some history -----------------------------------------------------------
INSERT INTO submissions (challenge_id, user_id, language, source_code, status, passed_count, total_test_cases, exec_time_ms, created_at)
SELECT c.id, u.id, 'python', v.code, v.status, v.passed, 2, 40, now() - v.ago
  FROM (VALUES
    ('mentorado', 'print(int(input()) - int(input()))', 'wrong_answer', 0, interval '2 days'),
    ('mentorado', 'print(int(input()) + int(input()))', 'accepted',     2, interval '1 day'),
    ('assinante', 'print(int(input()) + int(input()))', 'accepted',     2, interval '3 hours')
  ) AS v(name, code, status, passed, ago)
  JOIN users u ON u.email = v.name || '@example.com' JOIN challenges c ON c.slug = 'teste-soma';

INSERT INTO course_lessons_done (lesson_id, user_id)
SELECT l.id, u.id FROM course_lessons l JOIN courses c ON c.id = l.course_id, users u
 WHERE c.slug = 'teste-assinatura' AND l.ordinal = 0 AND u.email = 'assinante@example.com';

COMMIT;
