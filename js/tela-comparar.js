// A tela que põe duas planilhas lado a lado.

let outra = null;      // { arquivo, tabela, linhas, pistas }
let comparado = null;

const CONVITE_DA_OUTRA = [$("outro-recado").textContent, $("outro-escolher").textContent];
function recadoDaOutra(titulo = CONVITE_DA_OUTRA[0], texto = CONVITE_DA_OUTRA[1], erro = false) {
  $("outro-recado").textContent = titulo;
  $("outro-escolher").textContent = texto;
  $("outro-escolher").classList.toggle("erro", erro);
}

function esquecerComparacao() {
  outra = comparado = null;
  recadoDaOutra();
}

async function abrirOutra(arquivo, bytes) {
  if (!arquivo) return;
  recadoDaOutra("Lendo a planilha", arquivo.name);
  await new Promise(r => setTimeout(r, 30));
  try {
    const nova = await lerArquivo(arquivo.name, bytes || new Uint8Array(await arquivo.arrayBuffer()));
    recadoDaOutra("Procurando erros", arquivo.name);
    await new Promise(r => setTimeout(r, 30));
    const mesma = nova.abas.find(a => a.nome === trabalho.aba.nome) || nova.abas[maiorAba(nova)], t = montarTabela(mesma);
    const pistasDela = investigar(t); // também serve para entender as contas da outra
    const [aqui, la] = nomesCurtos(planilha.arquivo, arquivo.name);
    outra = { aqui, la, so: aqui === "Nesta" ? ["Só nesta", "Só na outra"] : [`Só em ${aqui}`, `Só em ${la}`], arquivo: arquivo.name, tabela: t, linhas: linhasProntas(t), pistas: pistasDela.length };
    if (!colunasIguais(tabela, t).length) { outra = null; throw new ErroDeLeitura("As duas planilhas não têm nenhuma coluna com o mesmo nome."); }
    recadoDaOutra();
    montarComparacao();
  } catch (e) {
    if (!(e instanceof ErroDeLeitura)) console.error(e);
    recadoDaOutra("Não deu para comparar", e instanceof ErroDeLeitura ? e.message : "Este arquivo não abriu. Tente salvar de novo como .xlsx.", true);
  }
}

function montarComparacao() {
  $("c-nesta").textContent = planilha.arquivo;
  for (const id of ["c-linha-outra", "c-contas", "c-escolhas", "c-baixar", "c-trocar", "papel-da-comparacao"]) $(id).hidden = !outra;
  $("solte-outra").hidden = !!outra;
  $("c-exemplo").hidden = !!outra || !planilha.exemplo;
  $("c-aviso").textContent = "";
  $("c-titulo").textContent = "Comparar";
  if (!outra) return;
  $("c-outra").textContent = outra.arquivo;
  const nesta = { tabela, linhas: linhasProntas(tabela, trabalho.decidido) };
  const antigo = comparado?.trabalho === trabalho && comparado.outra === outra ? comparado : null;
  const r = comparar(nesta, outra);
  if (!r) { esquecerComparacao(); montarComparacao(); return; } // a aba aberta agora não combina com a outra planilha
  const daOutra = new Map(r.pares), somas = colunasDeSoma(tabela).filter(c => daOutra.get(c)?.tipo === "numero");
  const grupos = colunasDeGrupo(tabela).filter(c => daOutra.get(c)?.tipo === c.tipo), melhor = colunaDaSoma(tabela);
  comparado = {
    ...r, trabalho, outra, nesta, daOutra, grupos,
    ver: antigo?.ver ?? (r.linhas || !grupos.length ? "linhas" : "totais"),
    soma: antigo?.soma ?? String((somas.includes(melhor) ? melhor : somas[0])?.k ?? ""), grupo: antigo?.grupo ?? String(grupos[0]?.k ?? ""),
  };
  opcoes($("c-soma"), somas, "Quantidade de linhas");
  opcoes($("c-grupo"), grupos);
  $("c-ver").parentElement.hidden = !r.linhas || !grupos.length;
  $("c-ver").value = comparado.ver;
  $("c-soma").value = comparado.soma;
  $("c-grupo").value = comparado.grupo;
  desenharComparacao();
}

function desenharComparacao() {
  const { ver, linhas, grupos } = comparado, totais = ver === "totais";
  for (const e of document.querySelectorAll(".so-totais")) e.hidden = !totais;
  $("comparadas").classList.toggle("barras", totais);
  const contas = [];
  if (!linhas && !grupos.length) {
    $("c-titulo").textContent = "Listas diferentes";
    $("comparadas").replaceChildren(linhaUnica("As linhas das duas não combinam, e não há grupos para somar."));
    $("c-baixar").hidden = true;
  } else if (totais) contas.push(...desenharTotais());
  else contas.push(...desenharDiferencas());
  if (comparado.soNesta.length) contas.push([`Colunas: ${outra.so[0].toLowerCase()}`, porExtenso(comparado.soNesta, 3)]);
  if (comparado.soNaOutra.length) contas.push([`Colunas: ${outra.so[1].toLowerCase()}`, porExtenso(comparado.soNaOutra, 3)]);
  if (outra.pistas) contas.push([`Erros para ver em ${outra.la === "Na outra" ? "outra" : outra.la}`, outra.pistas.toLocaleString("pt-BR")]);
  $("c-contas").replaceChildren(...contas.map(([dt, dd]) => { const d = cria("div"); d.append(cria("dt", "", dt), cria("dd", "", dd)); return d; }));
}

const linhaUnica = (texto, colunas = 1) => {
  const corpo = cria("tbody"), tr = cria("tr"), td = cria("td", "", texto);
  td.colSpan = colunas;
  tr.append(td);
  corpo.append(tr);
  return corpo;
};

// ---------- linha por linha ----------

// A primeira coluna de texto ajuda a reconhecer a linha
function apelido(linha, t, k) {
  const c = t.colunas.find(c => c.tipo === "texto" && !c.codigo && c.k !== k && linha.s[c.k]);
  return [k !== undefined && linha.s[k], c && linha.s[c.k]].filter(Boolean).join(", ");
}

function listaDeDiferencas() {
  const { linhas: r, daOutra } = comparado, k2 = r.k === undefined ? undefined : daOutra.get(tabela.colunas[r.k]).k;
  return [
    ...r.diferentes.flatMap(d => d.celulas.map(c => ({ qual: apelido(d.nesta, tabela, r.k), coluna: c.coluna, nesta: c.nesta || "(vazio)", outra: c.outra || "(vazio)", n: d.nesta.n, n2: d.outra.n }))),
    ...r.soNesta.map(l => ({ qual: apelido(l, tabela, r.k), coluna: "Linha inteira", nesta: "Existe", outra: "Não tem", n: l.n, n2: "" })),
    ...r.soNaOutra.map(l => ({ qual: apelido(l, outra.tabela, k2), coluna: "Linha inteira", nesta: "Não tem", outra: "Existe", n: "", n2: l.n })),
  ];
}

function desenharDiferencas() {
  const { linhas: r } = comparado, lista = listaDeDiferencas(), MOSTRAR = 300, n = v => v.toLocaleString("pt-BR");
  $("c-titulo").textContent = lista.length ? "Diferenças" : "São iguais";
  $("c-baixar").hidden = !lista.length;
  const topo = cria("thead"), cabeca = cria("tr"), corpo = cria("tbody");
  cabeca.append(cria("th", "num", "Linha"), ...[r.chave ? curto(r.chave, 24) : "Qual", "Coluna", outra.aqui, outra.la].map(t => cria("th", "", t)));
  topo.append(cabeca);
  lista.slice(0, MOSTRAR).forEach((d, i) => {
    const tr = cria("tr", (i >> 1) % 2 ? "faixa" : ""), celula = (texto, vazia) => { const td = cria("td"), s = cria("span", vazia ? "falta" : "", curto(texto, 34)); if (texto.length > 34) td.title = texto; td.append(s); return td; };
    tr.append(cria("th", "", d.n || d.n2), celula(d.qual), cria("td", "", curto(d.coluna, 22)), celula(d.nesta, d.nesta === "Não tem"), celula(d.outra, d.outra === "Não tem"));
    corpo.append(tr);
  });
  if (!lista.length) $("comparadas").replaceChildren(linhaUnica("Nenhuma diferença nas colunas que as duas têm."));
  else {
    if (lista.length > MOSTRAR) corpo.append(...linhaUnica(`E mais ${n(lista.length - MOSTRAR)}. A lista completa vai no arquivo.`, 5).children);
    $("comparadas").replaceChildren(topo, corpo);
  }
  return [["Linhas iguais", n(r.iguais)], ["Linhas com diferença", n(r.diferentes.length)], [outra.so[0], n(r.soNesta.length)], [outra.so[1], n(r.soNaOutra.length)]];
}

// ---------- totais ----------

function colunasDosTotais() {
  const c = tabela.colunas[comparado.soma], g = tabela.colunas[comparado.grupo];
  return { soma: comparado.soma === "" ? null : c, grupo: g, lista: totaisLadoALado(comparado.nesta, outra, [g, comparado.daOutra.get(g)], comparado.soma === "" ? null : [c, comparado.daOutra.get(c)]) };
}
const comSinal = (soma, v) => mudou(v, 0) ? (v > 0 ? "+" : "−") + escreverSoma(soma, Math.abs(v)) : "igual";

function desenharTotais() {
  const { soma, grupo, lista } = colunasDosTotais(), MOSTRAR = 100;
  $("c-titulo").textContent = "Totais lado a lado";
  $("c-baixar").hidden = false;
  const maior = Math.max(...lista.flatMap(g => [Math.abs(g.nesta), Math.abs(g.outra)])) || 1;
  const topo = cria("thead"), cabeca = cria("tr"), corpo = cria("tbody"), comCor = (classe, texto) => { const th = cria("th", "num"); th.append(cria("i", `cor ${classe}`), texto); return th; };
  cabeca.append(cria("th", "", curto(grupo.nome, 24)), cria("th"), comCor("nesta", outra.aqui), comCor("outra", outra.la), cria("th", "num", "Diferença"));
  topo.append(cabeca);
  lista.slice(0, MOSTRAR).forEach((g, i) => {
    const tr = cria("tr", (i >> 1) % 2 ? "faixa" : ""), trilho = cria("td", "trilho dupla"), caixa = cria("div");
    for (const lado of ["nesta", "outra"]) { const b = cria("i", `barra ${lado}`); b.style.width = `${Math.abs(g[lado]) / maior * 100}%`; caixa.append(b); }
    trilho.append(caixa);
    tr.append(cria("td", "", curto(g.nome, 24)), trilho, cria("td", "num", escreverSoma(soma, g.nesta)), cria("td", "num", escreverSoma(soma, g.outra)), cria("td", "num", comSinal(soma, g.nesta - g.outra)));
    corpo.append(tr);
  });
  if (lista.length > MOSTRAR) corpo.append(...linhaUnica(`E mais ${lista.length - MOSTRAR}. A lista completa vai no arquivo.`, 5).children);
  $("comparadas").replaceChildren(topo, corpo);
  const somar = lado => lista.reduce((n, g) => n + g[lado], 0);
  return [[`Total ${outra.aqui.toLowerCase()}`, escreverSoma(soma, somar("nesta"))], [`Total ${outra.la.toLowerCase()}`, escreverSoma(soma, somar("outra"))], ["Diferença", comSinal(soma, somar("nesta") - somar("outra"))]];
}

// ---------- baixar ----------

const baixarComparacao = async () => {
  const semFim = t => t.replace(/(\.\w+)?$/, ""), nome = `${semFim(planilha.arquivo)}-comparada.xlsx`;
  if (comparado.ver === "totais") {
    const { soma, grupo, lista } = colunasDosTotais(), casas = v => soma?.casas ? Math.round(v * 100) / 100 : v;
    return { nome, aviso: "", bytes: await criarXlsx("Totais", [[grupo.nome, semFim(planilha.arquivo), semFim(outra.arquivo), "Diferença"], ...lista.map(g => [g.nome, casas(g.nesta), casas(g.outra), casas(g.nesta - g.outra)])], [28, 24, 24, 16]) };
  }
  const titulos = [outra.aqui === "Nesta" ? "Linha nesta" : `Linha em ${outra.aqui}`, outra.aqui === "Nesta" ? "Linha na outra" : `Linha em ${outra.la}`, comparado.linhas.chave || "Qual", "Coluna", semFim(planilha.arquivo), semFim(outra.arquivo)];
  return { nome, aviso: "", bytes: await criarXlsx("Diferenças", [titulos, ...listaDeDiferencas().map(d => [d.n || null, d.n2 || null, d.qual, d.coluna, d.nesta, d.outra])], [12, 14, 34, 20, 30, 30]) };
};

$("outro-arquivo").onchange = e => { const [a] = e.target.files; abrirOutra(a); e.target.value = ""; };
$("c-exemplo").onclick = async () => abrirOutra({ name: "vendas-outubro.xlsx" }, await arquivoDeExemplo({ mes: 10 }));
$("c-trocar").onclick = () => { esquecerComparacao(); montarComparacao(); };
$("c-baixar").onclick = e => baixar(e.currentTarget, baixarComparacao, $("c-aviso"));
for (const nome of ["ver", "soma", "grupo"]) $(`c-${nome}`).onchange = e => { comparado[nome] = e.target.value; desenharComparacao(); };
AO_ABRIR.comparacao = montarComparacao;
