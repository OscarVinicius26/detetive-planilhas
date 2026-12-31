// Os gráficos: cada grupo é uma linha do papel, e o risco vermelho mostra onde o valor estava antes dos consertos.

const MAXIMO_DE_BARRAS = 12;
const opcoes = (lista, colunas, primeira) => lista.replaceChildren(...(primeira ? [new Option(primeira, "")] : []), ...colunas.map(c => new Option(curto(c.nome, 34), c.k)));
const mudou = (a, b) => Math.abs(a - b) >= 0.005;

function montarGraficos() {
  const somas = colunasDeSoma(tabela), grupos = colunasDeGrupo(tabela), melhor = colunaDaSoma(tabela);
  if (trabalho.escolha === undefined) trabalho.escolha = { soma: (somas.includes(melhor) ? melhor : somas[0])?.k ?? "", grupo: grupos[0]?.k ?? "" };
  opcoes($("g-soma"), somas, "Quantidade de linhas");
  opcoes($("g-grupo"), grupos);
  $("g-soma").value = trabalho.escolha.soma;
  $("g-grupo").value = trabalho.escolha.grupo;
  $("g-grupo").parentElement.hidden = !grupos.length;
  desenharGraficos();
}

function desenharGraficos() {
  const { soma: ks, grupo: kg } = trabalho.escolha, soma = tabela.colunas[ks], grupo = tabela.colunas[kg];
  const agora = linhasProntas(tabela, trabalho.decidido), antes = linhasProntas(tabela), data = tabela.colunas.find(c => c.tipo === "data");
  const nome = soma ? soma.nome : "Linhas", somar = linhas => linhas.reduce((n, l) => n + (soma ? l.v[soma.k] ?? 0 : 1), 0);
  $("total-do-grafico").textContent = escreverSoma(soma, somar(agora));
  $("nome-do-total").textContent = soma ? `Soma da coluna ${curto(nome, 30)}` : "Quantidade de linhas";
  const partes = [grupo && barras(agora, antes, grupo, soma, nome), data && noTempo(agora, antes, data, soma, nome)].filter(Boolean);
  $("folha").replaceChildren(...partes.length ? partes : [cria("p", "vazio", "Esta planilha não tem grupos nem datas para fazer um gráfico.")]);
  $("legenda").hidden = !$("folha").querySelector(".antes");
}

// ---------- uma linha para cada grupo ----------

function barras(agora, antes, grupo, soma, nome) {
  const velho = somarPor(antes, grupo, soma), lista = [...somarPor(agora, grupo, soma)].map(([rotulo, v]) => ({ rotulo, v, antes: velho.get(rotulo) ?? 0 }));
  if (grupo.tipo === "numero") lista.sort((a, b) => a.rotulo - b.rotulo); else lista.sort((a, b) => b.v - a.v);
  let mostrar = lista;
  if (lista.length > MAXIMO_DE_BARRAS) {
    const fora = [...lista].sort((a, b) => b.v - a.v).slice(MAXIMO_DE_BARRAS - 1), junta = f => fora.reduce((n, x) => n + x[f], 0);
    mostrar = [...lista.filter(x => !fora.includes(x)), { rotulo: `Outros (${fora.length})`, v: junta("v"), antes: junta("antes"), outros: true }];
  }
  const valores = mostrar.flatMap(x => x.outros ? [x.v] : [x.v, x.antes]), menor = Math.min(0, ...valores), maior = Math.max(0, ...valores) || 1;
  const lugar = v => (v - menor) / (maior - menor) * 100 + "%";

  const tabelaDasBarras = cria("table", "barras"), topo = cria("thead"), cabeca = cria("tr"), corpo = cria("tbody");
  cabeca.append(cria("th", "", curto(grupo.nome, 26)), cria("th"), cria("th", "num", curto(nome, 20)));
  topo.append(cabeca);
  mostrar.forEach((x, i) => {
    const tr = cria("tr", (i >> 1) % 2 ? "faixa" : ""), trilho = cria("td", "trilho"), caixa = cria("div"), barra = cria("i", "barra");
    barra.style.left = lugar(Math.min(0, x.v));
    barra.style.width = `calc(${lugar(Math.max(0, x.v))} - ${lugar(Math.min(0, x.v))})`;
    caixa.append(barra);
    const dica = [x.rotulo, `${nome}: ${escreverSoma(soma, x.v)}`];
    if (!x.outros && mudou(x.v, x.antes)) {
      const risco = cria("i", "antes");
      risco.style.left = lugar(x.antes);
      caixa.append(risco);
      dica.push(`Antes: ${escreverSoma(soma, x.antes)}`);
    }
    trilho.append(caixa);
    tr.append(cria("td", "", curto(x.rotulo, 26)), trilho, cria("td", "num", escreverSoma(soma, x.v)));
    comDica(tr, dica);
    corpo.append(tr);
  });
  tabelaDasBarras.append(topo, corpo);
  return tabelaDasBarras;
}

// ---------- uma coluna para cada dia, mês ou ano ----------

const svg = (tag, atributos, texto) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [n, v] of Object.entries(atributos)) e.setAttribute(n, v);
  if (texto !== undefined) e.textContent = texto;
  return e;
};

// 0, 500, 1.000: números redondos para a régua do lado
function regua(maior, partes = 3) {
  const bruto = maior / partes, base = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].map(m => m * base).find(p => p >= bruto);
  return Array.from({ length: Math.ceil(maior / passo - 1e-9) + 1 }, (_, i) => i * passo);
}

function noTempo(agora, antes, data, soma, nome) {
  const tempo = somarNoTempo(agora, data, soma);
  if (!tempo || tempo.pontos.some(p => p.v < 0)) return null;
  const { pontos, jeito, id } = tempo, velhos = new Map(pontos.map(p => [p.id, 0]));
  for (const l of antes) if (l.v[data.k] !== null && velhos.has(id(l.v[data.k]))) velhos.set(id(l.v[data.k]), velhos.get(id(l.v[data.k])) + ((soma ? l.v[soma.k] : 1) ?? 0));

  const bloco = cria("figure", "tempo"), titulo = cria("figcaption", "", `${curto(nome, 26)} por ${jeito}`);
  const LARGO = 900, ALTO = 250, PE = 34, TOPO = 14, marcas = regua(Math.max(...pontos.map(p => p.v), ...velhos.values()) || 1), teto = marcas.at(-1);
  const rotulos = marcas.map(m => m.toLocaleString("pt-BR", { maximumFractionDigits: 2 })), ESQ = Math.max(...rotulos.map(r => r.length)) * 9.2 + 16;
  const y = v => TOPO + (1 - v / teto) * (ALTO - PE - TOPO), DIR = 18, passo = (LARGO - ESQ - DIR) / pontos.length, largura = Math.min(24, passo - 2);
  const desenho = svg("svg", { viewBox: `0 0 ${LARGO} ${ALTO}`, role: "img", tabindex: 0, "aria-label": `${nome} por ${jeito}, de ${pontos[0].nome} a ${pontos.at(-1).nome}. Use as setas para ler cada valor.` });
  marcas.forEach((m, i) => desenho.append(svg("line", { x1: ESQ, x2: LARGO, y1: y(m), y2: y(m), class: i ? "guia" : "chao" }), svg("text", { x: ESQ - 10, y: y(m) + 5, class: "lado-esquerdo" }, rotulos[i])));
  const cada = Math.ceil(pontos.length / Math.max(4, Math.floor((LARGO - ESQ) / 74))), alvos = [];
  pontos.forEach((p, i) => {
    const x = ESQ + passo * i + (passo - largura) / 2, h = Math.max(0, y(0) - y(p.v)), r = Math.min(4, h, largura / 2), v = velhos.get(p.id);
    if (h) desenho.append(svg("path", { class: "coluna", d: `M${x} ${y(0)}V${y(p.v) + r}q0 ${-r} ${r} ${-r}h${largura - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z` }));
    const dica = [p.nome, `${nome}: ${escreverSoma(soma, p.v)}`];
    if (mudou(p.v, v)) {
      desenho.append(svg("line", { class: "antes", x1: x - 3, x2: x + largura + 3, y1: y(v), y2: y(v) }));
      dica.push(`Antes: ${escreverSoma(soma, v)}`);
    }
    if (i % cada === 0) desenho.append(svg("text", { x: x + largura / 2, y: ALTO - 10, class: "embaixo" }, p.nome));
    const alvo = svg("rect", { x: ESQ + passo * i, y: 0, width: passo, height: ALTO - PE, class: "alvo" });
    comDica(alvo, dica);
    alvos.push([alvo, dica]);
  });
  desenho.append(...alvos.map(a => a[0]));
  let onde = -1;
  desenho.addEventListener("keydown", e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    onde = Math.min(alvos.length - 1, Math.max(0, onde + (e.key === "ArrowRight" ? 1 : -1)));
    alvos.forEach(([a], i) => a.classList.toggle("lendo", i === onde));
    const c = alvos[onde][0].getBoundingClientRect();
    mostrarDica(alvos[onde][1], c.left + c.width / 2, c.top + 40);
  });
  desenho.addEventListener("blur", () => { alvos.forEach(([a]) => a.classList.remove("lendo")); $("dica").hidden = true; });
  bloco.append(titulo, desenho);
  return bloco;
}

// ---------- o valor de perto ----------

function mostrarDica(textos, x, y) {
  const d = $("dica");
  d.replaceChildren(...textos.map((t, i) => cria(i ? "span" : "b", "", t)));
  d.hidden = false;
  d.style.left = Math.max(8, Math.min(innerWidth - d.offsetWidth - 8, x + 14)) + "px";
  d.style.top = Math.max(8, Math.min(innerHeight - d.offsetHeight - 8, y + 16)) + "px";
}
function comDica(e, textos) {
  e.addEventListener("pointermove", ev => mostrarDica(textos, ev.clientX, ev.clientY));
  e.addEventListener("pointerleave", () => { $("dica").hidden = true; });
}

for (const [id, nome] of [["g-soma", "soma"], ["g-grupo", "grupo"]]) $(id).onchange = e => { trabalho.escolha[nome] = e.target.value; desenharGraficos(); };
AO_ABRIR.graficos = montarGraficos;
