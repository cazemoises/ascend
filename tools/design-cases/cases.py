# Source of truth for the seeded design cases; gen_migration.py turns it into SQL.
CONTA = dict(
    slug="conta-bancaria",
    title="Conta bancária da cooperativa",
    summary="Entidades, objetos de valor e um saldo que ninguém consegue burlar.",
    context=(
        "Uma pequena cooperativa de crédito quer um sistema simples de [[conta|contas]]. "
        "Cada conta pertence a um [[cliente|cliente]] e é identificada pelo seu [[numero|número]], que nunca muda.\n\n"
        "O [[saldo|saldo]] é guardado em centavos, como um [[dinheiro|valor em dinheiro]]. "
        "O cliente pode [[depositar|depositar]], [[sacar|sacar]] e [[transferir|transferir]] para outra conta. "
        "[[nao_negativo|O saldo nunca pode ficar negativo]] e [[valor_positivo|toda movimentação precisa ter valor maior que zero]].\n\n"
        "Quando a cooperativa suspeita de fraude, ela [[bloquear|bloqueia]] a conta: "
        "[[bloqueada|uma conta bloqueada não recebe nem envia dinheiro]]. "
        "[[conserva|Uma transferência nunca cria nem some com dinheiro]]: o que sai de uma conta entra na outra.\n\n"
        "A cooperativa também tem uma [[agencia|agência]] com endereço e horário de funcionamento, "
        "mas isso não interfere nas movimentações."
    ),
    concepts=[
        ("conta", ["entidade"], "Tem identidade própria (o número) e muda de estado ao longo do tempo."),
        ("cliente", ["entidade"], "É alguém específico, não só um conjunto de valores; dois clientes com o mesmo nome continuam diferentes."),
        ("numero", ["atributo"], "É o que identifica a conta. Por isso nunca muda depois de criado."),
        ("saldo", ["atributo"], "Estado interno da conta. Só deve mudar através dos comportamentos, nunca por atribuição direta."),
        ("dinheiro", ["objeto_de_valor"], "Dois valores de R$ 10,00 são o mesmo valor: importa o que ele vale, não quem ele é."),
        ("depositar", ["acao"], "Comportamento da conta que altera o saldo respeitando as regras."),
        ("sacar", ["acao"], "Comportamento da conta; é aqui que a regra do saldo não negativo é protegida."),
        ("transferir", ["acao"], "Envolve duas contas e precisa ser tudo ou nada."),
        ("bloquear", ["acao"], "Muda o estado da conta e passa a impedir movimentações."),
        ("nao_negativo", ["regra"], "Invariante: precisa valer depois de qualquer operação."),
        ("valor_positivo", ["regra"], "Validação de entrada que toda movimentação aplica."),
        ("bloqueada", ["regra"], "Restrição que depende do estado da conta."),
        ("conserva", ["regra"], "Invariante entre duas contas: a soma dos saldos não muda numa transferência."),
        ("agencia", ["fora"], "Existe no negócio, mas não participa de nenhuma regra das movimentações. Fica fora deste modelo."),
    ],
    rules=[
        ("r1", "O saldo nunca fica negativo."),
        ("r2", "Toda movimentação tem valor maior que zero."),
        ("r3", "Conta bloqueada não recebe nem envia dinheiro."),
        ("r4", "Transferência não cria nem some com dinheiro."),
        ("r5", "O número da conta nunca muda."),
    ],
    challenge=dict(
        slug="design-conta-bancaria",
        title="Conta bancária: prove as invariantes",
        description=(
            "Implemente a classe `Conta` do caso **Conta bancária da cooperativa**.\n\n"
            "Os testes não olham *como* você desenhou a classe: eles tentam quebrar as regras de negócio. "
            "Cada linha de teste é uma operação; a saída esperada é `ok`, o saldo pedido, ou `erro: NomeDaExcecao`.\n\n"
            "- Valores em centavos (`int`).\n"
            "- Valor zero ou negativo → `ValueError`.\n"
            "- Saque ou transferência maior que o saldo → `SaldoInsuficiente`, sem alterar nada.\n"
            "- Conta bloqueada (origem **ou** destino) → `ContaBloqueada`, sem alterar nada.\n"
            "- Ninguém de fora consegue mudar `saldo` nem `numero` por atribuição (`conta.saldo = 999` precisa falhar)."
        ),
        stub="conta_stub.py", harness="conta_harness.py", cases="conta_cases.json",
    ),
)

PEDIDO = dict(
    slug="pedido-confeitaria",
    title="Pedido da confeitaria",
    summary="Composição: um pedido que é dono dos seus itens, e um preço que é só um valor.",
    context=(
        "A [[confeitaria|confeitaria]] recebe [[pedido|pedidos]] pelo WhatsApp. Cada pedido tem um "
        "[[numero_pedido|número]] e uma lista de [[item|itens]]; cada item diz qual [[produto|produto]] e a "
        "[[quantidade|quantidade]].\n\n"
        "Um produto tem código, nome e [[preco|preço]]. O preço é guardado em centavos e "
        "[[preco_igual|dois preços com o mesmo valor são o mesmo preço]].\n\n"
        "A atendente pode [[adicionar|adicionar]] e [[remover|remover]] itens e, no fim, [[fechar|fechar]] o pedido. "
        "[[nao_vazio|Pedido sem itens não pode ser fechado]], [[fechado_imutavel|pedido fechado não muda mais]] e "
        "[[qtd_positiva|a quantidade de um item é sempre pelo menos 1]]. "
        "[[mesmo_produto|Adicionar de novo um produto que já está no pedido aumenta a quantidade]] em vez de criar outra linha. "
        "O [[total|total]] é a soma de preço vezes quantidade.\n\n"
        "A dona quer, um dia, mandar [[cupom|cupons de desconto]] pelo Instagram, mas isso fica para depois."
    ),
    concepts=[
        ("confeitaria", ["fora"], "É o contexto do negócio, não um objeto que o sistema de pedidos precisa modelar."),
        ("pedido", ["entidade"], "Tem número, muda ao longo do tempo (aberto → fechado) e é dono dos seus itens."),
        ("numero_pedido", ["atributo"], "Identifica o pedido."),
        ("item", ["objeto_de_valor", "entidade"], "Só existe dentro do pedido (composição). Dá para modelar como objeto de valor (produto + quantidade, trocado quando muda) ou como entidade interna do pedido; os dois são defensáveis."),
        ("produto", ["entidade"], "Tem código próprio e existe independente de qualquer pedido (associação, não composição)."),
        ("quantidade", ["atributo"], "Parte do item, com a regra de ser pelo menos 1."),
        ("preco", ["objeto_de_valor"], "Vale pelo que é: dois preços de R$ 3,50 são iguais. Deve ser imutável."),
        ("preco_igual", ["regra"], "Igualdade por valor é o que caracteriza um objeto de valor."),
        ("adicionar", ["acao"], "Comportamento do pedido; é onde a regra do mesmo produto é aplicada."),
        ("remover", ["acao"], "Comportamento do pedido."),
        ("fechar", ["acao"], "Muda o estado do pedido de forma definitiva."),
        ("nao_vazio", ["regra"], "Condição para fechar."),
        ("fechado_imutavel", ["regra"], "Depois de fechado, nenhum comportamento pode alterar o pedido."),
        ("qtd_positiva", ["regra"], "Invariante de cada item."),
        ("mesmo_produto", ["regra"], "Regra de negócio sobre como itens se combinam."),
        ("total", ["acao", "atributo"], "É calculado a partir dos itens; pode ser um método (calcular) ou um atributo derivado, nunca um valor guardado à parte que pode ficar desatualizado."),
        ("cupom", ["fora"], "Ideia futura. Modelar agora seria adivinhar regras que ninguém definiu."),
    ],
    rules=[
        ("r1", "Pedido sem itens não pode ser fechado."),
        ("r2", "Pedido fechado não muda mais."),
        ("r3", "A quantidade de um item é sempre pelo menos 1."),
        ("r4", "Adicionar um produto que já está no pedido aumenta a quantidade."),
        ("r5", "Preço não é negativo e dois preços de mesmo valor são iguais."),
    ],
    challenge=dict(
        slug="design-pedido-confeitaria",
        title="Pedido da confeitaria: prove as invariantes",
        description=(
            "Implemente `Preco`, `Produto` e `Pedido` do caso **Pedido da confeitaria**.\n\n"
            "Os testes tentam quebrar as regras de negócio. A saída esperada de cada operação é `ok`, o valor pedido, "
            "ou `erro: NomeDaExcecao`.\n\n"
            "- `Preco` é objeto de valor: centavos (`int`), nunca negativo (`ValueError`), imutável (`preco.centavos = 1` falha) e igual a outro `Preco` de mesmo valor.\n"
            "- `Pedido.itens` devolve tuplas `(codigo, quantidade)` e não permite que quem está de fora altere o pedido por ela.\n"
            "- Quantidade menor que 1 → `ValueError`. Fechar vazio → `PedidoVazio`. Mexer em pedido fechado → `PedidoFechado`."
        ),
        stub="pedido_stub.py", harness="pedido_harness.py", cases="pedido_cases.json",
    ),
)

CASES = [CONTA, PEDIDO]
