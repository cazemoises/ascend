-- Design journey (DDD/POO): open-ended cases worked in four steps
-- (mark concepts in the story, model classes, prove the rules in code,
-- review a colleague's model). Seeds the first two cases and their
-- invariant-checking Python challenges.
BEGIN;

CREATE TABLE design_cases (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  summary      TEXT NOT NULL DEFAULT '',
  -- Markdown with [[key|texto]] spans the student classifies in step 1.
  context      TEXT NOT NULL,
  -- [{key, accept: [kind...], why}] — accepted kinds per span.
  concepts     JSONB NOT NULL CHECK (jsonb_typeof(concepts) = 'array'),
  -- [{key, text}] — rules every model must place somewhere (step 2).
  rules        JSONB NOT NULL CHECK (jsonb_typeof(rules) = 'array'),
  challenge_id UUID NULL REFERENCES challenges(id) ON DELETE SET NULL,
  ordinal      INT NOT NULL DEFAULT 0,
  published    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE design_marks (
  case_id    UUID NOT NULL REFERENCES design_cases(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  marks      JSONB NOT NULL CHECK (jsonb_typeof(marks) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, student_id)
);

CREATE TABLE design_models (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id      UUID NOT NULL REFERENCES design_cases(id) ON DELETE CASCADE,
  student_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model        JSONB NOT NULL CHECK (jsonb_typeof(model) = 'object'),
  submitted_at TIMESTAMPTZ NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (case_id, student_id)
);

CREATE TABLE design_reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id    UUID NOT NULL REFERENCES design_models(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_design_reviews_model ON design_reviews (model_id, created_at);

-- Track for the "prove it in code" challenges, owned by the same teacher as
-- the existing tracks (skipped on a database without them).
INSERT INTO challenge_groups (teacher_id, title, ordinal)
SELECT teacher_id, 'Design de domínio', 3 FROM challenge_groups
 WHERE title = 'Lógica de programação'
   AND NOT EXISTS (SELECT 1 FROM challenge_groups WHERE title = 'Design de domínio')
 LIMIT 1;
INSERT INTO challenge_collections (teacher_id, title, ordinal, group_id)
SELECT teacher_id, 'Nível 1 — Invariantes', 0, id FROM challenge_groups
 WHERE title = 'Design de domínio'
   AND NOT EXISTS (SELECT 1 FROM challenge_collections cc JOIN challenge_groups g ON g.id = cc.group_id
                    WHERE g.title = 'Design de domínio' AND cc.title = 'Nível 1 — Invariantes');

INSERT INTO challenges (slug, title, description, difficulty, time_limit_ms, memory_limit_mb, starter_code, language, collection_id)
VALUES ($ASC$design-conta-bancaria$ASC$, $ASC$Conta bancária: prove as invariantes$ASC$, $ASC$Implemente a classe `Conta` do caso **Conta bancária da cooperativa**.

Os testes não olham *como* você desenhou a classe: eles tentam quebrar as regras de negócio. Cada linha de teste é uma operação; a saída esperada é `ok`, o saldo pedido, ou `erro: NomeDaExcecao`.

- Valores em centavos (`int`).
- Valor zero ou negativo → `ValueError`.
- Saque ou transferência maior que o saldo → `SaldoInsuficiente`, sem alterar nada.
- Conta bloqueada (origem **ou** destino) → `ContaBloqueada`, sem alterar nada.
- Ninguém de fora consegue mudar `saldo` nem `numero` por atribuição (`conta.saldo = 999` precisa falhar).$ASC$, 'medium', 3000, 128, $ASC$class SaldoInsuficiente(Exception):
    pass


class ContaBloqueada(Exception):
    pass


class Conta:
    """Valores sempre em centavos (int)."""

    def __init__(self, numero: str, titular: str):
        # A conta começa com saldo 0 e desbloqueada.
        ...

    @property
    def numero(self) -> str:
        ...

    @property
    def saldo(self) -> int:
        ...

    def depositar(self, valor: int) -> None:
        ...

    def sacar(self, valor: int) -> None:
        ...

    def transferir(self, valor: int, destino: "Conta") -> None:
        ...

    def bloquear(self) -> None:
        ...


# [[ASCEND::RUNNER]]
import sys


def _executar():
    contas = {}
    for linha in sys.stdin.read().splitlines():
        partes = linha.split()
        if not partes:
            continue
        comando, args = partes[0], partes[1:]
        try:
            if comando == "nova":
                contas[args[0]] = Conta(args[1], " ".join(args[2:]))
                print("ok")
            elif comando == "depositar":
                contas[args[0]].depositar(int(args[1]))
                print("ok")
            elif comando == "sacar":
                contas[args[0]].sacar(int(args[1]))
                print("ok")
            elif comando == "transferir":
                contas[args[0]].transferir(int(args[2]), contas[args[1]])
                print("ok")
            elif comando == "bloquear":
                contas[args[0]].bloquear()
                print("ok")
            elif comando == "saldo":
                print(contas[args[0]].saldo)
            elif comando == "numero":
                print(contas[args[0]].numero)
            elif comando == "total":
                print(sum(conta.saldo for conta in contas.values()))
            elif comando == "forcar_saldo":
                contas[args[0]].saldo = int(args[1])
                print("ok")
            elif comando == "trocar_numero":
                contas[args[0]].numero = args[1]
                print("ok")
        except (SaldoInsuficiente, ContaBloqueada, ValueError, AttributeError) as erro:
            print("erro:", type(erro).__name__)


_executar()
$ASC$, 'python',
        (SELECT cc.id FROM challenge_collections cc JOIN challenge_groups g ON g.id = cc.group_id
          WHERE g.title = 'Design de domínio' AND cc.title = 'Nível 1 — Invariantes'))
ON CONFLICT (slug) DO NOTHING;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$nova A 001 Ana
depositar A 1000
sacar A 300
saldo A$ASC$, $ASC$ok
ok
ok
700$ASC$, true, 0 FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$nova A 001 Ana
depositar A 0
depositar A -50
depositar A 200
sacar A -10
saldo A$ASC$, $ASC$ok
erro: ValueError
erro: ValueError
ok
erro: ValueError
200$ASC$, true, 1 FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$nova A 001 Ana
depositar A 500
sacar A 501
saldo A
sacar A 500
saldo A
sacar A 1
saldo A$ASC$, $ASC$ok
ok
erro: SaldoInsuficiente
500
ok
0
erro: SaldoInsuficiente
0$ASC$, false, 2 FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$nova A 001 Ana
depositar A 100
forcar_saldo A 999999
saldo A$ASC$, $ASC$ok
ok
erro: AttributeError
100$ASC$, false, 3 FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$nova A 001 Ana
trocar_numero A 999
numero A$ASC$, $ASC$ok
erro: AttributeError
001$ASC$, false, 4 FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$nova A 001 Ana
depositar A 1000
bloquear A
depositar A 10
sacar A 10
saldo A$ASC$, $ASC$ok
ok
ok
erro: ContaBloqueada
erro: ContaBloqueada
1000$ASC$, false, 5 FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$nova A 001 Ana
nova B 002 Beto
depositar A 1000
transferir A B 400
saldo A
saldo B
total$ASC$, $ASC$ok
ok
ok
ok
600
400
1000$ASC$, false, 6 FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$nova A 001 Ana
nova B 002 Beto
depositar A 100
transferir A B 150
saldo A
saldo B
total$ASC$, $ASC$ok
ok
ok
erro: SaldoInsuficiente
100
0
100$ASC$, false, 7 FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$nova A 001 Ana
nova B 002 Beto
depositar A 1000
bloquear B
transferir A B 300
saldo A
saldo B
total$ASC$, $ASC$ok
ok
ok
ok
erro: ContaBloqueada
1000
0
1000$ASC$, false, 8 FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$;

INSERT INTO design_cases (slug, title, summary, context, concepts, rules, challenge_id, ordinal)
VALUES ($ASC$conta-bancaria$ASC$, $ASC$Conta bancária da cooperativa$ASC$, $ASC$Entidades, objetos de valor e um saldo que ninguém consegue burlar.$ASC$, $ASC$Uma pequena cooperativa de crédito quer um sistema simples de [[conta|contas]]. Cada conta pertence a um [[cliente|cliente]] e é identificada pelo seu [[numero|número]], que nunca muda.

O [[saldo|saldo]] é guardado em centavos, como um [[dinheiro|valor em dinheiro]]. O cliente pode [[depositar|depositar]], [[sacar|sacar]] e [[transferir|transferir]] para outra conta. [[nao_negativo|O saldo nunca pode ficar negativo]] e [[valor_positivo|toda movimentação precisa ter valor maior que zero]].

Quando a cooperativa suspeita de fraude, ela [[bloquear|bloqueia]] a conta: [[bloqueada|uma conta bloqueada não recebe nem envia dinheiro]]. [[conserva|Uma transferência nunca cria nem some com dinheiro]]: o que sai de uma conta entra na outra.

A cooperativa também tem uma [[agencia|agência]] com endereço e horário de funcionamento, mas isso não interfere nas movimentações.$ASC$,
        $ASC$[{"key": "conta", "accept": ["entidade"], "why": "Tem identidade própria (o número) e muda de estado ao longo do tempo."}, {"key": "cliente", "accept": ["entidade"], "why": "É alguém específico, não só um conjunto de valores; dois clientes com o mesmo nome continuam diferentes."}, {"key": "numero", "accept": ["atributo"], "why": "É o que identifica a conta. Por isso nunca muda depois de criado."}, {"key": "saldo", "accept": ["atributo"], "why": "Estado interno da conta. Só deve mudar através dos comportamentos, nunca por atribuição direta."}, {"key": "dinheiro", "accept": ["objeto_de_valor"], "why": "Dois valores de R$ 10,00 são o mesmo valor: importa o que ele vale, não quem ele é."}, {"key": "depositar", "accept": ["acao"], "why": "Comportamento da conta que altera o saldo respeitando as regras."}, {"key": "sacar", "accept": ["acao"], "why": "Comportamento da conta; é aqui que a regra do saldo não negativo é protegida."}, {"key": "transferir", "accept": ["acao"], "why": "Envolve duas contas e precisa ser tudo ou nada."}, {"key": "bloquear", "accept": ["acao"], "why": "Muda o estado da conta e passa a impedir movimentações."}, {"key": "nao_negativo", "accept": ["regra"], "why": "Invariante: precisa valer depois de qualquer operação."}, {"key": "valor_positivo", "accept": ["regra"], "why": "Validação de entrada que toda movimentação aplica."}, {"key": "bloqueada", "accept": ["regra"], "why": "Restrição que depende do estado da conta."}, {"key": "conserva", "accept": ["regra"], "why": "Invariante entre duas contas: a soma dos saldos não muda numa transferência."}, {"key": "agencia", "accept": ["fora"], "why": "Existe no negócio, mas não participa de nenhuma regra das movimentações. Fica fora deste modelo."}]$ASC$::jsonb, $ASC$[{"key": "r1", "text": "O saldo nunca fica negativo."}, {"key": "r2", "text": "Toda movimentação tem valor maior que zero."}, {"key": "r3", "text": "Conta bloqueada não recebe nem envia dinheiro."}, {"key": "r4", "text": "Transferência não cria nem some com dinheiro."}, {"key": "r5", "text": "O número da conta nunca muda."}]$ASC$::jsonb,
        (SELECT id FROM challenges WHERE slug = $ASC$design-conta-bancaria$ASC$), 0);

INSERT INTO challenges (slug, title, description, difficulty, time_limit_ms, memory_limit_mb, starter_code, language, collection_id)
VALUES ($ASC$design-pedido-confeitaria$ASC$, $ASC$Pedido da confeitaria: prove as invariantes$ASC$, $ASC$Implemente `Preco`, `Produto` e `Pedido` do caso **Pedido da confeitaria**.

Os testes tentam quebrar as regras de negócio. A saída esperada de cada operação é `ok`, o valor pedido, ou `erro: NomeDaExcecao`.

- `Preco` é objeto de valor: centavos (`int`), nunca negativo (`ValueError`), imutável (`preco.centavos = 1` falha) e igual a outro `Preco` de mesmo valor.
- `Pedido.itens` devolve tuplas `(codigo, quantidade)` e não permite que quem está de fora altere o pedido por ela.
- Quantidade menor que 1 → `ValueError`. Fechar vazio → `PedidoVazio`. Mexer em pedido fechado → `PedidoFechado`.$ASC$, 'medium', 3000, 128, $ASC$class PedidoVazio(Exception):
    pass


class PedidoFechado(Exception):
    pass


class Preco:
    """Objeto de valor: centavos (int), imutável, igual a outro Preco de mesmo valor."""

    def __init__(self, centavos: int):
        ...

    @property
    def centavos(self) -> int:
        ...

    def __add__(self, outro: "Preco") -> "Preco":
        ...

    def __mul__(self, quantidade: int) -> "Preco":
        ...

    def __eq__(self, outro: object) -> bool:
        ...


class Produto:
    def __init__(self, codigo: str, nome: str, preco: Preco):
        ...

    @property
    def codigo(self) -> str:
        ...

    @property
    def preco(self) -> Preco:
        ...


class Pedido:
    def __init__(self, numero: str):
        ...

    @property
    def itens(self) -> tuple:
        """Tuplas (codigo_do_produto, quantidade), na ordem em que entraram."""
        ...

    def adicionar(self, produto: Produto, quantidade: int) -> None:
        ...

    def remover(self, codigo: str) -> None:
        ...

    def total(self) -> Preco:
        ...

    def fechar(self) -> None:
        ...


# [[ASCEND::RUNNER]]
import sys


def _executar():
    produtos = {}
    pedidos = {}
    for linha in sys.stdin.read().splitlines():
        partes = linha.split()
        if not partes:
            continue
        comando, args = partes[0], partes[1:]
        try:
            if comando == "produto":
                produtos[args[0]] = Produto(args[0], args[1], Preco(int(args[2])))
                print("ok")
            elif comando == "pedido":
                pedidos[args[0]] = Pedido(args[0])
                print("ok")
            elif comando == "adicionar":
                pedidos[args[0]].adicionar(produtos[args[1]], int(args[2]))
                print("ok")
            elif comando == "remover":
                pedidos[args[0]].remover(args[1])
                print("ok")
            elif comando == "fechar":
                pedidos[args[0]].fechar()
                print("ok")
            elif comando == "total":
                print(pedidos[args[0]].total().centavos)
            elif comando == "itens":
                itens = pedidos[args[0]].itens
                print(",".join(f"{codigo}x{qtd}" for codigo, qtd in itens) or "-")
            elif comando == "vazar_itens":
                pedidos[args[0]].itens.append(("X", 1))
                print("ok")
            elif comando == "precos_iguais":
                print(Preco(int(args[0])) == Preco(int(args[1])))
            elif comando == "somar_precos":
                print((Preco(int(args[0])) + Preco(int(args[1]))).centavos)
            elif comando == "mudar_preco":
                preco = Preco(int(args[0]))
                preco.centavos = int(args[1])
                print("ok")
        except (PedidoVazio, PedidoFechado, ValueError, AttributeError, KeyError) as erro:
            print("erro:", type(erro).__name__)


_executar()
$ASC$, 'python',
        (SELECT cc.id FROM challenge_collections cc JOIN challenge_groups g ON g.id = cc.group_id
          WHERE g.title = 'Design de domínio' AND cc.title = 'Nível 1 — Invariantes'))
ON CONFLICT (slug) DO NOTHING;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$produto BRI Brigadeiro 350
produto PAO Pao 120
pedido 1
adicionar 1 BRI 2
adicionar 1 PAO 3
itens 1
total 1$ASC$, $ASC$ok
ok
ok
ok
ok
BRIx2,PAOx3
1060$ASC$, true, 0 FROM challenges WHERE slug = $ASC$design-pedido-confeitaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$produto BRI Brigadeiro 350
pedido 1
adicionar 1 BRI 2
adicionar 1 BRI 1
itens 1
total 1$ASC$, $ASC$ok
ok
ok
ok
BRIx3
1050$ASC$, true, 1 FROM challenges WHERE slug = $ASC$design-pedido-confeitaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$produto BRI Brigadeiro 350
pedido 1
adicionar 1 BRI 0
adicionar 1 BRI -2
itens 1$ASC$, $ASC$ok
ok
erro: ValueError
erro: ValueError
-$ASC$, false, 2 FROM challenges WHERE slug = $ASC$design-pedido-confeitaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$produto BRI Brigadeiro 350
pedido 1
fechar 1
adicionar 1 BRI 1
remover 1 BRI
fechar 1
itens 1$ASC$, $ASC$ok
ok
erro: PedidoVazio
ok
ok
erro: PedidoVazio
-$ASC$, false, 3 FROM challenges WHERE slug = $ASC$design-pedido-confeitaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$produto BRI Brigadeiro 350
produto PAO Pao 120
pedido 1
adicionar 1 BRI 1
fechar 1
adicionar 1 PAO 1
remover 1 BRI
fechar 1
itens 1
total 1$ASC$, $ASC$ok
ok
ok
ok
ok
erro: PedidoFechado
erro: PedidoFechado
erro: PedidoFechado
BRIx1
350$ASC$, false, 4 FROM challenges WHERE slug = $ASC$design-pedido-confeitaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$produto BRI Brigadeiro 350
pedido 1
adicionar 1 BRI 1
vazar_itens 1
itens 1$ASC$, $ASC$ok
ok
ok
erro: AttributeError
BRIx1$ASC$, false, 5 FROM challenges WHERE slug = $ASC$design-pedido-confeitaria$ASC$;
INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) SELECT id, $ASC$precos_iguais 350 350
precos_iguais 350 351
somar_precos 350 120
mudar_preco 350 1
produto NEG Negativo -1
precos_iguais 0 0$ASC$, $ASC$True
False
470
erro: AttributeError
erro: ValueError
True$ASC$, false, 6 FROM challenges WHERE slug = $ASC$design-pedido-confeitaria$ASC$;

INSERT INTO design_cases (slug, title, summary, context, concepts, rules, challenge_id, ordinal)
VALUES ($ASC$pedido-confeitaria$ASC$, $ASC$Pedido da confeitaria$ASC$, $ASC$Composição: um pedido que é dono dos seus itens, e um preço que é só um valor.$ASC$, $ASC$A [[confeitaria|confeitaria]] recebe [[pedido|pedidos]] pelo WhatsApp. Cada pedido tem um [[numero_pedido|número]] e uma lista de [[item|itens]]; cada item diz qual [[produto|produto]] e a [[quantidade|quantidade]].

Um produto tem código, nome e [[preco|preço]]. O preço é guardado em centavos e [[preco_igual|dois preços com o mesmo valor são o mesmo preço]].

A atendente pode [[adicionar|adicionar]] e [[remover|remover]] itens e, no fim, [[fechar|fechar]] o pedido. [[nao_vazio|Pedido sem itens não pode ser fechado]], [[fechado_imutavel|pedido fechado não muda mais]] e [[qtd_positiva|a quantidade de um item é sempre pelo menos 1]]. [[mesmo_produto|Adicionar de novo um produto que já está no pedido aumenta a quantidade]] em vez de criar outra linha. O [[total|total]] é a soma de preço vezes quantidade.

A dona quer, um dia, mandar [[cupom|cupons de desconto]] pelo Instagram, mas isso fica para depois.$ASC$,
        $ASC$[{"key": "confeitaria", "accept": ["fora"], "why": "É o contexto do negócio, não um objeto que o sistema de pedidos precisa modelar."}, {"key": "pedido", "accept": ["entidade"], "why": "Tem número, muda ao longo do tempo (aberto → fechado) e é dono dos seus itens."}, {"key": "numero_pedido", "accept": ["atributo"], "why": "Identifica o pedido."}, {"key": "item", "accept": ["objeto_de_valor", "entidade"], "why": "Só existe dentro do pedido (composição). Dá para modelar como objeto de valor (produto + quantidade, trocado quando muda) ou como entidade interna do pedido; os dois são defensáveis."}, {"key": "produto", "accept": ["entidade"], "why": "Tem código próprio e existe independente de qualquer pedido (associação, não composição)."}, {"key": "quantidade", "accept": ["atributo"], "why": "Parte do item, com a regra de ser pelo menos 1."}, {"key": "preco", "accept": ["objeto_de_valor"], "why": "Vale pelo que é: dois preços de R$ 3,50 são iguais. Deve ser imutável."}, {"key": "preco_igual", "accept": ["regra"], "why": "Igualdade por valor é o que caracteriza um objeto de valor."}, {"key": "adicionar", "accept": ["acao"], "why": "Comportamento do pedido; é onde a regra do mesmo produto é aplicada."}, {"key": "remover", "accept": ["acao"], "why": "Comportamento do pedido."}, {"key": "fechar", "accept": ["acao"], "why": "Muda o estado do pedido de forma definitiva."}, {"key": "nao_vazio", "accept": ["regra"], "why": "Condição para fechar."}, {"key": "fechado_imutavel", "accept": ["regra"], "why": "Depois de fechado, nenhum comportamento pode alterar o pedido."}, {"key": "qtd_positiva", "accept": ["regra"], "why": "Invariante de cada item."}, {"key": "mesmo_produto", "accept": ["regra"], "why": "Regra de negócio sobre como itens se combinam."}, {"key": "total", "accept": ["acao", "atributo"], "why": "É calculado a partir dos itens; pode ser um método (calcular) ou um atributo derivado, nunca um valor guardado à parte que pode ficar desatualizado."}, {"key": "cupom", "accept": ["fora"], "why": "Ideia futura. Modelar agora seria adivinhar regras que ninguém definiu."}]$ASC$::jsonb, $ASC$[{"key": "r1", "text": "Pedido sem itens não pode ser fechado."}, {"key": "r2", "text": "Pedido fechado não muda mais."}, {"key": "r3", "text": "A quantidade de um item é sempre pelo menos 1."}, {"key": "r4", "text": "Adicionar um produto que já está no pedido aumenta a quantidade."}, {"key": "r5", "text": "Preço não é negativo e dois preços de mesmo valor são iguais."}]$ASC$::jsonb,
        (SELECT id FROM challenges WHERE slug = $ASC$design-pedido-confeitaria$ASC$), 1);

COMMIT;
