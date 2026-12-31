// Planilha de exemplo: vendas inventadas de uma papelaria que não existe, com erros comuns de quem digita.
// Só os dados estão aqui. Quem acha os erros é o mesmo código que lê as planilhas de verdade.

// O mês de outubro serve para experimentar a comparação: outras vendas dos mesmos clientes, com dois nomes errados.
function planilhaDeExemplo({ mes = 11 } = {}) {
  const outubro = mes === 10;
  const produtos = [
    ["Caderno 10 matérias", 24.9], ["Caixa de canetas", 42], ["Papel A4", 29.9], ["Mochila escolar", 129.9],
    ["Lápis de cor", 36.5], ["Agenda 2027", 39.9], ["Cola bastão", 7.5], ["Tesoura", 11.9],
    ["Calculadora", 58], ["Marca-texto", 18.6],
  ];
  const clientes = [
    ["Mariana Souza", "Fortaleza"], ["Paulo Teles", "Fortaleza"], ["Escola Aurora", "Caucaia"], ["Bruna Castro", "Fortaleza"],
    ["Igor Paiva", "Eusébio"], ["Lívia Rocha", "Maracanaú"], ["Oficina Prado", "Fortaleza"], ["Caio Mendes", "Aquiraz"],
    ["Renata Lopes", "Fortaleza"], ["Clínica Vida Boa", "Fortaleza"], ["Davi Moura", "Caucaia"], ["Sônia Freire", "Fortaleza"],
    ["Hugo Lima", "Eusébio"], ["Tânia Reis", "Maracanaú"],
  ];
  // 2026 sem domingos e sem feriados: 2 e 20 de novembro, 12 de outubro
  const dias = outubro ? [...Array(31)].map((_, i) => i + 1).filter(d => d % 7 !== 4 && d !== 12)
    : [...Array(30)].map((_, i) => i + 1).filter(d => d % 7 !== 1 && d !== 2 && d !== 20);

  let semente = outubro ? 29 : 11;
  const sorteio = n => (semente = (semente * 1103515245 + 12345) % 2147483648) / 2147483648 * n | 0;
  const vendas = [];
  for (let i = 0; i < 60; i++) {
    const [cliente, cidade] = clientes[sorteio(clientes.length)], [produto, preco] = produtos[sorteio(produtos.length)];
    const quant = 1 + sorteio(6), dia = dias[i * dias.length / 60 | 0];
    vendas.push({ pedido: (outubro ? 4041 : 4101) + i, data: diasDaData(2026, mes, dia), cliente, cidade, produto, quant, preco, total: preco * quant });
  }
  const venda = (linha, produto, quant) => {
    const preco = produtos.find(p => p[0] === produto)[1];
    return Object.assign(vendas[linha - 2], { produto, quant, preco, total: preco * quant });
  };

  // os erros de propósito (o número é o da linha no Excel)
  if (outubro) vendas.filter(v => v.cidade === "Fortaleza").slice(3, 5).forEach((v, i) => { v.cidade = ["Fortalesa", "fortaleza-ce"][i]; });
  else errosDeNovembro();

  function errosDeNovembro() {
    venda(5, "Tesoura", 2);
    venda(7, "Calculadora", 3).total = 147;
    venda(33, "Papel A4", 5).total = 194.5;
    Object.assign(venda(11, "Mochila escolar", 1), { preco: 1299, total: 1299 });
    venda(26, "Mochila escolar", 1);
    Object.assign(venda(15, "Agenda 2027", 4), { cliente: "Mariana Souza", cidade: "Fortaleza" });
    Object.assign(vendas[14], vendas[13], { pedido: 4115, cliente: "Mariana Sousa" });
    for (const [linha, cidade] of [[4, "FORTALEZA"], [21, "fortaleza-ce"], [30, "FORTALEZA"], [49, "FORTALEZA"], [19, "Fortalesa"]]) vendas[linha - 2].cidade = cidade;
    vendas[21].data = "2026-11-12";
    vendas[36].data = "18.11.26";
    vendas[44].data = "23 nov 26";
    venda(28, "Papel A4", 2).preco = "29.90";
    venda(40, "Lápis de cor", 2).preco = "36,5O";
    venda(53, "Cola bastão", 6).preco = "R$7,50 un";
    venda(36, "Agenda 2027", 2).preco = "";
    vendas[58].data = "31/11/2026";
  }

  const texto = s => s ? { t: "s", v: s, s } : VAZIA;
  const numero = casas => v => typeof v === "number" ? { t: "n", v: Math.round(v * 100) / 100, s: numeroEscrito(v, casas, casas > 0) } : texto(v);
  const data = v => typeof v === "number" ? { t: "d", v, s: dataEscrita(v) } : texto(v);
  const jeito = { pedido: numero(0), data, cliente: texto, cidade: texto, produto: texto, quant: numero(0), preco: numero(2), total: numero(2) };
  const titulos = ["Pedido", "Data", "Cliente", "Cidade", "Produto", "Quant.", "Preço", "Total"].map(texto);
  const linhas = vendas.map(v => Object.keys(jeito).map(c => jeito[c](v[c])));
  return { abas: [{ nome: "Vendas", linhas: [titulos, ...linhas], tudoTexto: false }] };
}

// O exemplo vira um arquivo de verdade, para passar pelo mesmo caminho de qualquer outro
function arquivoDeExemplo(opcoes) {
  const [aba] = planilhaDeExemplo(opcoes).abas;
  const linhas = aba.linhas.map(l => l.map(c => c.t === "d" ? { data: c.v } : c.t === "n" && c.s.includes(",") ? { dinheiro: c.v } : c.t ? c.v : null));
  return criarXlsx(aba.nome, linhas, [9, 12, 20, 14, 22, 8, 12, 12]);
}
