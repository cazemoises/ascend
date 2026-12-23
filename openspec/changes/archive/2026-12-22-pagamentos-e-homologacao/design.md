## Decisions

### 1. Asaas
Sem mensalidade, aceita pessoa física, tem assinatura e um ambiente de testes separado. No Mercado Pago o Pix custa
menos, mas o teste usa contas falsas dentro da conta real.

### 2. A página de pagamento é do Asaas
O Ascend manda nome e CPF para o Asaas (exigência deles) e não guarda nem registra em log nenhum dos dois. Dado de
cartão nunca passa por aqui.

### 3. O Ascend pergunta, não acredita
O estado de uma compra vem sempre de uma consulta à API do Asaas. O webhook só diz "olhe esta compra agora": um aviso
repetido, fora de ordem ou forjado não abre nada. Se o webhook não chegar, uma conciliação periódica faz o mesmo, e por
isso o Ascend funciona sem abrir rota no Pangolin.

### 4. Pagar é ter uma data de fim que avança
Pagou o mês que vence no dia D: acesso até D + 1 mês + 3 dias de folga. Só a mudança dessa data escreve na turma
"Compradores: <curso>", então um ajuste à mão do professor vale até o próximo pagamento. Estorno encerra.

### 5. Uma compra aberta por pessoa e curso
Garantido por índice. Antes de criar no Asaas, procura pelo `externalReference`: clique duplo ou resposta perdida não
viram duas assinaturas. Quem não paga em 7 dias, ou fica 30 dias sem renovar, tem a cobrança cancelada.

### 6. Homologação em /ascend-hom, só para professor
Fica no mesmo domínio, então o Pangolin já exige login. Como os alunos têm esse login e lá um testador pode ser qualquer
pessoa, a API só aceita quem é professor em produção; o deploy lê essa lista do banco de produção. A mesma imagem serve
os dois caminhos: só o `index.html` conhece o endereço, e o container o ajusta ao subir.

### 7. Massa sem dado pessoal
O banco de homologação recebe de produção uma lista fechada de tabelas de conteúdo (desafios, casos, cursos). Usuário,
envio e turma são inventados. Tabela nova fica de fora até alguém incluir.

### 8. Mesma imagem nos dois ambientes
Produção não monta nada: usa a imagem do commit que passou em homologação. O que muda é configuração.
