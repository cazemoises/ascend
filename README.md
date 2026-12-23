# Ascend

Plataforma de ensino de programação: desafios corrigidos na hora, cursos gravados com exercícios dentro das aulas, casos de design de domínio e as gravações da mentoria.

## Como o sistema se organiza

| Pasta | O que faz |
| --- | --- |
| [api/](api/) | API em Go: desafios, envios, cursos, turmas, pagamentos (Asaas), design de domínio e aulas do Google Drive |
| [judge/](judge/) | Corrige os envios: compila uma vez e roda cada teste num contêiner isolado e sem rede |
| [web/](web/) | Interface em React. `src/pages` tem uma tela por arquivo, `src/lib` as regras que os testes cobrem, `src/styles` o visual |
| [migrations/](migrations/) | Schema do PostgreSQL. Só acrescentam: a versão anterior precisa rodar no banco novo |
| [openspec/](openspec/) | O que o sistema promete fazer, por assunto |

## Do commit à produção

Um push na `main` passa pelos testes e vai para a homologação, que confere sozinha o acesso aos cursos, o juiz em cada linguagem e uma compra de teste. Produção é o workflow "Publicar em produção", que só aceita o que passou lá. Detalhes: [docs/homologacao.md](docs/homologacao.md) e [docs/deploy.md](docs/deploy.md).

## Executar localmente

Com Docker e Docker Compose, copie a configuração de exemplo e ajuste as variáveis para o ambiente local.

```bash
cp .env.example .env
docker compose up --build
```

`make dev` sobe tudo em `http://localhost:8088/ascend/`. O [Makefile](Makefile) documenta os alvos para migrações e testes.

## Para explorar

- [Jornada de design de domínio](api/internal/design/): casos abertos de DDD/POO em quatro etapas (ler o caso, montar as classes, proteger as regras, escrever o código). Os casos e seus desafios são semeados pela migration `000033`.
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
