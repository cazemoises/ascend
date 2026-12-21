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
