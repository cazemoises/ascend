class SaldoInsuficiente(Exception):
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
