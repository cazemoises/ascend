class PedidoVazio(Exception):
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
