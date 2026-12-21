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
