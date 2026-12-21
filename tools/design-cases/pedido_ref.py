class PedidoVazio(Exception):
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
