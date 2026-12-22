## Why

O Ascend já corrige exercício na hora, tem jornada de design e mostra as aulas gravadas da mentoria. Falta o
que permite vender isso: aulas gravadas para o curso, organizadas em temporadas, cada uma ligada aos seus
exercícios, e acesso só para quem tem. Hoje qualquer pessoa logada vê tudo, inclusive as gravações da mentoria,
que têm voz e rosto de alunos.

## What Changes

- **Cursos (temporadas):** um curso tem aulas em ordem; cada aula tem vídeo, resumo, texto de apoio e exercícios
  (desafios ou casos de design). O professor monta tudo pela tela, em rascunho, e publica quando quiser.
- **Turmas:** a turma diz quais cursos seus alunos acessam. O aluno entra por e-mail, com ou sem data de fim.
  É assim que a assinatura funciona nesta versão.
- **Pedido de acesso:** quem não tem o curso vê a ementa, a aula grátis e as condições de compra, e pede acesso.
  O professor confere o pagamento e aprova, escolhendo a turma e a validade.
- **Exercício exclusivo:** um desafio pode ficar visível só para quem tem um curso que o usa.
- **Gravações da mentoria:** quem está em turmas só vê as gravações se alguma delas permitir.
- **Vídeo no Drive liberado e recolhido sozinho:** o acesso é dado no play e retirado quando a validade acaba.

## Non-goals

- **Cobrança automática.** Depende de escolher um provedor e de conta e chave que só o Cazé pode criar. A
  aprovação de um pedido é o ponto onde um aviso de pagamento vai se encaixar.
- **Criação de conta.** Continua no Pangolin.
- **Proteção contra gravação de tela.** Nenhum player impede.
- **Certificado, comentários e liberação de aulas por data.**

## Capabilities

### New Capabilities
- `courses`: cursos, aulas, exercícios da aula, progresso e pedido de acesso
- `classes`: turmas, membros, validade e aprovação de pedidos

### Modified Capabilities
- `challenges-crud`: desafio exclusivo de curso
- `class-recordings`: quem vê as gravações da mentoria

## Impact

- **Banco:** `000037_courses` (só acrescenta) e `000038_first_course` (rascunho da primeira temporada)
- **API:** pacote novo `api/internal/courses`; `lessons` ganha a retirada de acessos vencidos
- **Tela:** `/cursos`, `/cursos/:slug`, `/cursos/:slug/aulas/:id`, edição do curso e `/turmas`
