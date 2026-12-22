# Ascend

Plataforma da mentoria de programação: desafios com avaliação automatizada e as aulas gravadas da turma.

## Como o sistema se organiza

- [API em Go](api/) atende desafios, submissões, progresso dos alunos, a jornada de design de domínio e as aulas gravadas (Google Drive).
- [Judge](judge/) executa avaliações de código.
- [Interface web](web/) reúne a experiência dos participantes.
- [Migrações](migrations/) versionam o schema PostgreSQL.

## Executar localmente

Com Docker e Docker Compose, copie a configuração de exemplo e ajuste as variáveis para o ambiente local.

```bash
cp .env.example .env
docker compose up --build
```

`make dev` sobe tudo em `http://localhost:8088/ascend/`. Produção e deploy: [docs/deploy.md](docs/deploy.md). O [Makefile](Makefile) documenta os alvos para migrações e testes.

## Para explorar

- [Jornada de design de domínio](api/internal/design/): casos abertos de DDD/POO em quatro etapas (ler e classificar, modelar, provar as regras em código, revisar colegas). Os casos e seus desafios são semeados pela migration `000033`.
- [Testes de integração da API](api/internal/handler/)

## Referência técnica

### Pool de conexões da API

A API limita o pool PostgreSQL a 20 conexões abertas e 5 ociosas por processo.
`DB_MAX_OPEN_CONNS` e `DB_MAX_IDLE_CONNS` aceitam inteiros positivos para ajustar
esses limites; conexões ociosas expiram após 5 minutos. Dimensione a soma dos
pools de todas as réplicas abaixo do limite do PostgreSQL, reservando conexões
para o judge, migrações e administração. Picos aguardam uma conexão livre.
Falhas na identificação registram `identity lookup failed`, com `request_id` e
`sqlstate`, sem email ou detalhes SQL. SQLSTATE `53300` indica excesso de conexões;
os logs são necessários para confirmar se essa foi a causa de um erro 500.

Contas provisionadas pelo Pangolin usam um marcador aleatório inválido como
hash de senha na coluna legada; não calculam bcrypt no primeiro acesso.
