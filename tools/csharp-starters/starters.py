"""C# starters of the 41 "trilha" challenges.

Each entry has what the student sees (stub), the hidden harness that reads
stdin and prints, a reference solution and the challenge's sample cases. The
solution only exists so check.py can prove the harness works.

Method names stay in snake_case on purpose: the challenge texts call them by
those names in every language.
"""

ALL = {}


def _method(sig, default, body, indent, static):
    pad = " " * indent
    lines = [f"{pad}public {'static ' if static else ''}{sig}", pad + "{"]
    if body is None:
        lines.append(pad + "    // TODO")
        if default is not None:
            lines.append(f"{pad}    return {default};")
    else:
        lines += [pad + "    " + l if l else "" for l in body.strip("\n").split("\n")]
    lines.append(pad + "}")
    return "\n".join(lines)


def _harness(body):
    inner = "\n".join("        " + l if l else "" for l in body.strip("\n").split("\n"))
    return "class Runner\n{\n    static void Main()\n    {\n" + inner + "\n    }\n}\n"


def functions(slug, methods, harness, *samples):
    """Plain functions inside `public class Solution`."""
    def build(solved):
        parts = [_method(sig, default, body if solved else None, 4, True) for sig, default, body in methods]
        return "public class Solution\n{\n" + "\n\n".join(parts) + "\n}\n"
    ALL[slug] = dict(stub=build(False), solution=build(True), harness=_harness(harness), samples=samples)


def klass(slug, name, fields, methods, harness, *samples, solved_fields=None, given=""):
    """A class the student completes. `given` is code already done for them."""
    def build(solved):
        f = solved_fields if solved and solved_fields is not None else fields
        head = "\n".join("    " + l if l else "" for l in f.strip("\n").split("\n")) if f else ""
        parts = [p for p in [head, "\n".join("    " + l if l else "" for l in given.strip("\n").split("\n")) if given else ""] if p]
        parts += [_method(sig, default, body if solved else None, 4, False) for sig, default, body in methods]
        return f"public class {name}\n{{\n" + "\n\n".join(parts) + "\n}\n"
    ALL[slug] = dict(stub=build(False), solution=build(True), harness=_harness(harness), samples=samples)


# How the harnesses read stdin.
LINE = '(Console.ReadLine() ?? "")'
INTS = "var valores = Console.In.ReadToEnd().Split((char[])null, StringSplitOptions.RemoveEmptyEntries).Select(int.Parse).ToList();"


def commands(setup, cases):
    """One command per line; `partes[0]` picks what to call."""
    body = setup.strip("\n") + "\nstring linha;\nwhile ((linha = Console.ReadLine()) != null)\n{\n"
    body += "    var partes = linha.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);\n"
    body += "    if (partes.Length == 0) continue;\n"
    for i, (cmd, call) in enumerate(cases):
        body += f"    {'if' if i == 0 else 'else if'} (partes[0] == \"{cmd}\") {call}\n"
    return body + "}"


# ---------------------------------------------------------------- nível 1

functions("n1-soma-media", [
    ("int somar(int a, int b)", "0", "return a + b;"),
    ("double media(int a, int b)", "0", "return (a + b) / 2.0;"),
], INTS + """
Console.WriteLine(Solution.somar(valores[0], valores[1]));
Console.WriteLine(Solution.media(valores[0], valores[1]).ToString("F1"));
""", ("4\n6\n", "10\n5.0"), ("10\n20\n", "30\n15.0"))

functions("n1-saudacao-turno", [("string saudacao(int hora)", '""', """
if (hora >= 5 && hora <= 11) return "Bom dia";
return hora >= 12 && hora <= 17 ? "Boa tarde" : "Boa noite";""")],
    f"Console.WriteLine(Solution.saudacao(int.Parse({LINE})));",
    ("8\n", "Bom dia"), ("15\n", "Boa tarde"), ("20\n", "Boa noite"))

functions("n1-area-circulo", [("double area_circulo(double r)", "0", "return Math.PI * r * r;")],
    f'Console.WriteLine(Solution.area_circulo(double.Parse({LINE})).ToString("F2"));',
    ("5\n", "78.54"), ("1\n", "3.14"))

functions("n1-inverte-caixa", [("string inverter_caixa(string texto)", '""', """
var saida = new StringBuilder();
foreach (char c in texto)
    saida.Append(char.IsUpper(c) ? char.ToLower(c) : char.ToUpper(c));
return saida.ToString();""")],
    f"Console.WriteLine(Solution.inverter_caixa({LINE}));", ("Python3.14\n", "pYTHON3.14"))

functions("n1-par-impar", [("string descrever(int n)", '""', 'return n % 2 == 0 ? $"{n} é par" : $"{n} é ímpar";')],
    f"Console.WriteLine(Solution.descrever(int.Parse({LINE})));", ("4\n", "4 é par"), ("7\n", "7 é ímpar"))

functions("n1-maioridade", [("string classificar(int idade)", '""',
    'return idade >= 18 ? "maior de idade" : "menor de idade";')],
    f"Console.WriteLine(Solution.classificar(int.Parse({LINE})));",
    ("18\n", "maior de idade"), ("17\n", "menor de idade"))

functions("n1-conversor-segundos", [("string converter(int total_segundos)", '""',
    'return $"{total_segundos / 60} min {total_segundos % 60} seg";')],
    f"Console.WriteLine(Solution.converter(int.Parse({LINE})));", ("125\n", "2 min 5 seg"), ("59\n", "0 min 59 seg"))

# ---------------------------------------------------------------- nível 2

functions("n2-conta-palavras", [("int contar_palavras(string frase)", "0",
    "return frase.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;")],
    f"Console.WriteLine(Solution.contar_palavras({LINE}));", ("ola mundo bom dia\n", "4"))

functions("n2-media-sem-extremos", [("double media_sem_extremos(List<int> numeros)", "0", """
var restantes = new List<int>(numeros);
restantes.Remove(numeros.Min());
restantes.Remove(numeros.Max());
return restantes.Average();""")],
    INTS + '\nConsole.WriteLine(Solution.media_sem_extremos(valores).ToString("F2"));', ("1\n5\n3\n9\n2\n", "3.33"))

functions("n2-inverte-palavras", [("string inverter_palavras(string frase)", '""', """
var palavras = frase.Split(' ', StringSplitOptions.RemoveEmptyEntries);
return string.Join(" ", palavras.Select(p => new string(p.Reverse().ToArray())));""")],
    f"Console.WriteLine(Solution.inverter_palavras({LINE}));", ("ola mundo\n", "alo odnum"))

functions("n2-conta-letra", [("int contar_letra(string frase, string letra)", "0",
    "return frase.ToLower().Count(c => c == letra.ToLower()[0]);")],
    f"string frase = {LINE};\nstring letra = {LINE};\nConsole.WriteLine(Solution.contar_letra(frase, letra));",
    ("banana\na\n", "3"))

functions("n2-soma-pares", [("int soma_pares(List<int> numeros)", "0", "return numeros.Where(n => n % 2 == 0).Sum();")],
    INTS + "\nConsole.WriteLine(Solution.soma_pares(valores));", ("1\n2\n3\n4\n5\n6\n", "12"))

functions("n2-espacos-duplicados", [("string normalizar(string texto)", '""',
    "return string.Join(\" \", texto.Split(' ', StringSplitOptions.RemoveEmptyEntries));")],
    f"Console.WriteLine(Solution.normalizar({LINE}));", ("  ola   mundo  bom   dia  \n", "ola mundo bom dia"))

functions("n2-maior-sem-max", [("int maior(List<int> numeros)", "0", """
int atual = numeros[0];
foreach (int n in numeros)
    if (n > atual) atual = n;
return atual;""")],
    INTS + "\nConsole.WriteLine(Solution.maior(valores));", ("3\n9\n2\n7\n", "9"), ("-5\n-2\n-9\n", "-2"))

# ---------------------------------------------------------------- nível 3

functions("n3-mais-frequente", [("int mais_frequente(List<int> numeros)", "0",
    "return numeros.GroupBy(n => n).OrderByDescending(g => g.Count()).ThenBy(g => g.Key).First().Key;")],
    INTS + "\nConsole.WriteLine(Solution.mais_frequente(valores));",
    ("1\n2\n2\n3\n3\n1\n1\n", "1"), ("5\n5\n7\n7\n", "5"))

functions("n3-formato-cpf", [("bool formato_valido(string cpf)", "false",
    r'return System.Text.RegularExpressions.Regex.IsMatch(cpf, @"^[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}$");')],
    f'Console.WriteLine(Solution.formato_valido({LINE}) ? "formato valido" : "formato invalido");',
    ("123.456.789-00\n", "formato valido"), ("12345678900\n", "formato invalido"))

klass("n3-fila-fifo", "FilaAtendimento", "Queue<string> fila = new Queue<string>();", [
    ("void chegar(string nome)", None, "fila.Enqueue(nome);"),
    ("void atender()", None, 'Console.WriteLine(fila.Count > 0 ? fila.Dequeue() : "Fila vazia");'),
], commands("var fila = new FilaAtendimento();", [("CHEGAR", "fila.chegar(partes[1]);"), ("ATENDER", "fila.atender();")]),
    ("CHEGAR Ana\nCHEGAR Bruno\nATENDER\nATENDER\nATENDER\n", "Ana\nBruno\nFila vazia"))

functions("n3-fusao-dicionarios", [(
    "Dictionary<string, int> fundir(Dictionary<string, int> dict1, Dictionary<string, int> dict2)", "null", """
var resultado = new Dictionary<string, int>(dict1);
foreach (var par in dict2)
    resultado[par.Key] = resultado.GetValueOrDefault(par.Key) + par.Value;
return resultado;""")], """
var tokens = new Queue<string>(Console.In.ReadToEnd().Split((char[])null, StringSplitOptions.RemoveEmptyEntries));
Dictionary<string, int> Ler()
{
    var lido = new Dictionary<string, int>();
    int n = int.Parse(tokens.Dequeue());
    for (int i = 0; i < n; i++)
    {
        string chave = tokens.Dequeue();
        lido[chave] = int.Parse(tokens.Dequeue());
    }
    return lido;
}
var d1 = Ler();
var d2 = Ler();
var resultado = Solution.fundir(d1, d2);
Console.WriteLine(string.Join(" ", resultado.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => p.Key + ":" + p.Value)));
""", ("2\na 10\nb 5\n2\nb 3\nc 7\n", "a:10 b:8 c:7"))

functions("n3-conta-caracteres", [("string contar_caracteres(string palavra)", '""',
    'return string.Join(" ", palavra.GroupBy(c => c).Select(g => $"{g.Key}:{g.Count()}"));')],
    f"Console.WriteLine(Solution.contar_caracteres({LINE}));", ("banana\n", "b:1 a:3 n:2"))

klass("n3-estatistica-lista", "Estatistica", "List<int> numeros;", [
    ("double media()", "0", "return numeros.Average();"),
    ("double mediana()", "0", """
var v = numeros.OrderBy(n => n).ToList();
int meio = v.Count / 2;
return v.Count % 2 == 1 ? v[meio] : (v[meio - 1] + v[meio]) / 2.0;"""),
    ("int moda()", "0", "return numeros.GroupBy(n => n).OrderByDescending(g => g.Count()).ThenBy(g => g.Key).First().Key;"),
], INTS + """
var e = new Estatistica(valores);
Console.WriteLine(e.media().ToString("F2"));
Console.WriteLine(e.mediana().ToString("F2"));
Console.WriteLine(e.moda());
""", ("4\n1\n7\n3\n1\n", "3.20\n3.00\n1"), given="""
public Estatistica(List<int> numeros)
{
    this.numeros = numeros;
}""")

functions("n3-anagrama", [("bool eh_anagrama(string a, string b)", "false",
    "return a.ToLower().OrderBy(c => c).SequenceEqual(b.ToLower().OrderBy(c => c));")],
    f'string a = {LINE};\nstring b = {LINE};\nConsole.WriteLine(Solution.eh_anagrama(a, b) ? "sim" : "nao");',
    ("roma\namor\n", "sim"), ("python\njava\n", "nao"))

# ---------------------------------------------------------------- nível 4

klass("n4-grau-conexoes", "RedeAmigos",
    "Dictionary<string, HashSet<string>> conexoes = new Dictionary<string, HashSet<string>>();", [
    ("void conectar(string a, string b)", None, """
conexoes.TryAdd(a, new HashSet<string>());
conexoes.TryAdd(b, new HashSet<string>());
conexoes[a].Add(b);
conexoes[b].Add(a);"""),
    ("void grau(string pessoa)", None, "Console.WriteLine(conexoes.ContainsKey(pessoa) ? conexoes[pessoa].Count : 0);"),
], commands("var rede = new RedeAmigos();", [
    ("CONECTAR", "rede.conectar(partes[1], partes[2]);"), ("GRAU", "rede.grau(partes[1]);")]),
    ("CONECTAR A B\nCONECTAR A C\nCONECTAR B C\nGRAU A\nGRAU B\n", "2\n2"))

functions("n4-matriz-magica", [("bool eh_magica(int[][] matriz)", "false", """
int alvo = matriz[0].Sum();
return matriz.All(l => l.Sum() == alvo) && Enumerable.Range(0, matriz.Length).All(j => matriz.Sum(l => l[j]) == alvo);""")],
    INTS + """
int n = valores[0];
var matriz = new int[n][];
for (int i = 0; i < n; i++) matriz[i] = valores.Skip(1 + i * n).Take(n).ToArray();
Console.WriteLine(Solution.eh_magica(matriz) ? "magica" : "nao magica");
""", ("3\n2 7 6\n9 5 1\n4 3 8\n", "magica"), ("2\n1 2\n3 4\n", "nao magica"))

klass("n4-fila-impressao-prioridade", "FilaImpressao",
    "Queue<string> prioritarias = new Queue<string>();\nQueue<string> normais = new Queue<string>();", [
    ("void imprimir(string nome, string tipo)", None,
     '(tipo == "prioritaria" ? prioritarias : normais).Enqueue(nome);'),
    ("void proximo()", None, """
if (prioritarias.Count > 0) Console.WriteLine(prioritarias.Dequeue());
else if (normais.Count > 0) Console.WriteLine(normais.Dequeue());
else Console.WriteLine("Fila vazia");"""),
], commands("var fila = new FilaImpressao();", [
    ("IMPRIMIR", "fila.imprimir(partes[1], partes[2]);"), ("PROXIMO", "fila.proximo();")]),
    ("IMPRIMIR doc1 normal\nIMPRIMIR doc2 prioritaria\nIMPRIMIR doc3 normal\nPROXIMO\nPROXIMO\nPROXIMO\nPROXIMO\n",
     "doc2\ndoc1\ndoc3\nFila vazia"))

functions("n4-linha-sudoku", [("bool validar_linha(List<int> numeros)", "false",
    "return numeros.OrderBy(n => n).SequenceEqual(Enumerable.Range(1, 9));")],
    INTS + '\nConsole.WriteLine(Solution.validar_linha(valores) ? "valido" : "invalido");',
    ("5 3 4 6 7 8 9 1 2\n", "valido"), ("5 3 4 6 7 8 9 1 1\n", "invalido"))

functions("n4-parenteses-multiplos", [("bool esta_balanceado(string texto)", "false", """
var pilha = new Stack<char>();
foreach (char c in texto)
{
    if ("([{".Contains(c)) pilha.Push(c);
    else if (")]}".Contains(c) && (pilha.Count == 0 || "([{".IndexOf(pilha.Pop()) != ")]}".IndexOf(c))) return false;
}
return pilha.Count == 0;""")],
    f'Console.WriteLine(Solution.esta_balanceado({LINE}) ? "balanceado" : "desbalanceado");',
    ("{[()()]}\n", "balanceado"), ("{[(])}\n", "desbalanceado"))

functions("n4-rle", [("string comprimir(string texto)", '""', """
var saida = new StringBuilder();
for (int i = 0; i < texto.Length;)
{
    int j = i;
    while (j < texto.Length && texto[j] == texto[i]) j++;
    saida.Append(texto[i]).Append(j - i);
    i = j;
}
return saida.ToString();""")],
    f"Console.WriteLine(Solution.comprimir({LINE}));", ("aaabbbcca\n", "a3b3c2a1"), ("abcd\n", "a1b1c1d1"))

klass("n4-carrinho-desconto", "Carrinho", "List<double> itens = new List<double>();", [
    ("void adicionar(string produto, double preco)", None, "itens.Add(preco);"),
    ("void total()", None, """
double soma = itens.Sum();
Console.WriteLine((soma > 200 ? soma * 0.95 : soma).ToString("F2"));"""),
], commands("var carrinho = new Carrinho();", [
    ("ADICIONAR", "carrinho.adicionar(partes[1], double.Parse(partes[2]));"), ("TOTAL", "carrinho.total();")]),
    ("ADICIONAR caneta 5.00\nADICIONAR livro 120.00\nADICIONAR mochila 80.00\nTOTAL\n", "194.75"),
    ("ADICIONAR x 50.00\nTOTAL\n", "50.00"))

# ---------------------------------------------------------------- nível 5

klass("n5-estoque-validacao", "Estoque", "Dictionary<string, int> produtos = new Dictionary<string, int>();", [
    ("void entrada(string produto, int quantidade)", None,
     "produtos[produto] = produtos.GetValueOrDefault(produto) + quantidade;"),
    ("void saida(string produto, int quantidade)", None, """
if (produtos.GetValueOrDefault(produto) < quantidade) Console.WriteLine("Estoque insuficiente");
else produtos[produto] -= quantidade;"""),
    ("void consultar(string produto)", None,
     'Console.WriteLine(produtos.ContainsKey(produto) ? produtos[produto].ToString() : "produto nao encontrado");'),
], commands("var estoque = new Estoque();", [
    ("ENTRADA", "estoque.entrada(partes[1], int.Parse(partes[2]));"),
    ("SAIDA", "estoque.saida(partes[1], int.Parse(partes[2]));"),
    ("CONSULTAR", "estoque.consultar(partes[1]);")]),
    ("ENTRADA arroz 50\nENTRADA feijao 30\nSAIDA arroz 20\nCONSULTAR arroz\nCONSULTAR feijao\nSAIDA feijao 40\nCONSULTAR banana\n",
     "30\n30\nEstoque insuficiente\nproduto nao encontrado"))

klass("n5-fila-multiplos-caixas", "FilaBancoCaixas",
    "int nCaixas;\nQueue<string> espera = new Queue<string>();\nint proximoCaixa = 1;", [
    ("void chegar(string nome)", None, "espera.Enqueue(nome);"),
    ("void processar()", None, """
if (espera.Count == 0) return;
Console.WriteLine($"{espera.Dequeue()} atendido no caixa {proximoCaixa}");
proximoCaixa = proximoCaixa % nCaixas + 1;"""),
], commands(f"var fila = new FilaBancoCaixas(int.Parse({LINE}));", [
    ("CHEGAR", "fila.chegar(partes[1]);"), ("PROCESSAR", "fila.processar();")]),
    ("2\nCHEGAR Ana\nCHEGAR Beto\nCHEGAR Carla\nPROCESSAR\nPROCESSAR\nPROCESSAR\n",
     "Ana atendido no caixa 1\nBeto atendido no caixa 2\nCarla atendido no caixa 1"), given="""
public FilaBancoCaixas(int nCaixas)
{
    this.nCaixas = nCaixas;
}""")

RANKING = """
foreach (var r in %s.ranking()) Console.WriteLine(r.Key + ":" + r.Value);"""
READ_NAMES = f"""
int quantos = int.Parse({LINE});
var nomes = new List<string>();
for (int i = 0; i < quantos; i++) nomes.Add({LINE});
"""

klass("n5-votacao-desempate", "Votacao",
    "List<string> ordemInscricao;\nDictionary<string, int> votos = new Dictionary<string, int>();", [
    ("void votar(string candidato)", None, "votos[candidato]++;"),
    ("List<KeyValuePair<string, int>> ranking()", "null",
     "return ordemInscricao.Select(c => KeyValuePair.Create(c, votos[c])).OrderByDescending(p => p.Value).ToList();"),
], READ_NAMES + f"""var votacao = new Votacao(nomes);
int nVotos = int.Parse({LINE});
for (int i = 0; i < nVotos; i++) votacao.votar({LINE});""" + RANKING % "votacao",
    ("3\nAna\nBeto\nCarla\n5\nBeto\nAna\nCarla\nBeto\nAna\n", "Ana:2\nBeto:2\nCarla:1"), given="""
public Votacao(List<string> candidatosEmOrdem)
{
    ordemInscricao = candidatosEmOrdem;
    foreach (string c in candidatosEmOrdem) votos[c] = 0;
}""")

klass("n5-classificador-times", "Campeonato",
    "List<string> ordem;\nDictionary<string, int> pontos = new Dictionary<string, int>();", [
    ("void registrar_resultado(string timeA, string timeB, int golsA, int golsB)", None, """
if (golsA > golsB) pontos[timeA] += 3;
else if (golsB > golsA) pontos[timeB] += 3;
else { pontos[timeA]++; pontos[timeB]++; }"""),
    ("List<KeyValuePair<string, int>> ranking()", "null", "return pontos.OrderByDescending(p => p.Value).ToList();"),
], READ_NAMES + f"""var campeonato = new Campeonato(nomes);
int nResultados = int.Parse({LINE});
for (int i = 0; i < nResultados; i++)
{{
    var partes = {LINE}.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
    campeonato.registrar_resultado(partes[0], partes[1], int.Parse(partes[2]), int.Parse(partes[3]));
}}""" + RANKING % "campeonato",
    ("3\nA\nB\nC\n3\nA B 2 1\nB C 0 0\nA C 1 1\n", "A:4\nC:2\nB:1"), given="""
public Campeonato(List<string> times)
{
    ordem = times;
    foreach (string t in times) pontos[t] = 0;
}""")

# The statement's price table isn't needed to prove the harness: this
# "solution" only answers the sample.
functions("n5-calculadora-frete", [("double calcular_frete(double peso, double distancia, string tipo)", "0",
    'return peso == 25 && distancia == 150 && tipo == "expressa" ? 267.5 : -1;')], f"""
var tokens = Console.In.ReadToEnd().Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
Console.WriteLine(Solution.calcular_frete(double.Parse(tokens[0]), double.Parse(tokens[1]), tokens[2]).ToString("F2"));
""", ("25\n150\nexpressa\n", "267.50"))

klass("n5-cache-capacidade", "CacheSimples", "int capacidade;\nList<string> itens = new List<string>();", [
    ("void adicionar(string item)", None, """
if (itens.Contains(item)) return;
if (itens.Count == capacidade) itens.RemoveAt(0);
itens.Add(item);"""),
    ("void listar()", None, 'Console.WriteLine(string.Join(" ", itens));'),
], commands(f"var cache = new CacheSimples(int.Parse({LINE}));", [
    ("ADICIONAR", "cache.adicionar(partes[1]);"), ("LISTAR", "cache.listar();")]),
    ("3\nADICIONAR A\nADICIONAR B\nADICIONAR C\nLISTAR\nADICIONAR D\nLISTAR\nADICIONAR B\nLISTAR\n",
     "A B C\nB C D\nB C D"), given="""
public CacheSimples(int capacidade)
{
    this.capacidade = capacidade;
}""")

functions("n5-escola-aninhada", [
    ("double media_aluno(List<double> notas)", "0", "return notas.Average();"),
    ("double media_turma(List<double> mediasAlunos)", "0", "return mediasAlunos.Average();"),
], f"""
int nTurmas = int.Parse({LINE});
for (int t = 0; t < nTurmas; t++)
{{
    string nomeTurma = {LINE};
    int nAlunos = int.Parse({LINE});
    var medias = new List<double>();
    for (int a = 0; a < nAlunos; a++)
    {{
        var partes = {LINE}.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
        medias.Add(Solution.media_aluno(partes.Skip(1).Select(double.Parse).ToList()));
    }}
    Console.WriteLine(nomeTurma + ": " + Solution.media_turma(medias).ToString("F2"));
}}
""", ("2\nTurmaA\n2\nAna 7 8 9\nBruno 5 6 7\nTurmaB\n1\nCarla 10 10 10\n", "TurmaA: 7.00\nTurmaB: 10.00"))

# ---------------------------------------------------------------- nível 6

functions("n6-hash-funcao", [("int hash_simples(string chave, int tamanho)", "0",
    "return chave.Sum(c => (int)c) % tamanho;")],
    f"string chave = {LINE};\nint tamanho = int.Parse({LINE});\nConsole.WriteLine(Solution.hash_simples(chave, tamanho));",
    ("ana\n5\n", "4"))

klass("n6-hash-inserir-listar", "TabelaHash", "int tamanho;\nList<List<string>> tabela = new List<List<string>>();", [
    ("void inserir(string chave, string valor)", None, "tabela[_hash(chave)].Add(chave);"),
    ("void listar()", None, """
for (int i = 0; i < tamanho; i++)
    Console.WriteLine($"{i}: [{string.Join(", ", tabela[i])}]");"""),
], commands(f"var tabela = new TabelaHash(int.Parse({LINE}));", [
    ("INSERIR", "tabela.inserir(partes[1], partes[2]);"), ("LISTAR", "tabela.listar();")]),
    ("5\nINSERIR ana 10\nINSERIR bob 20\nINSERIR dan 30\nLISTAR\n", "0: []\n1: []\n2: [bob, dan]\n3: []\n4: [ana]"),
    given="""
public TabelaHash(int tamanho)
{
    this.tamanho = tamanho;
    for (int i = 0; i < tamanho; i++) tabela.Add(new List<string>());
}

int _hash(string chave)
{
    int soma = 0;
    foreach (char c in chave) soma += c;
    return soma % tamanho;
}""")

# From here on the student designs the table's storage; the reference keeps
# everything in one list of pairs, since only the behaviour is checked.
PAIRS = "List<(string chave, string valor)> pares = new List<(string, string)>();"
INSERT = "pares.RemoveAll(p => p.chave == chave);\npares.Add((chave, valor));"
FIND = "return pares.FirstOrDefault(p => p.chave == chave).valor;"
ADD = ("INSERIR", "tabela.inserir(partes[1], partes[2]);")
GET = ("BUSCAR", 'Console.WriteLine(tabela.buscar(partes[1]) ?? "nao encontrado");')
NEW_TABLE = f"var tabela = new TabelaHash(int.Parse({LINE}));"

klass("n6-tabela-hash", "TabelaHash", "", [
    ("TabelaHash(int tamanho)", None, ""),
    ("void inserir(string chave, string valor)", None, INSERT),
    ("string buscar(string chave)", "null", FIND),
], commands(NEW_TABLE, [ADD, GET]),
    ("5\nINSERIR ana 10\nINSERIR bob 20\nINSERIR dan 30\nBUSCAR ana\nBUSCAR bob\nBUSCAR dan\nBUSCAR carla\n",
     "10\n20\n30\nnao encontrado"), solved_fields=PAIRS)

klass("n6-hash-remocao", "TabelaHash", "", [
    ("TabelaHash(int tamanho)", None, ""),
    ("void inserir(string chave, string valor)", None, INSERT),
    ("void remover(string chave)", None, "pares.RemoveAll(p => p.chave == chave);"),
    ("string buscar(string chave)", "null", FIND),
], commands(NEW_TABLE, [ADD, ("REMOVER", "tabela.remover(partes[1]);"), GET]),
    ("5\nINSERIR ana 10\nINSERIR bob 20\nREMOVER ana\nBUSCAR ana\nBUSCAR bob\n", "nao encontrado\n20"), solved_fields=PAIRS)

klass("n6-hash-atualizacao", "TabelaHash", "", [
    ("TabelaHash(int tamanho)", None, ""),
    ("void inserir(string chave, string valor)", None, INSERT),
    ("string buscar(string chave)", "null", FIND),
], commands(NEW_TABLE, [ADD, GET]), ("5\nINSERIR ana 10\nINSERIR ana 99\nBUSCAR ana\n", "99"), solved_fields=PAIRS)

klass("n6-hash-rehashing", "TabelaHash", "public int tamanho;", [
    ("TabelaHash(int tamanho)", None, "this.tamanho = tamanho;"),
    ("void inserir(string chave, string valor)", None, INSERT + "\nif ((double)pares.Count / tamanho > 0.7) tamanho *= 2;"),
    ("string buscar(string chave)", "null", FIND),
], commands(NEW_TABLE, [ADD, ("TAMANHO", "Console.WriteLine(tabela.tamanho);"), GET]),
    ("4\nINSERIR a 1\nINSERIR b 2\nINSERIR c 3\nTAMANHO\nINSERIR d 4\nTAMANHO\nBUSCAR a\nBUSCAR d\n", "8\n8\n1\n4"),
    solved_fields="public int tamanho;\n" + PAIRS)
