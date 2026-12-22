## Context

Uma pessoa mantém o sistema, numa VM. O login é do Pangolin: a API recebe só o e-mail. A versão antiga roda com o
banco novo durante o deploy, então a migration só acrescenta.

## Decisions

### 1. Uma regra de acesso, no banco

`has_course_access(email, course)` é a única definição de "tem o curso": está numa turma que inclui o curso e a
validade não passou (data de São Paulo, inclusive o último dia). Listagem, aula, play, desafio exclusivo e a
retirada de acesso no Drive usam a mesma função. Regra repetida em Go e SQL divergiria, e o erro seria dar
conteúdo pago de graça.

### 2. Membro por e-mail, não por usuário

O usuário só existe depois do primeiro login. Por e-mail, o professor cadastra a turma antes disso.

### 3. Validade no membro, e não uma tabela de assinaturas

Assinar é ter uma data de fim que avança. Quando houver cobrança automática, ela só atualiza essa data.

### 4. Quem não está em turma nenhuma continua como hoje

Vê os desafios comuns e as gravações da mentoria. O contrário (fechar tudo por padrão) tiraria o acesso dos
alunos atuais no dia do deploy. O custo: um comprador só deixa de ver as gravações depois de entrar numa turma.
Por isso a tela de turmas orienta a cadastrar antes de convidar.

### 5. Vídeo: Drive ou YouTube não listado

A tela aceita o link e a API guarda tipo e código. O Drive já dá acesso por e-mail e agora recolhe. O YouTube não
listado serve para a aula grátis: o link pode ser repassado, e a tela diz isso. Um provedor de vídeo pago entra
como um terceiro tipo.

### 6. Retirada por varredura

A cada 15 minutos a API retira os acessos do Drive que não valem mais. Uma varredura cobre validade vencida,
membro removido, curso despublicado e vídeo trocado, sem um gatilho para cada caso. É idempotente: durante um
deploy, as duas versões podem rodá-la.

### 7. Pacote próprio

`courses` tem tipos, consultas e rotas juntos, como `lessons`. O `store` já é grande.

## Risks

- **O e-mail do login precisa ser uma conta Google** para o vídeo do Drive abrir. Já é assim nas gravações.
- **Marcar um desafio existente como exclusivo** o esconde de quem já o usava. A tela avisa.
