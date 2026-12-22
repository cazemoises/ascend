-- Steps 2 and 3 of the design journey become guided questions with an answer
-- key, replacing the blank class editor and the peer review: students had no
-- way to tell whether what they drew was right.
--
-- design_models and design_reviews are no longer read; they stay in place so
-- the work students already saved isn't destroyed.
BEGIN;

ALTER TABLE design_cases
  -- {classes, pieces, decisions, code_note}; see design.Exercise.
  ADD COLUMN exercise JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(exercise) = 'object'),
  -- Shown to the student once their own solution is accepted.
  ADD COLUMN reference_code TEXT NOT NULL DEFAULT '';

CREATE TABLE design_answers (
  case_id     UUID NOT NULL REFERENCES design_cases(id) ON DELETE CASCADE,
  student_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  step        TEXT NOT NULL CHECK (step IN ('montar', 'proteger')),
  item        TEXT NOT NULL,
  solved      BOOLEAN NOT NULL,
  -- Wrong tries before getting it right.
  misses      INT NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, student_id, step, item)
);

UPDATE design_cases
   SET exercise = $ASC${
 "classes": [
  {
   "key": "cliente",
   "name": "Cliente",
   "kind": "entidade",
   "about": "A pessoa que é dona da conta"
  },
  {
   "key": "conta",
   "name": "Conta",
   "kind": "entidade",
   "about": "Guarda o dinheiro e cuida das regras"
  },
  {
   "key": "dinheiro",
   "name": "Dinheiro",
   "kind": "objeto_de_valor",
   "about": "Uma quantia, como R$ 10,00"
  }
 ],
 "pieces": [
  {
   "key": "numero",
   "label": "número",
   "part": "dado",
   "class": "conta",
   "why": "É pelo número que a cooperativa distingue uma conta da outra.",
   "hint": "Releia o começo do caso: quem é identificado pelo número?"
  },
  {
   "key": "nome",
   "label": "nome da pessoa",
   "part": "dado",
   "class": "cliente",
   "why": "O nome é da pessoa. Se ela tiver duas contas, o nome continua num lugar só.",
   "hint": "Se a pessoa mudar de nome, o que precisa mudar: a conta ou a própria pessoa?"
  },
  {
   "key": "saldo",
   "label": "saldo",
   "part": "dado",
   "class": "conta",
   "why": "Cada conta tem o seu saldo. A mesma pessoa pode ter duas contas com saldos diferentes.",
   "hint": "Se a mesma pessoa tiver duas contas, cada uma tem o seu. Então de quem é o saldo?"
  },
  {
   "key": "centavos",
   "label": "quantia em centavos",
   "part": "dado",
   "class": "dinheiro",
   "why": "É a única coisa que um Dinheiro guarda: quanto ele vale.",
   "hint": "O saldo da conta é um valor em dinheiro. Quem guarda o número de centavos lá dentro?"
  },
  {
   "key": "depositar",
   "label": "depositar(valor)",
   "part": "acao",
   "class": "conta",
   "why": "Depositar muda o saldo, e o saldo é da conta. A ação fica junto do dado que ela muda.",
   "hint": "Pergunte qual dado essa ação muda. Ela fica na classe que guarda esse dado."
  },
  {
   "key": "titular",
   "label": "titular (quem é o dono)",
   "part": "dado",
   "class": "conta",
   "why": "A conta aponta para o cliente que é dono dela, sem copiar os dados dele.",
   "hint": "Olhando para uma conta, você precisa saber de quem ela é. Quem guarda essa ligação?"
  },
  {
   "key": "sacar",
   "label": "sacar(valor)",
   "part": "acao",
   "class": "conta",
   "why": "Só a conta conhece o próprio saldo, então só ela consegue recusar um saque sem dinheiro.",
   "hint": "O cliente pede o saque, mas quem sabe se tem saldo suficiente?"
  },
  {
   "key": "igual",
   "label": "é igual a outro de mesmo valor",
   "part": "acao",
   "class": "dinheiro",
   "why": "Dois valores de R$ 10,00 são o mesmo valor. É isso que faz dele um objeto de valor.",
   "hint": "Duas contas com o mesmo saldo continuam sendo duas contas. O que é igual só por valer o mesmo?"
  },
  {
   "key": "bloqueada",
   "label": "bloqueada (sim ou não)",
   "part": "dado",
   "class": "conta",
   "why": "É a situação da conta, e muda ao longo do tempo.",
   "hint": "O caso diz o que a cooperativa bloqueia. É a pessoa?"
  },
  {
   "key": "bloquear",
   "label": "bloquear()",
   "part": "acao",
   "class": "conta",
   "why": "Muda a situação da conta, então fica nela.",
   "hint": "Essa ação muda o dado “bloqueada”. Em qual classe ele está?"
  },
  {
   "key": "transferir",
   "label": "transferir(valor, destino)",
   "part": "acao",
   "class": "conta",
   "why": "A conta de origem confere o próprio saldo e avisa a de destino. Em sistemas maiores isso também aparece numa classe de serviço, mas aqui a conta dá conta.",
   "hint": "Transferir tira de um saldo e põe em outro. Qual classe tem saldo?"
  },
  {
   "key": "mudar_saldo",
   "label": "mudar_saldo(novo_saldo)",
   "part": "acao",
   "class": "fora",
   "why": "Com ela, qualquer um poria o saldo em -500 e pularia todas as regras. O saldo só muda ao depositar, sacar ou transferir.",
   "hint": "O caso pede essa ação? Pense no que alguém conseguiria fazer com mudar_saldo(-500)."
  },
  {
   "key": "horario",
   "label": "horário de funcionamento",
   "part": "dado",
   "class": "fora",
   "why": "É da agência, e nenhuma regra das movimentações depende disso. Fica de fora até alguém precisar.",
   "hint": "Alguma regra de saque, depósito ou transferência depende do horário?"
  }
 ],
 "decisions": [
  {
   "rule": "r1",
   "question": "Maria tem R$ 100 e pede um saque de R$ 300. Quem impede?",
   "answer": "dentro",
   "options": [
    {
     "key": "tela",
     "text": "A tela: o botão de sacar fica desligado",
     "code": "",
     "why": "Funciona só nessa tela. Um aplicativo novo ou um script chamaria sacar() direto, e o saldo ficaria negativo."
    },
    {
     "key": "chamador",
     "text": "Quem chama confere antes",
     "code": "if conta.saldo >= valor:\n    conta.sacar(valor)",
     "why": "Todo lugar que chama sacar() teria que lembrar desse if. Basta um esquecer para a regra quebrar."
    },
    {
     "key": "dentro",
     "text": "O próprio sacar() confere",
     "code": "def sacar(self, valor):\n    if valor > self._saldo:\n        raise SaldoInsuficiente()\n    self._saldo -= valor",
     "why": "Não existe jeito de sacar sem passar pela checagem. A regra mora junto do dado que ela protege."
    }
   ]
  },
  {
   "rule": "r2",
   "question": "Alguém chama depositar(-50). O que a conta faz?",
   "answer": "erro",
   "options": [
    {
     "key": "erro",
     "text": "Recusa com um erro, e o saldo não muda",
     "code": "if valor <= 0:\n    raise ValueError(\"valor deve ser positivo\")",
     "why": "Quem chamou fica sabendo na hora que errou, e nada foi alterado."
    },
    {
     "key": "ignora",
     "text": "Ignora e segue em frente",
     "code": "if valor <= 0:\n    return",
     "why": "Quem chamou acha que o depósito deu certo. O erro some e só aparece quando alguém conferir o extrato."
    },
    {
     "key": "abs",
     "text": "Tira o sinal e deposita 50",
     "code": "self._saldo += abs(valor)",
     "why": "A conta estaria adivinhando o que a pessoa quis dizer. Com dinheiro, não se adivinha."
    }
   ]
  },
  {
   "rule": "r3",
   "question": "A conta A vai transferir para a B, mas a B está bloqueada. Quando conferir isso?",
   "answer": "antes",
   "options": [
    {
     "key": "depois",
     "text": "Depois de tirar o dinheiro da A",
     "code": "self._saldo -= valor\nif destino._bloqueada:\n    raise ContaBloqueada()",
     "why": "O erro acontece com o dinheiro já fora da A e sem chegar na B. Ele sumiu."
    },
    {
     "key": "antes",
     "text": "Antes de mexer em qualquer saldo",
     "code": "if self._bloqueada or destino._bloqueada:\n    raise ContaBloqueada()\n# só depois disso os saldos mudam",
     "why": "Se alguma das duas está bloqueada, nada muda. Primeiro confere tudo, depois altera."
    },
    {
     "key": "origem",
     "text": "Só precisa conferir a A, que é quem envia",
     "code": "if self._bloqueada:\n    raise ContaBloqueada()",
     "why": "A regra diz que uma conta bloqueada não envia nem recebe. Faltou a B."
    }
   ]
  },
  {
   "rule": "r4",
   "question": "A conta A tem R$ 100 e tenta transferir R$ 300. Qual código nunca cria nem some com dinheiro?",
   "answer": "confere",
   "options": [
    {
     "key": "confere",
     "text": "Confere, tira de uma e põe na outra",
     "code": "if valor > self._saldo:\n    raise SaldoInsuficiente()\nself._saldo -= valor\ndestino._saldo += valor",
     "why": "Com saldo, a soma das duas contas é a mesma antes e depois. Sem saldo, nada acontece."
    },
    {
     "key": "engole",
     "text": "Tenta sacar e, se der erro, continua",
     "code": "try:\n    self.sacar(valor)\nexcept SaldoInsuficiente:\n    pass\ndestino._saldo += valor",
     "why": "O saque falha, mas a B recebe os R$ 300 mesmo assim. O sistema criou dinheiro."
    },
    {
     "key": "ordem",
     "text": "Põe na outra primeiro e confere depois",
     "code": "destino._saldo += valor\nif valor > self._saldo:\n    raise SaldoInsuficiente()\nself._saldo -= valor",
     "why": "Quando o erro acontece, a B já recebeu. O sistema criou R$ 300."
    }
   ]
  },
  {
   "rule": "r5",
   "question": "Como garantir que ninguém troque o número da conta?",
   "answer": "leitura",
   "options": [
    {
     "key": "publico",
     "text": "Atributo comum, todo mundo sabe que não pode mudar",
     "code": "self.numero = numero  # não alterar!",
     "why": "Um comentário não impede nada: conta.numero = \"999\" funciona."
    },
    {
     "key": "setter",
     "text": "Um método que confere o número novo",
     "code": "def mudar_numero(self, novo):\n    if novo:\n        self._numero = novo",
     "why": "A regra diz que o número nunca muda. Um método para mudar já é a regra quebrada."
    },
    {
     "key": "leitura",
     "text": "Dá para ler, mas não dá para escrever",
     "code": "@property\ndef numero(self):\n    return self._numero",
     "why": "conta.numero funciona, e conta.numero = \"999\" dá erro. O Python passa a proteger a regra."
    }
   ]
  }
 ],
 "code_note": "No desafio, para o código ficar curto, o dinheiro é um int em centavos e o titular é só o nome. As regras são as mesmas."
}$ASC$::jsonb,
       reference_code = $ASC$class SaldoInsuficiente(Exception):
    pass


class ContaBloqueada(Exception):
    pass


class Conta:
    def __init__(self, numero, titular):
        self._numero = numero
        self._titular = titular
        self._saldo = 0
        self._bloqueada = False

    @property
    def numero(self):
        return self._numero

    @property
    def saldo(self):
        return self._saldo

    def _validar(self, valor):
        if valor <= 0:
            raise ValueError("valor deve ser positivo")
        if self._bloqueada:
            raise ContaBloqueada()

    def depositar(self, valor):
        self._validar(valor)
        self._saldo += valor

    def sacar(self, valor):
        self._validar(valor)
        if valor > self._saldo:
            raise SaldoInsuficiente()
        self._saldo -= valor

    def transferir(self, valor, destino):
        self._validar(valor)
        if destino._bloqueada:
            raise ContaBloqueada()
        if valor > self._saldo:
            raise SaldoInsuficiente()
        self._saldo -= valor
        destino._saldo += valor

    def bloquear(self):
        self._bloqueada = True
$ASC$
 WHERE slug = 'conta-bancaria';

UPDATE design_cases
   SET exercise = $ASC${
 "classes": [
  {
   "key": "pedido",
   "name": "Pedido",
   "kind": "entidade",
   "about": "O que o cliente está comprando"
  },
  {
   "key": "item",
   "name": "Item",
   "kind": "objeto_de_valor",
   "about": "Uma linha do pedido"
  },
  {
   "key": "produto",
   "name": "Produto",
   "kind": "entidade",
   "about": "Algo do cardápio, como um brigadeiro"
  },
  {
   "key": "preco",
   "name": "Preço",
   "kind": "objeto_de_valor",
   "about": "Um valor, como R$ 3,50"
  }
 ],
 "pieces": [
  {
   "key": "numero",
   "label": "número",
   "part": "dado",
   "class": "pedido",
   "why": "É o que distingue um pedido do outro.",
   "hint": "O caso diz quem tem um número e uma lista de itens."
  },
  {
   "key": "lista",
   "label": "lista de itens",
   "part": "dado",
   "class": "pedido",
   "why": "O pedido é dono das suas linhas: sem o pedido, elas não fazem sentido.",
   "hint": "Quem é formado por várias linhas?"
  },
  {
   "key": "codigo",
   "label": "código",
   "part": "dado",
   "class": "produto",
   "why": "Identifica o produto no cardápio, com ou sem pedido.",
   "hint": "O caso lista o que um produto tem. Dá uma olhada."
  },
  {
   "key": "quantidade",
   "label": "quantidade",
   "part": "dado",
   "class": "item",
   "why": "“3 brigadeiros” é uma linha do pedido. O brigadeiro do cardápio não tem quantidade.",
   "hint": "No mesmo pedido podem ir 3 brigadeiros e 1 bolo. Onde você anota o 3?"
  },
  {
   "key": "qual_produto",
   "label": "qual produto é",
   "part": "dado",
   "class": "item",
   "why": "Cada linha aponta para um produto do cardápio, sem copiar os dados dele.",
   "hint": "Uma linha do pedido diz duas coisas: quantos e…"
  },
  {
   "key": "quanto_custa",
   "label": "quanto custa",
   "part": "dado",
   "class": "produto",
   "why": "O brigadeiro custa R$ 3,50 no cardápio, antes de qualquer pedido.",
   "hint": "Isso já existe no cardápio, antes de alguém pedir. De quem é?"
  },
  {
   "key": "centavos",
   "label": "quantia em centavos",
   "part": "dado",
   "class": "preco",
   "why": "É a única coisa que um Preço guarda: quanto ele vale.",
   "hint": "O produto tem um preço. Quem guarda o número de centavos lá dentro?"
  },
  {
   "key": "adicionar",
   "label": "adicionar(produto, quantidade)",
   "part": "acao",
   "class": "pedido",
   "why": "Muda a lista de itens, e a lista é do pedido.",
   "hint": "Pergunte qual dado essa ação muda. Ela fica na classe que guarda esse dado."
  },
  {
   "key": "somar",
   "label": "somar com outro",
   "part": "acao",
   "class": "preco",
   "why": "R$ 3,50 mais R$ 2,00 dá um novo preço de R$ 5,50. Os dois originais continuam iguais.",
   "hint": "Não dá para somar dois brigadeiros do cardápio. O que se soma são os…"
  },
  {
   "key": "fechado",
   "label": "fechado (sim ou não)",
   "part": "dado",
   "class": "pedido",
   "why": "É a situação do pedido, e várias regras dependem dela.",
   "hint": "O que é fechado no fim do atendimento?"
  },
  {
   "key": "remover",
   "label": "remover(código)",
   "part": "acao",
   "class": "pedido",
   "why": "Também muda a lista de itens do pedido.",
   "hint": "Um item não consegue se tirar da lista sozinho. Quem é dono da lista?"
  },
  {
   "key": "total",
   "label": "total()",
   "part": "acao",
   "class": "pedido",
   "why": "Só o pedido enxerga todas as linhas, então só ele consegue somar tudo.",
   "hint": "Para somar tudo é preciso enxergar todas as linhas. Quem enxerga?"
  },
  {
   "key": "total_salvo",
   "label": "total salvo (número guardado)",
   "part": "dado",
   "class": "fora",
   "why": "Se o total ficar guardado, alguém adiciona um item e esquece de atualizar. Calculado na hora, ele nunca erra.",
   "hint": "Já existe total(), que calcula na hora. O que acontece com o número guardado quando entra um item novo?"
  },
  {
   "key": "fechar",
   "label": "fechar()",
   "part": "acao",
   "class": "pedido",
   "why": "Muda a situação do pedido, então fica nele.",
   "hint": "Essa ação muda o dado “fechado”. Em qual classe ele está?"
  },
  {
   "key": "cupom",
   "label": "cupom de desconto",
   "part": "dado",
   "class": "fora",
   "why": "A dona deixou para depois. Modelar agora seria inventar regras que ninguém definiu.",
   "hint": "Releia o último parágrafo do caso. É para agora?"
  }
 ],
 "decisions": [
  {
   "rule": "r1",
   "question": "A atendente tenta fechar um pedido sem nenhum item. Quem impede?",
   "answer": "fechar",
   "options": [
    {
     "key": "construtor",
     "text": "O pedido já nasce com um item obrigatório",
     "code": "def __init__(self, numero, primeiro_item):",
     "why": "Ela pode remover esse item depois, e o pedido fica vazio do mesmo jeito."
    },
    {
     "key": "fechar",
     "text": "O próprio fechar() confere",
     "code": "def fechar(self):\n    if not self._itens:\n        raise PedidoVazio()\n    self._fechado = True",
     "why": "Fechar é o momento em que a regra vale, e não existe outro caminho para fechar."
    },
    {
     "key": "tela",
     "text": "A tela esconde o botão de fechar",
     "code": "",
     "why": "Protege só essa tela. Um pedido que chegar por outro caminho fecha vazio."
    }
   ]
  },
  {
   "rule": "r2",
   "question": "O pedido está fechado. Alguém escreve pedido.itens.append(bolo). Como impedir?",
   "answer": "copia",
   "options": [
    {
     "key": "lista",
     "text": "Devolver a lista e avisar para não mexer",
     "code": "@property\ndef itens(self):\n    # só leitura, por favor\n    return self._itens",
     "why": "Essa é a lista de verdade. O append entra direto nela, e o pedido fechado muda."
    },
    {
     "key": "limpa",
     "text": "Esvaziar a lista quando fechar",
     "code": "def fechar(self):\n    self._fechado = True\n    self._itens = []",
     "why": "Aí ninguém mais sabe o que foi pedido, nem consegue calcular o total."
    },
    {
     "key": "copia",
     "text": "Devolver uma tupla, que não dá para alterar",
     "code": "@property\ndef itens(self):\n    return tuple(self._itens)",
     "why": "Quem está de fora consegue ver os itens, mas só o pedido consegue mudá-los."
    }
   ]
  },
  {
   "rule": "r3",
   "question": "Alguém chama adicionar(bolo, 0). O que o pedido faz?",
   "answer": "erro",
   "options": [
    {
     "key": "erro",
     "text": "Recusa com um erro, e o pedido não muda",
     "code": "if quantidade < 1:\n    raise ValueError(\"quantidade mínima é 1\")",
     "why": "O pedido nunca chega a ter uma linha inválida, e quem chamou sabe que errou."
    },
    {
     "key": "filtra",
     "text": "Aceita e ignora essa linha na hora do total",
     "code": "for item in self._itens:\n    if item.quantidade > 0:\n        soma += ...",
     "why": "O pedido fica com uma linha “0 bolos”. Todo código que ler os itens teria que lembrar de pular essa linha."
    },
    {
     "key": "um",
     "text": "Troca por 1",
     "code": "quantidade = max(quantidade, 1)",
     "why": "O cliente pagaria por um bolo que não pediu."
    }
   ]
  },
  {
   "rule": "r4",
   "question": "O pedido tem 2 brigadeiros. Alguém adiciona mais 3. Como fica?",
   "answer": "soma",
   "options": [
    {
     "key": "outra",
     "text": "Cria outra linha",
     "code": "self._itens.append(Item(produto, quantidade))",
     "why": "Ficam duas linhas de brigadeiro, uma com 2 e outra com 3. O caso pede uma só."
    },
    {
     "key": "soma",
     "text": "Procura o produto e soma a quantidade",
     "code": "for item in self._itens:\n    if item.produto.codigo == produto.codigo:\n        item.quantidade += quantidade\n        return\nself._itens.append(Item(produto, quantidade))",
     "why": "Fica uma linha com 5. Se o produto ainda não estava no pedido, aí sim entra uma linha nova."
    },
    {
     "key": "troca",
     "text": "Troca a quantidade da linha",
     "code": "for item in self._itens:\n    if item.produto.codigo == produto.codigo:\n        item.quantidade = quantidade\n        return",
     "why": "Fica uma linha com 3, e os 2 primeiros brigadeiros sumiram."
    }
   ]
  },
  {
   "rule": "r5",
   "question": "Preco(350) == Preco(350) está dando False no Python. O que falta?",
   "answer": "eq",
   "options": [
    {
     "key": "id",
     "text": "Dar um código para cada preço",
     "code": "def __init__(self, codigo, centavos):",
     "why": "Com código próprio, dois preços de R$ 3,50 seriam coisas diferentes. É o contrário da regra."
    },
    {
     "key": "is",
     "text": "Comparar usando is",
     "code": "preco_a is preco_b",
     "why": "is pergunta se é o mesmo objeto na memória. São dois objetos, então continua False."
    },
    {
     "key": "eq",
     "text": "Ensinar o Preco a comparar pelos centavos",
     "code": "def __eq__(self, outro):\n    return isinstance(outro, Preco) and self._centavos == outro._centavos",
     "why": "Agora importa quanto vale, e não qual objeto é. Isso é um objeto de valor."
    }
   ]
  }
 ],
 "code_note": "No desafio, o Item não precisa de uma classe: o pedido pode guardar pares de produto e quantidade. As regras são as mesmas."
}$ASC$::jsonb,
       reference_code = $ASC$class PedidoVazio(Exception):
    pass


class PedidoFechado(Exception):
    pass


class Preco:
    __slots__ = ("_centavos",)

    def __init__(self, centavos):
        if centavos < 0:
            raise ValueError("preço negativo")
        object.__setattr__(self, "_centavos", centavos)

    def __setattr__(self, nome, valor):
        raise AttributeError("Preco é imutável")

    @property
    def centavos(self):
        return self._centavos

    def __add__(self, outro):
        return Preco(self._centavos + outro._centavos)

    def __mul__(self, quantidade):
        return Preco(self._centavos * quantidade)

    def __eq__(self, outro):
        return isinstance(outro, Preco) and self._centavos == outro._centavos

    def __hash__(self):
        return hash(self._centavos)


class Produto:
    def __init__(self, codigo, nome, preco):
        self._codigo, self._nome, self._preco = codigo, nome, preco

    @property
    def codigo(self):
        return self._codigo

    @property
    def preco(self):
        return self._preco


class Pedido:
    def __init__(self, numero):
        self._numero = numero
        self._itens = []  # [Produto, quantidade]
        self._fechado = False

    def _aberto(self):
        if self._fechado:
            raise PedidoFechado()

    @property
    def itens(self):
        return tuple((produto.codigo, qtd) for produto, qtd in self._itens)

    def adicionar(self, produto, quantidade):
        self._aberto()
        if quantidade < 1:
            raise ValueError("quantidade mínima é 1")
        for item in self._itens:
            if item[0].codigo == produto.codigo:
                item[1] += quantidade
                return
        self._itens.append([produto, quantidade])

    def remover(self, codigo):
        self._aberto()
        for i, item in enumerate(self._itens):
            if item[0].codigo == codigo:
                del self._itens[i]
                return
        raise KeyError(codigo)

    def total(self):
        total = Preco(0)
        for produto, qtd in self._itens:
            total = total + produto.preco * qtd
        return total

    def fechar(self):
        self._aberto()
        if not self._itens:
            raise PedidoVazio()
        self._fechado = True
$ASC$
 WHERE slug = 'pedido-confeitaria';

COMMIT;
