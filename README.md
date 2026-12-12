# Ascend

Plataforma de atividades de programação com submissão de código, avaliação automatizada e laboratórios HTTP.

## Como o sistema se organiza

- [API em Go](api/) atende atividades, listas, submissões, avaliações e salas ao vivo.
- [Judge](judge/) executa avaliações de código.
- [Interface web](web/) reúne a experiência dos participantes.
- [Migrações](migrations/) versionam o schema PostgreSQL.

## Executar localmente

Com Docker e Docker Compose, copie a configuração de exemplo e ajuste as variáveis para o ambiente local.

```bash
cp .env.example .env
docker compose up --build
```

A API é exposta em `http://localhost:9001`. O [Makefile](Makefile) documenta os alvos para migrações e testes.

## Para explorar

- [Laboratórios HTTP](docs/http-workspace.md)
- [Sincronização de salas em tempo real](docs/live-room-sync.md)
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
