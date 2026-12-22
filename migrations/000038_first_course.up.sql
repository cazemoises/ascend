-- Draft of the first season: unpublished, without videos, for the teacher to
-- edit. Exercises are linked only when they exist in this database.
BEGIN;

INSERT INTO courses (slug, title, tagline, description) VALUES (
  'modelagem-e-poo-na-pratica',
  'Modelagem e POO na prática',
  'Pare de só fazer funcionar: aprenda a decidir onde cada coisa fica.',
  $ASC$Para quem já escreve funções e listas em Python e trava na hora de criar classes.

Cada aula tem um vídeo curto e exercícios corrigidos na hora. No fim você modela dois sistemas inteiros, uma conta de cooperativa e o pedido de uma confeitaria, e prova no código que nenhuma regra quebra.$ASC$)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO course_lessons (course_id, ordinal, title, minutes, preview, summary, notes)
SELECT c.id, v.ordinal, v.title, v.minutes, v.preview, v.summary, v.notes
  FROM courses c, (VALUES
  (0, 'De funções soltas a um objeto', 12, true,
   'Quando três funções recebem sempre os mesmos dados, eles querem ficar juntos.',
   $ASC$## O que fica desta aula

- Um objeto junta **dados** e as **ações** que usam esses dados.
- `__init__` guarda o que o objeto precisa lembrar.
- Sinal de que falta uma classe: a mesma lista passando por três funções.

```python
class Estatistica:
    def __init__(self, numeros):
        self.numeros = numeros

    def media(self):
        return sum(self.numeros) / len(self.numeros)
```$ASC$),
  (1, 'Objetos que mudam com o tempo', 12, false,
   'Uma fila que lembra quem chegou primeiro, sem variável global.',
   $ASC$## O que fica desta aula

- O **estado** é o que o objeto lembra entre uma chamada e outra.
- Quem está de fora pede uma ação; não mexe no estado.
- Dois objetos da mesma classe têm estados separados.$ASC$),
  (2, 'A regra mora junto do dado', 15, false,
   'Se todo mundo que usa a classe precisa lembrar de um if, o if está no lugar errado.',
   $ASC$## O que fica desta aula

- A classe **recusa** o que não pode acontecer.
- Primeiro confere tudo, depois altera.
- Uma ação que falha não deixa nada pela metade.$ASC$),
  (3, 'Entidade ou valor?', 15, false,
   'Duas notas de dez reais são iguais. Duas contas com dez reais, não.',
   $ASC$## O que fica desta aula

- **Entidade:** tem identidade. Muda e continua sendo a mesma.
- **Objeto de valor:** é igual a outro quando vale o mesmo, e não muda.
- Pergunta que resolve: "se eu trocar por outro idêntico, alguém percebe?"$ASC$),
  (4, 'Classes que conversam', 15, false,
   'Dividir o trabalho sem que uma classe precise saber tudo da outra.',
   $ASC$## O que fica desta aula

- Cada classe responde pelo que sabe.
- Peça o resultado, não os dados: `pedido.total()` em vez de somar os itens do lado de fora.
- Se mudar uma classe obriga a mudar três, elas sabem demais umas das outras.$ASC$),
  (5, 'Quem cuida do conjunto', 15, false,
   'Um pedido e seus itens mudam juntos, e só o pedido deixa mudar.',
   $ASC$## O que fica desta aula

- Quando várias coisas precisam continuar combinando, uma delas é a **porta de entrada**.
- Devolver a lista interna abre um buraco: devolva uma cópia.
- Em DDD, esse conjunto se chama **agregado**.$ASC$),
  (6, 'Projeto: um cache que esquece', 15, false,
   'Você recebe só as regras. Decide as classes, protege e prova.',
   $ASC$## Antes de escrever

1. O que ele guarda?
2. O que ele sabe fazer?
3. O que nunca pode acontecer?

Responda no papel, depois abra o desafio.$ASC$)
  ) AS v(ordinal, title, minutes, preview, summary, notes)
 WHERE c.slug = 'modelagem-e-poo-na-pratica'
   AND NOT EXISTS (SELECT 1 FROM course_lessons l WHERE l.course_id = c.id);

INSERT INTO course_lesson_items (lesson_id, ordinal, challenge_id, design_case_id)
SELECT l.id, row_number() OVER (PARTITION BY l.id ORDER BY v.position) - 1, ch.id, d.id
  FROM (VALUES
    (0, 0, 'trilha-n3-estatistica-lista', NULL),
    (1, 0, 'trilha-n3-fila-fifo', NULL),
    (2, 0, 'trilha-n4-carrinho-desconto', NULL),
    (2, 1, 'trilha-n5-estoque-validacao', NULL),
    (3, 0, NULL, 'conta-bancaria'),
    (4, 0, 'trilha-n5-fila-multiplos-caixas', NULL),
    (4, 1, 'trilha-n5-votacao-desempate', NULL),
    (5, 0, NULL, 'pedido-confeitaria'),
    (6, 0, 'trilha-n5-cache-capacidade', NULL)
  ) AS v(lesson, position, challenge_slug, case_slug)
  JOIN courses c ON c.slug = 'modelagem-e-poo-na-pratica'
  JOIN course_lessons l ON l.course_id = c.id AND l.ordinal = v.lesson
  LEFT JOIN challenges ch ON ch.slug = v.challenge_slug
  LEFT JOIN design_cases d ON d.slug = v.case_slug
 WHERE num_nonnulls(ch.id, d.id) = 1
ON CONFLICT DO NOTHING;

COMMIT;
