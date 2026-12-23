# Deploy sem queda

Como o Ascend troca de versão com gente usando, e como levar isso para outro projeto.

## O caminho de um pedido

```
Pangolin → Caddy do portal → gateway → api-blue  ou api-green  → Postgres, Redis
                                     → web-blue  ou web-green
```

Só uma cor fica no ar. O gateway é o único container que nunca é trocado. O Caddy do portal o chama
pelos nomes `ascend-web-1` e `ascend-api-1`.

## Do push à produção

1. **Testes.** Se falharem, para aqui.
2. **Imagens.** São montadas no GitHub, não na VM, e guardadas com o commit como nome.
3. **Homologação** recebe a versão e passa pelo teste de fumaça ([homologacao.md](homologacao.md)).
4. **Produção, quando você mandar.** Actions → Publicar em produção → Run workflow. Usa as mesmas imagens e recusa
   um commit que não passou em homologação.

## O que acontece numa publicação

1. **Backup** do banco em `~/backups/ascend` (ficam os 14 últimos de publicação e os 14 diários).
2. **A versão nova sobe na outra cor.** A API aplica as migrations e só então fica saudável. Se ela não
   ficar saudável, é removida e a antiga continua atendendo.
3. **O tráfego passa para a nova.** A antiga avisa que está saindo, espera o gateway perceber, termina os
   pedidos em andamento e é removida.
4. **O juiz** termina as correções que já pegou. As novas esperam na fila do Redis.

Durante a troca, uma sonda visita o site dez vezes por segundo. O log do deploy termina com a contagem:
`availability during the deploy: 280 visits, 0 failed`.

## Qual versão está no ar

Logado como professor, o canto superior direito mostra o commit e leva a ele no GitHub. Se a tela e a API
estiverem em commits diferentes, aparecem os dois: recarregue a página; se continuar, o deploy parou no meio.

## Voltar para uma versão anterior

No GitHub: Actions → Publicar em produção → Run workflow, com o SHA completo do commit e `rollback` marcado. É o mesmo processo, também
sem queda. O banco não volta junto, e não precisa, por causa da regra abaixo.

## Migrations

Durante o deploy, a versão antiga roda com o banco já migrado. Por isso, uma migration **só acrescenta**.
Para renomear ou remover uma coluna, são deploys separados:

1. criar a coluna nova e escrever nas duas;
2. ler só da nova;
3. remover a antiga, com `-- contract: unused since <commit>` no arquivo.

A CI barra `DROP`, `RENAME`, troca de tipo e `SET NOT NULL` sem essa linha.

O mesmo vale entre a tela e a API: um campo novo é opcional até a versão antiga sair do ar.

## O que isto não cobre

- **A VM é uma só.** Se ela reiniciar ou o Docker parar, o site cai até voltar (os containers sobem sozinhos).
- **Postgres e Redis** têm uma instância cada. Mudar a imagem ou a configuração deles derruba o site por
  alguns segundos: faça fora do horário de aula.
- **Mudar o gateway no `docker-compose.yml`** exige recriá-lo, e são uns 2 s fora do ar. O deploy avisa e não faz
  sozinho: rode o workflow à mão com `recreate_gateway`. Mudar o `Caddyfile` não tem esse custo.
- **O portal e o Pangolin** ficam na frente e têm o próprio deploy.
- **Backup diário** às 4h23 (workflow "Backup diário"): copia o banco, restaura a cópia num banco descartável e
  compara. Se falhar, ou se o disco passar de 90%, o GitHub manda e-mail. O GitHub desliga agendamentos de um
  repositório público depois de 60 dias sem commit.
- **O backup fica na mesma VM.** Copie para fora de tempos em tempos.

### Restaurar um backup

Na VM, com o site parado para ninguém escrever durante a troca. O banco atual é guardado com outro nome, não apagado:

```bash
cd ~/backups/ascend && ls -t | head            # escolha o arquivo
docker stop $(docker ps -qf name='^ascend-(api|judge)')
docker exec -i ascend-postgres-1 sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "ALTER DATABASE $POSTGRES_DB RENAME TO antes_de_restaurar" -c "CREATE DATABASE $POSTGRES_DB"'
gunzip -c ARQUIVO.sql.gz | docker exec -i ascend-postgres-1 sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker start $(docker ps -aqf name='^ascend-(api|judge)' -f status=exited)
```

## Levar para outro projeto

- [ ] Um gateway fixo na frente, com checagem de saúde a cada segundo e nova tentativa quando a conexão é recusada.
- [ ] `/readyz` diz "pode mandar tráfego" e falha assim que o processo recebe SIGTERM. Não consulta banco nem fila.
- [ ] No SIGTERM: falhar o `/readyz`, esperar 5 s, parar de aceitar, terminar o que está em andamento.
- [ ] O nginx não sabe fazer isso: o deploy o marca como "saindo" 4 s antes de parar o container.
- [ ] `stop_grace_period` maior que essa soma.
- [ ] Processos de fila terminam o que pegaram, e ao subir recuperam o que ficou perdido.
- [ ] Imagens montadas fora do servidor, com o commit como nome, só depois dos testes.
- [ ] Migrations que só acrescentam, com a CI conferindo.
- [ ] Arquivos com hash no nome ficam disponíveis por semanas depois de trocados.
- [ ] Nenhuma porta publicada além de `127.0.0.1`.
- [ ] Homologação com o mesmo compose e o mesmo script, outro nome de projeto, e produção por clique.
- [ ] Um deploy por vez, com sonda medindo falhas e rollback pelo mesmo caminho.

Para copiar: `docker/gateway/`, `scripts/deploy/`, `scripts/hom/`, `docker-compose.hom.yml`, `.github/workflows/`, o bloco `x-api`/`x-web` do
`docker-compose.yml`, `api/internal/handler/ready.go` e o fim do `main` em `api/cmd/server/main.go`.
