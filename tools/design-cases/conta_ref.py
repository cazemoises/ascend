class SaldoInsuficiente(Exception):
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
