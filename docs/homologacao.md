# Homologação: como testar antes de publicar

Homologação é uma cópia do Ascend na mesma VM, com banco, fila e juiz próprios. O dinheiro é de mentira e as pessoas são
inventadas.

**Endereço: https://moises-server.learnops.duckdns.org/ascend-hom/**

Só entra quem é professor em produção. Os alunos usam o mesmo login do portal e recebem um 403.

## O caminho de uma mudança

```
git push  →  testes  →  homologação  →  você confere  →  Publicar em produção  →  no ar
```

O push nunca mexe em produção.

## Preparar (uma vez só)

**1. Chave do Asaas de testes**

1. Crie a conta em https://sandbox.asaas.com. O código de ativação lá é `000000`.
2. No menu do usuário: Integrações → Chaves de API → gerar.
3. **No seu computador**, guarde a chave no GitHub. O comando pede o valor sem mostrar na tela:

```
gh secret set ASAAS_API_KEY_HOM --repo cazemoises/ascend
```

Sem a chave tudo funciona, mas os cursos com preço mostram "Pedir acesso". Depois de guardar, faça um push ou rode de novo
o último workflow "Homologação".

**2. Vídeo do Drive (opcional)**

Crie no Drive uma pasta só para testes, compartilhe com a service account como Editora e guarde o ID em
`GDRIVE_FOLDER_ID_HOM`. Não use a pasta das aulas de verdade.

## Abrir

https://moises-server.learnops.duckdns.org/ascend-hom/, com o seu login de sempre. A etiqueta "hom" ao lado do nome diz que é
homologação. Embaixo do menu, "Testando como" troca quem você é.

Se o portal estiver fora do ar, **no seu computador**: `ssh -N -L 8089:127.0.0.1:8089 vm` e abra
http://localhost:8089/ascend-hom/.

## A massa

| Pessoa | Situação | O que deve acontecer |
|---|---|---|
| professor | dá aula | vê tudo, edita, aprova |
| mentorado | turma Mentoria | vê as gravações, não vê aula paga |
| assinante | acesso por mais 20 dias, 1 aula concluída | abre o curso por assinatura |
| vence-hoje | último dia é hoje | ainda abre |
| vencido-ontem | último dia foi ontem | aula paga fechada, oferta aparece |
| comprou-uma-vez | compra única | abre o outro curso, sem data de fim |
| pediu-acesso | pedido esperando | aparece para o professor em "acessos" |
| visitante | sem nada | só a aula grátis |

| Curso | Para testar |
|---|---|
| Teste: curso por assinatura | R$ 59,90 por mês, com exercícios |
| Teste: curso de compra única | R$ 199,00 |
| Teste: curso sem preço | pedir acesso e aprovar |
| Teste: curso em rascunho | nenhum aluno pode ver |
| Programação do zero | aulas com exercício na própria página; a primeira é grátis |

Os desafios e os seus cursos vêm de produção. Aluno, envio e turma, nunca.

**Zerar:** Actions → Homologação → Run workflow. As datas são refeitas a partir de hoje.

## Roteiro (uns 15 minutos)

Uma parte já é conferida sozinha a cada push: quem abre o quê, o juiz com Python e C#, e uma compra completa no Asaas de
testes (pagar, abrir, estornar, cancelar). Confira à mão:

**Comprar**
1. Seja `visitante` e abra "Teste: curso por assinatura". A aula paga tem cadeado.
2. Preencha um nome e o CPF de teste `529.982.247-25`. Clique em Assinar e depois em Pagar.
3. Na página do Asaas, pague com cartão: `4539 6560 4839 2220`, validade futura e CVV qualquer.
4. Volte para a aba do Ascend. Em alguns segundos o curso abre sozinho.

**Cartão recusado**
5. Zere a massa ou use "Outro e-mail" para ser alguém novo. Repita com `4916 5613 5824 0741`. O curso continua fechado.

**Cancelar e estornar**
6. Como quem comprou, clique em Cancelar assinatura. O curso continua aberto até o fim do período.
7. Compre com outra pessoa e estorne a cobrança no painel do Asaas. O acesso fecha em até 6 horas, ou na hora com o webhook.

**Aprovar à mão**
8. Seja `professor`, abra "acessos", aprove `pediu-acesso` na Turma de teste. Troque para ela e abra o curso sem preço.

**Montar**
9. Como `professor`, crie um curso com preço, uma aula, publique e veja como `visitante`.

**Celular**
10. No Chrome, F12 e o ícone de celular. Refaça a compra.

## Publicar em produção

1. Actions → **Publicar em produção** → Run workflow. Deixe a versão em branco para levar o último commit da main.
2. No Ascend, como professor, confira o commit no canto superior direito.

**Voltar atrás:** o mesmo botão, com o SHA completo do commit antigo e "rollback" marcado.

## Cobrar de verdade

1. Crie a conta em https://www.asaas.com e espere a aprovação dos documentos.
2. **No seu computador**:

```
gh secret set ASAAS_API_KEY --repo cazemoises/ascend
```

3. Publique em produção. Ponha preço no curso e compre você mesmo com um valor baixo (o mínimo é R$ 5,00). Depois estorne no
   painel do Asaas.

**Webhook (opcional).** Sem ele, o Ascend pergunta ao Asaas: a cada 5 segundos para quem está na tela de pagamento, a cada 5
minutos para compra em aberto e a cada 6 horas para quem já assina. Com ele, estorno e renovação aparecem na hora. Precisa que
o Pangolin deixe passar sem login **só** o endereço `/ascend/api/v1/payments/webhook`. No Asaas, use esse endereço, eventos de
cobrança e um token de 32 caracteres ou mais, guardado também em `ASAAS_WEBHOOK_TOKEN`.

## Limites

- Homologação divide a VM com produção. Tem teto de CPU e memória, mas não faça teste de carga nela em horário de aula.
- Os dois ambientes leem o `docker/gateway/Caddyfile` da mesma pasta na VM. Uma mudança nele que ainda não foi publicada só chega à
  produção se o gateway reiniciar antes: publique logo ou desfaça.
- Quem compra ainda precisa de um login no Pangolin.
