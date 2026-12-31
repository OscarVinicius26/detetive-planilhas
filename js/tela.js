const $ = id => document.getElementById(id);
const cria = (tag, classe, texto) => {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
};
const calmo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let planilha = null;    // o arquivo aberto, com todas as abas
let trabalho = null;    // o que já foi feito na aba que está na tela: { aba, tabela, pistas, estado, escritas, ordem, decidido }
let tabela = null;
let pistas = [];
let estado = [];        // "aberta", "consertada" ou "mantida", uma para cada pista
let atual = -1;
let escrevendo = false; // a pessoa pediu para escrever outro valor
let marcasPorLinha = new Map(); // linha -> coluna -> pistas que falam desta célula

function mostrarTela(nome) {
  for (const t of document.querySelectorAll(".tela")) t.hidden = t.id !== nome;
  document.body.dataset.tela = nome;
  $("partes").hidden = nome === "entrada";
  $("dica").hidden = true;
  for (const b of $("partes").children) b.dataset.ir === nome ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
}

// Cada parte se monta na hora em que aparece, com o que já foi decidido até ali
const AO_ABRIR = { investigacao: () => desenharLinhas(), resultado: montarResultado, entrada: montarEntrada };
function irPara(nome) {
  mostrarTela(nome);
  AO_ABRIR[nome]?.();
}

function montarEntrada() {
  $("voltar").hidden = !planilha;
  if (planilha) $("voltar").textContent = `Voltar para ${curto(planilha.arquivo, 34)}`;
  const n = quantasLembrancas(lerLembrancas()), linha = $("lembrados");
  linha.hidden = !n;
  const botao = (texto, fazer) => { const b = cria("button", "simples", texto); b.onclick = fazer; return b; };
  const mostrar = (texto, ...botoes) => linha.replaceChildren(cria("span", "", texto), ...botoes);
  const comeco = () => mostrar(`Consertos lembrados: ${n.toLocaleString("pt-BR")}`, botao("Esquecer", () => {
    mostrar("Esquecer todos?", botao("Esquecer", () => { esquecerLembrancas(); montarEntrada(); }), botao("Cancelar", comeco));
  }));
  comeco();
}

// ---------- abrir ----------

const CONVITE = [$("recado").textContent, $("escolher").textContent];
function recado(titulo = CONVITE[0], texto = CONVITE[1], erro = false) {
  $("recado").textContent = titulo;
  $("escolher").textContent = texto;
  $("escolher").classList.toggle("erro", erro);
}

const MAXIMO_DE_LINHAS = 300000; // até aqui foi testado; acima disso demora demais e pode faltar memória
async function abrirArquivo(arquivo) {
  if (!arquivo) return;
  recado("Lendo a planilha", arquivo.name);
  const respirar = () => new Promise(r => setTimeout(r, 30)); // deixa o recado aparecer antes do trabalho pesado
  await respirar();
  try {
    const nova = await lerArquivo(arquivo.name, new Uint8Array(await arquivo.arrayBuffer()));
    const linhas = Math.max(...nova.abas.map(a => a.linhas.length));
    if (linhas > MAXIMO_DE_LINHAS + 1) throw new ErroDeLeitura(`Planilha grande demais: ${linhas.toLocaleString("pt-BR")} linhas. O máximo é ${MAXIMO_DE_LINHAS.toLocaleString("pt-BR")}.`);
    recado("Procurando erros", `${linhas.toLocaleString("pt-BR")} linhas`);
    await respirar();
    conferir(nova);
    recado();
  } catch (e) {
    if (!(e instanceof ErroDeLeitura)) console.error(e);
    recado("Não deu para abrir", e instanceof ErroDeLeitura ? e.message : "Este arquivo não abriu. Tente salvar de novo como .xlsx.", true);
  }
}

function conferir(nova) {
  planilha = nova;
  $("nome").textContent = nova.arquivo;
  esquecerComparacao();
  $("abas").hidden = nova.abas.length < 2;
  $("aba").replaceChildren(...nova.abas.map((a, i) => new Option(a.nome, i)));
  const maior = maiorAba(nova);
  $("aba").value = maior;
  conferirAba(maior);
}

function maiorAba({ abas }) {
  const celulas = a => a.linhas.reduce((n, l) => n + cheias(l), 0);
  return abas.reduce((m, a, i) => celulas(a) > celulas(abas[m]) ? i : m, 0);
}

function conferirAba(i) {
  const aba = planilha.abas[i];
  if (!aba.trabalho) { // trocar de aba não perde o que já foi consertado
    const tabela = montarTabela(aba), pistas = investigar(tabela, lerLembrancas());
    aba.trabalho = { aba, tabela, pistas, estado: pistas.map(() => "aberta"), escritas: [], ordem: [] };
    refazer(aba.trabalho);
  }
  trabalho = aba.trabalho;
  ({ tabela, pistas, estado } = trabalho);
  escrevendo = false;
  marcasPorLinha = new Map();
  pistas.forEach((p, n) => {
    p.n = n;
    for (const { l, k } of [...p.marcas, ...p.trocas]) {
      if (!marcasPorLinha.has(l)) marcasPorLinha.set(l, new Map());
      const daLinha = marcasPorLinha.get(l);
      if (!daLinha.has(k)) daLinha.set(k, new Set());
      daLinha.get(k).add(n);
    }
  });
  $("linhas").textContent = tabela.linhas.length.toLocaleString("pt-BR");
  $("mantidas").hidden = !tabela.jaMantidas;
  $("mantidas").textContent = `Fora da lista, porque você já deixou assim: ${tabela.jaMantidas}`;
  mostrarTela("investigacao");
  montarCabecalho();
  $("mesa").scrollTo(0, 0);
  atual = estado.indexOf("aberta");
  montarPistas();
  document.fonts.ready.then(() => { desenharLinhas({ riscar: true }); if (atual >= 0) irAte(pistas[atual].marcas[0]); });
}

// ---------- caneta ----------

// Um círculo torto, como feito à mão. A mesma semente dá sempre o mesmo desenho.
function circulo(largura, altura, semente) {
  const treme = n => Math.sin(semente * 12.9 + n * 78.2) * 0.5;
  const pontos = [];
  for (let n = 0; n <= 9; n++) {
    const angulo = -2.4 + n * 0.78, folga = 1 + treme(n) * 0.09 + n * 0.008;
    pontos.push([
      largura / 2 + Math.cos(angulo) * largura / 2 * folga,
      altura / 2 + Math.sin(angulo) * altura / 2 * folga,
    ]);
  }
  let d = `M${pontos[0].map(v => v.toFixed(1))}`;
  for (let n = 1; n < pontos.length - 1; n++) {
    const [x, y] = pontos[n], [px, py] = pontos[n + 1];
    d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + px) / 2).toFixed(1)} ${((y + py) / 2).toFixed(1)}`;
  }
  return d;
}

function circular(valor, [largura, altura], semente, nova) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", largura + 22);
  svg.setAttribute("height", altura + 16);
  if (nova) svg.classList.add("nova");
  const traco = document.createElementNS("http://www.w3.org/2000/svg", "path");
  traco.setAttribute("d", circulo(largura + 22, altura + 16, semente));
  traco.setAttribute("pathLength", "1");
  svg.append(traco);
  valor.append(svg);
}

// ---------- planilha ----------
// Só as linhas que cabem na tela existem de verdade: assim uma planilha enorme continua leve.

const ALTURA = 38, FOLGA = 8;
let faixaDesenhada = "";

const aDireita = c => c.tipo === "numero" && !c.codigo && "num";

function montarCabecalho() {
  const medidas = tabela.colunas.map((c, k) => {
    let maior = c.nome.length;
    for (const l of tabela.linhas) if (l.c[k].s.length > maior) maior = l.c[k].s.length;
    return Math.min(maior, 34) + 0.5;
  });
  const colunas = cria("colgroup"), cabeca = cria("tr"), topo = cria("thead");
  for (const m of [Math.max(5, String(tabela.linhas.at(-1)?.n || "").length), ...medidas]) {
    const col = cria("col");
    col.style.width = `calc(${m}ch + var(--respiro) * 2)`;
    colunas.append(col);
  }
  cabeca.append(cria("th", "num", "Linha"), ...tabela.colunas.map(c => cria("th", aDireita(c), c.nome)));
  topo.append(cabeca);
  $("planilha").style.width = `calc(${medidas.reduce((a, b) => a + b, 6)}ch + var(--respiro) * ${2 * medidas.length + 2})`;
  $("planilha").replaceChildren(colunas, topo, cria("tbody"));
  faixaDesenhada = "";
}

function desenharLinhas({ riscar = false } = {}) {
  if (!tabela) return;
  const mesa = $("mesa");
  const de = Math.max(0, Math.floor(mesa.scrollTop / ALTURA) - FOLGA);
  const ate = Math.min(tabela.linhas.length, Math.ceil((mesa.scrollTop + mesa.clientHeight) / ALTURA) + FOLGA);
  const vao = linhas => {
    const tr = cria("tr", "vao"), td = cria("td");
    td.colSpan = tabela.colunas.length + 1;
    td.style.height = `${linhas * ALTURA}px`;
    tr.append(td);
    return tr;
  };
  const corpo = cria("tbody"), paraCircular = [];
  if (de) corpo.append(vao(de));
  for (let l = de; l < ate; l++) corpo.append(desenharLinha(l, paraCircular));
  if (ate < tabela.linhas.length) corpo.append(vao(tabela.linhas.length - ate));
  $("planilha").tBodies[0].replaceWith(corpo);
  const tamanhos = paraCircular.map(([v]) => [v.offsetWidth, v.offsetHeight]);
  paraCircular.forEach(([v, semente], i) => circular(v, tamanhos[i], semente, riscar));
  faixaDesenhada = `${de} ${ate}`;
}

function desenharLinha(l, paraCircular) {
  const linha = tabela.linhas[l], marcas = marcasPorLinha.get(l);
  const tr = cria("tr", (l >> 1) % 2 ? "faixa" : "");
  if (trabalho.decidido.apagadas.has(l)) tr.classList.add("apagada");
  tr.append(cria("th", "", linha.n));
  tabela.colunas.forEach((coluna, k) => {
    const td = cria("td", aDireita(coluna)), valor = cria("span", aDireita(coluna) ? "v" : "v texto");
    const destas = [...marcas?.get(k) || []];
    const conserto = trabalho.decidido.novos.get(`${l},${k}`);
    const texto = conserto ? conserto.para : linha.c[k].s;
    valor.append(cria("b", "", texto));
    if (texto.length > 34) td.title = texto;
    if (!texto) valor.classList.remove("texto");
    if (conserto) valor.classList.add("novo");
    if (destas.length) {
      td.classList.add("marcada");
      td.dataset.pista = destas.find(n => estado[n] === "aberta") ?? destas[0];
      if (destas.includes(atual)) td.classList.add("vendo");
      if (destas.some(n => estado[n] === "aberta")) paraCircular.push([valor, l + k]);
    }
    td.append(valor);
    tr.append(td);
  });
  return tr;
}

let aguardando = false;
$("mesa").addEventListener("scroll", () => {
  if (aguardando) return;
  aguardando = true;
  requestAnimationFrame(() => {
    aguardando = false;
    const mesa = $("mesa");
    const [de, ate] = faixaDesenhada.split(" ").map(Number);
    const topo = Math.floor(mesa.scrollTop / ALTURA), fundo = Math.min(tabela.linhas.length, Math.ceil((mesa.scrollTop + mesa.clientHeight) / ALTURA));
    if (topo < de || fundo > ate || !faixaDesenhada) desenharLinhas();
  });
});
new ResizeObserver(() => { if (tabela && !$("investigacao").hidden) desenharLinhas(); }).observe($("mesa"));

function irAte({ l, k }) {
  const mesa = $("mesa"), coluna = $("planilha").tHead.rows[0].cells[k + 1];
  const longe = Math.abs(l * ALTURA - mesa.scrollTop) > 6000;
  mesa.scrollTo({
    top: l * ALTURA - mesa.clientHeight / 2 + 90,
    left: coluna.offsetLeft - mesa.clientWidth / 2 + coluna.offsetWidth / 2,
    behavior: calmo() || longe ? "auto" : "smooth",
  });
}

// ---------- pistas ----------

const situacao = { consertada: "Consertado", mantida: "Mantido" };

function montarPistas() {
  const faltam = estado.filter(e => e === "aberta").length;
  $("contagem").textContent = !pistas.length ? "Nenhum erro encontrado"
    : faltam ? `${faltam} ${faltam > 1 ? "pistas" : "pista"} para ver` : "Tudo conferido";
  $("ver").hidden = !pistas.length;
  $("pistas").replaceChildren(...pistas.map((p, n) => {
    const li = cria("li", (n === atual ? "aberta " : "") + (estado[n] === "aberta" ? "" : "feita"));
    const titulo = cria("button", "pista");
    titulo.setAttribute("aria-expanded", n === atual);
    titulo.append(cria("b", "", p.tipo), cria("span", "", situacao[estado[n]] || p.nivel));
    titulo.onclick = () => abrir(n === atual ? -1 : n);
    li.append(titulo);
    if (n === atual) li.append(...detalhes(p, n));
    return li;
  }));
}

const quantasCelulas = p => (p.conserto ? p.trocas.filter(t => !t.acompanha) : p.escrever || p.marcas);
const MAXIMO_DE_CAMPOS = 12;

function detalhes(p, n) {
  const prova = cria("dl", "prova");
  for (const [rotulo, texto] of p.prova) {
    const d = cria("div"), dt = cria("dt"), linha = rotulo.match(/^Linha (\d+)$/);
    const marca = linha && p.marcas.find(m => tabela.linhas[m.l].n === Number(linha[1]));
    if (marca && p.marcas.length > 1) {
      const b = cria("button", "", rotulo);
      b.onclick = () => irAte(marca);
      dt.append(b);
    } else dt.textContent = rotulo;
    d.append(dt, cria("dd", "", texto));
    prova.append(d);
  }
  const botao = (texto, classe, fazer) => {
    const b = cria("button", classe, texto);
    b.type = "button";
    b.onclick = fazer;
    return b;
  };
  const acoes = cria("div", "acoes");
  if (estado[n] !== "aberta") {
    acoes.append(botao("Desfazer", "", () => desfazer(n)));
    const escritas = trabalho.escritas[n]?.filter(t => !t.acompanha);
    const feito = estado[n] === "mantida" ? "" : !escritas ? p.conserto : escritas.length > 1 ? `Mudado em ${escritas.length} células` : `Mudado para ${escritas[0].para}`;
    return feito ? [prova, cria("p", "conserto", feito), acoes] : [prova, acoes];
  }
  if (!p.conserto || escrevendo) return [prova, campos(p, n, botao)];
  acoes.append(botao("Consertar", "sim", () => decidir(n, "consertada")), botao("Deixar assim", "", () => decidir(n, "mantida")));
  if (!p.apagar && quantasCelulas(p).length <= MAXIMO_DE_CAMPOS)
    acoes.append(botao("Outro valor", "ligacao", () => { escrevendo = true; montarPistas(); $("pistas").querySelector("input").select(); }));
  return [prova, cria("p", "conserto", p.conserto), acoes];
}

// Quando só a pessoa sabe o valor certo, ela escreve aqui mesmo
function campos(p, n, botao) {
  const celulas = quantasCelulas(p), form = cria("form", "campos"), erro = cria("p", "erro"), entradas = [];
  const variasColunas = new Set(celulas.map(c => c.k)).size > 1;
  erro.setAttribute("role", "alert");
  for (const c of celulas.slice(0, MAXIMO_DE_CAMPOS)) {
    const linha = tabela.linhas[c.l], coluna = tabela.colunas[c.k];
    const rotulo = cria("label", "", `Linha ${linha.n}, ${variasColunas || celulas.length === 1 ? coluna.nome : curto(coluna.nome, 14)}`), entrada = cria("input");
    entrada.value = c.para ?? linha.c[c.k].s;
    entrada.dataset.antes = linha.c[c.k].s;
    entrada.autocomplete = "off";
    entrada.onfocus = () => irAte(c);
    rotulo.append(entrada);
    form.append(rotulo);
    entradas.push([entrada, c]);
  }
  if (celulas.length > MAXIMO_DE_CAMPOS) form.append(cria("p", "", `Sem campo aqui: ${(celulas.length - MAXIMO_DE_CAMPOS).toLocaleString("pt-BR")} células`));
  const acoes = cria("div", "acoes"), usar = cria("button", "sim", entradas.length > 1 ? "Usar valores" : "Usar valor");
  acoes.append(usar, p.conserto ? botao("Voltar", "", () => { escrevendo = false; montarPistas(); }) : botao("Deixar assim", "", () => decidir(n, "mantida")));
  form.append(erro, acoes);
  form.onsubmit = e => {
    e.preventDefault();
    const trocas = [];
    for (const [entrada, c] of entradas) {
      if (entrada.value === entrada.dataset.antes) continue; // não mexeu: fica como está
      const lido = valorEscrito(tabela.colunas[c.k], entrada.value);
      if (lido.erro) { erro.textContent = lido.erro; entrada.focus({ preventScroll: true }); return; }
      trocas.push(...trocasDoValor(tabela, c, lido));
    }
    if (!trocas.length) { erro.textContent = "Escreva o valor certo"; entradas[0][0].focus({ preventScroll: true }); return; }
    decidir(n, "consertada", trocas);
  };
  return form;
}

function abrir(n, rolar = true) {
  atual = n;
  escrevendo = false;
  montarPistas();
  desenharLinhas();
  if (n < 0) return;
  if (rolar) irAte(pistas[n].marcas[0]);
  document.querySelector("#pistas .aberta").scrollIntoView({ block: "nearest" });
}

const refazer = t => { t.decidido = juntarDecisoes(t.ordem.filter(n => t.estado[n] === "consertada").map(n => ({ pista: t.pistas[n], trocas: t.escritas[n] || t.pistas[n].trocas }))); };

function decidir(n, novo, escritas = null) {
  estado[n] = novo;
  trabalho.escritas[n] = escritas;
  trabalho.ordem.push(n);
  refazer(trabalho);
  escrevendo = false;
  montarPistas();
  desenharLinhas();
  const proxima = estado.findIndex((e, k) => e === "aberta" && k > n);
  const outra = proxima >= 0 ? proxima : estado.indexOf("aberta");
  // um instante para ver o conserto na planilha antes de seguir
  const desta = pistas;
  setTimeout(() => { if (pistas === desta && atual === n && estado[n] === novo) abrir(outra); }, 900);
}

function desfazer(n) {
  estado[n] = "aberta";
  trabalho.escritas[n] = null;
  trabalho.ordem = trabalho.ordem.filter(x => x !== n);
  refazer(trabalho);
  abrir(n);
}

addEventListener("keydown", e => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "z" || $("investigacao").hidden || e.target.tagName === "INPUT") return;
  e.preventDefault();
  if (trabalho.ordem.length) desfazer(trabalho.ordem.at(-1));
});

// ---------- resultado ----------

const mexidas = () => planilha.abas.map(a => a.trabalho).filter(t => t && (t.decidido.novos.size || t.decidido.apagadas.size));

function montarResultado() {
  const { novos, apagadas } = trabalho.decidido, coluna = colunaDaSoma(tabela);
  const escrever = v => escreverSoma(coluna, v);
  $("titulo-da-soma").textContent = coluna ? `Soma da coluna ${curto(coluna.nome, 30)}` : "Resultado";
  $("linha-antes").parentElement.hidden = !coluna;
  if (coluna) {
    let antes = 0, agora = 0;
    tabela.uteis.forEach((linha, u) => {
      const c = linha.c[coluna.k], v = coluna.lidas[u].tipo === "n" ? coluna.lidas[u].v : 0;
      const contado = tabela.tudoTexto || c.t === "n" ? v : 0; // número guardado como texto fica fora da soma do Excel
      antes += contado;
      if (!apagadas.has(linha.pos)) agora += novos.get(`${linha.pos},${coluna.k}`)?.v ?? contado;
    });
    $("antes").textContent = escrever(antes);
    $("agora").textContent = escrever(agora);
    $("linha-antes").hidden = Math.abs(antes - agora) < 0.005;
  }
  const abas = mexidas(), variasAbas = abas.length > 1 || (abas.length && abas[0] !== trabalho);
  const lista = abas.flatMap(t => listaDeMudancas(t.tabela, t.decidido).map(m => ({ ...m, aba: t.aba.nome })));
  const abertas = estado.filter(e => e === "aberta").length;
  $("resumo").textContent = `Mudanças feitas: ${lista.length.toLocaleString("pt-BR")}` + (abertas ? `. Pistas sem resposta: ${abertas}` : "");
  $("baixar").hidden = $("baixar-lista").hidden = !lista.length;
  $("lembrar").hidden = !quantasLembrancas(oQueAprendeu());
  $("aviso").textContent = "";

  const topo = cria("thead"), cabeca = cria("tr"), corpo = cria("tbody"), MOSTRAR = 300;
  cabeca.append(...["Linha", "Coluna", "Antes", "Agora"].map(t => cria("th", t === "Linha" && "num", t)));
  if (variasAbas) cabeca.append(cria("th", "", "Aba"));
  topo.append(cabeca);
  lista.slice(0, MOSTRAR).forEach((m, i) => {
    const tr = cria("tr", (i >> 1) % 2 ? "faixa" : ""), antes = cria("td"), agora = cria("td");
    antes.append(cria("span", m.de === "(vazio)" ? "" : "de", curto(m.de, 40)));
    agora.append(cria("span", "para", curto(m.para, 40)));
    tr.append(cria("th", "", m.n), cria("td", "", curto(m.coluna, 24)), antes, agora);
    if (variasAbas) tr.append(cria("td", "", m.aba));
    corpo.append(tr);
  });
  const sobra = lista.length ? lista.length > MOSTRAR && `E mais ${(lista.length - MOSTRAR).toLocaleString("pt-BR")} mudanças.` : "Nada foi mudado.";
  if (sobra) {
    const tr = cria("tr"), td = cria("td", "", sobra);
    td.colSpan = 5;
    tr.append(td);
    corpo.append(tr);
  }
  $("mudancas").replaceChildren(topo, corpo);
}

// ---------- lembrar ----------

const oQueAprendeu = () => planilha.abas.map(a => a.trabalho).filter(Boolean).map(aprender).reduce(juntarLembrancas, SEM_LEMBRANCAS);

function lembrar() {
  const novas = oQueAprendeu(), n = novas.trocas.length, m = novas.mantidos.length;
  try {
    guardarLembrancas(juntarLembrancas(lerLembrancas(), novas));
    $("lembrar").hidden = true;
    $("aviso").textContent = [n && `Nomes consertados: ${n}`, m && `Deixados assim: ${m}`].filter(Boolean).join(". ") + ". Na próxima planilha você só confirma.";
  } catch {
    $("aviso").textContent = "O navegador não deixou guardar.";
  }
}

// ---------- baixar ----------

function entregar(nome, bytes) {
  const a = cria("a");
  a.href = URL.createObjectURL(new Blob([bytes]));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

async function baixar(botao, fazer, lugar = $("aviso")) {
  botao.disabled = true;
  lugar.textContent = "Preparando o arquivo";
  await new Promise(r => setTimeout(r, 30));
  try {
    const { nome, bytes, aviso } = await fazer();
    entregar(nome, bytes);
    lugar.textContent = `Baixado: ${nome}. ${aviso}`;
  } catch (e) {
    console.error(e);
    lugar.textContent = "Não deu para gravar o arquivo. O original continua igual.";
  }
  botao.disabled = false;
}

const baixarLimpa = async () => {
  const { nome, bytes, emBranco } = await planilhaLimpa(planilha, mexidas().map(t => ({ aba: t.aba, tabela: t.tabela, ...t.decidido })));
  const vazias = emBranco.length && `${emBranco.length > 1 ? "Linhas apagadas que ficaram em branco" : "Linha apagada que ficou em branco"}: ${porExtenso(emBranco)}, para não estragar as fórmulas.`;
  return { nome, bytes, aviso: vazias || "O arquivo original continua igual." };
};

const baixarLista = async () => {
  const abas = mexidas(), varias = planilha.abas.length > 1;
  const linhas = abas.flatMap(t => listaDeMudancas(t.tabela, t.decidido).map(m => [...(varias ? [t.aba.nome] : []), m.n, m.coluna, m.de, m.para, m.motivo]));
  const titulos = [...(varias ? ["Aba"] : []), "Linha", "Coluna", "Antes", "Agora", "Motivo"];
  const bytes = await criarXlsx("Mudanças", [titulos, ...linhas], [...(varias ? [16] : []), 8, 18, 30, 30, 34]);
  return { nome: planilha.arquivo.replace(/(\.\w+)?$/, "") + "-mudancas.xlsx", bytes, aviso: "" };
};

// ---------- botões ----------

// clicar no que está circulado abre a explicação, sem tirar a planilha do lugar
$("planilha").onclick = e => {
  const td = e.target.closest("td.marcada");
  if (td) abrir(Number(td.dataset.pista), false);
};
$("exemplo").onclick = async () => { recado(); conferir({ ...await lerArquivo("vendas-novembro.xlsx", await arquivoDeExemplo()), exemplo: true }); };
$("arquivo").onchange = e => { const [a] = e.target.files; abrirArquivo(a); e.target.value = ""; };
$("aba").onchange = e => conferirAba(Number(e.target.value));

// soltar o arquivo em qualquer lugar da primeira tela também vale
let porCima = 0;
const naEntrada = () => !$("entrada").hidden;
const acender = n => { porCima = n; $("solte").classList.toggle("por-cima", n > 0 && naEntrada()); };
addEventListener("dragenter", () => acender(porCima + 1));
addEventListener("dragleave", () => acender(Math.max(0, porCima - 1)));
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", e => {
  e.preventDefault();
  acender(0);
  if (naEntrada()) abrirArquivo(e.dataTransfer.files[0]);
  else if (!$("comparacao").hidden) abrirOutra(e.dataTransfer.files[0]);
});

$("ver").onclick = () => irPara("resultado");
$("lembrar").onclick = lembrar;
$("baixar").onclick = e => baixar(e.currentTarget, baixarLimpa);
$("baixar-lista").onclick = e => baixar(e.currentTarget, baixarLista);
for (const b of document.querySelectorAll("[data-ir]")) b.onclick = () => irPara(b.dataset.ir);
montarEntrada();
