// Procura os erros. Cada função recebe a tabela já entendida e devolve pistas:
//
//   tipo, nivel   o nome do problema e se é "Erro certo" ou "Suspeita"
//   marcas        células para circular           { l, k }  (linha e coluna da tabela)
//   trocas        consertos sugeridos             { l, k, de, para, v }
//   apagar        linhas para apagar
//   prova         o que mostra que está errado    [rótulo, texto]
//   conserto      o conserto em palavras, ou null quando só a pessoa pode saber

const CERTO = "Erro certo", SUSPEITA = "Suspeita";

const porExtenso = (itens, maximo = 6) => {
  const v = itens.slice(0, maximo).map(String);
  if (itens.length > maximo) v.push(`mais ${itens.length - maximo}`);
  return v.length < 2 ? v.join("") : `${v.slice(0, -1).join(", ")} e ${v.at(-1)}`;
};
const curto = (t, maximo = 60) => t.length > maximo ? t.slice(0, maximo - 1).trimEnd() + "…" : t;
const quantas = (n, uma, varias) => n === 1 ? uma : varias.replace("#", n.toLocaleString("pt-BR"));
const provaDasLinhas = (casos, maximo = 4) => {
  const p = casos.slice(0, maximo).map(([linha, texto]) => [`Linha ${linha.n}`, curto(texto)]);
  if (casos.length > maximo) p.push(["E mais", quantas(casos.length - maximo, "1 linha", "# linhas")]);
  return p;
};

function investigar(tabela, lembrancas) {
  return lembrancas ? comLembrancas(tabela, lembrancas, () => procurar(tabela)) : procurar(tabela);
}

function procurar(tabela) {
  const caso = { ...tabela, nomeCerto: tabela.colunas.map(() => new Map()) };
  // subtítulo no meio da tabela ("Poda | Sup | Rec"): só tem texto, e no lugar de números
  caso.uteis.forEach((l, u) => { l.solta = l.c.filter(c => c.t).length > 1 && l.c.every((c, k) => !c.t || c.t === "s" && caso.colunas[k].tipo === "numero" && caso.colunas[k].lidas[u].tipo === "t"); });
  caso.numeros = caso.colunas.filter(c => c.tipo === "numero" && !c.codigo);
  const nomes = nomesDiferentes(caso); // vem primeiro porque as outras buscas usam o nome certo
  caso.contas = acharContas(caso);
  caso.regras = acharRegras(caso);
  const precos = foraDaRegra(caso);
  const repetidas = linhasRepetidas(caso);
  tabela.contas = caso.contas;
  const jaVistas = new Set(repetidas.flatMap(p => p.marcas.map(m => `${m.l},${m.k}`)));
  return semMexerEmFormula(tabela, [
    ...contasErradas(caso, precos),
    ...precos,
    ...textoContraColuna(caso),
    ...repetidas,
    ...somaDoFim(caso),
    ...formulasComErro(caso),
    ...numerosComoTexto(caso),
    ...datasQueNaoExistem(caso),
    ...datasMalDigitadas(caso),
    ...datasForaDoLugar(caso),
    ...nomes,
    ...espacosSobrando(caso),
    ...errosDeDigitacao(caso, jaVistas),
    ...datasEmOutroFormato(caso),
    ...emBranco(caso),
    ...documentos(caso),
    ...emails(caso),
    ...telefones(caso),
    ...valoresEstranhos(caso, precos),
    ...tipoTrocado(caso),
  ]);
}

// Um texto que vem de fórmula se conserta na origem, não aqui. Só conta errada pode trocar a fórmula pelo valor certo.
function semMexerEmFormula(tabela, pistas) {
  return pistas.flatMap(p => {
    if (!p.trocas.length || p.refaz) return [p];
    const trocas = p.trocas.filter(t => t.acompanha || !tabela.linhas[t.l].c[t.k].f);
    return trocas.some(t => !t.acompanha) ? [{ ...p, trocas }] : [];
  });
}

const marca = (linha, k) => ({ l: linha.pos, k });
const troca = (linha, k, para, v) => ({ l: linha.pos, k, de: linha.c[k].s, para, v });
// trocar o jeito de escrever a data não pode apagar a hora
const trocaDeData = (linha, coluna, x, v = x.v) => troca(linha, coluna.k, mostrarData(coluna, v) + (x.hora ? " " + x.hora : ""), Math.floor(v) + (x.hora ? horaEmDias(x.hora) : v % 1));
const valor = (coluna, u) => coluna.lidas[u].tipo === "n" ? coluna.lidas[u].v : null;
const certo = (caso, k, s) => caso.nomeCerto[k].get(arrumado(s)) ?? arrumado(s);

// Muitas pistas iguais viram uma só, para a lista não ficar enorme.
function juntar(pistas, maximo, tipo, conserto) {
  if (pistas.length <= maximo) return pistas;
  const provas = pistas.map(p => p.prova[0]);
  if (pistas.length > 4) provas.splice(4, Infinity, ["E mais", quantas(pistas.length - 4, "1 caso", "# casos")]);
  return [{
    tipo, nivel: pistas.some(p => p.nivel === SUSPEITA) ? SUSPEITA : CERTO, prova: provas,
    marcas: pistas.flatMap(p => p.marcas), escrever: pistas.some(p => p.escrever) ? pistas.flatMap(p => p.escrever) : undefined,
    trocas: pistas.flatMap(p => p.trocas), apagar: pistas.flatMap(p => p.apagar || []),
    conserto: pistas[0].conserto && conserto(pistas),
  }];
}

// ---------- contas entre colunas ----------

const soma = v => v.reduce((a, b) => a + b, 0);
// Cada jeito de fazer a conta: "vale" diz quais linhas servem de prova (2 × 1 = 2 não prova nada) e "volta" acha a coluna i a partir do resultado.
const CONTAS = [
  { sinal: "×", faz: (a, b) => a * b, vale: (a, b) => a !== 0 && b !== 0 && a !== 1 && b !== 1, volta: (c, x, i) => c / x[1 - i] },
  { sinal: "+", faz: (a, b) => a + b, vale: (a, b) => a !== 0 && b !== 0, volta: (c, x, i) => c - x[1 - i] },
];
const CONTAS_DE_TRES = [
  { sinal: "×", fim: "−", faz: (a, b, d) => a * b - d, vale: (a, b, d) => a * b !== 0 && a !== 1 && b !== 1 && d !== 0, volta: (c, [a, b, d], i) => [(c + d) / b, (c + d) / a, a * b - c][i] },
  { sinal: "×", fim: "+", faz: (a, b, d) => a * b + d, vale: (a, b, d) => a * b !== 0 && a !== 1 && b !== 1 && d !== 0, volta: (c, [a, b, d], i) => [(c - d) / b, (c - d) / a, c - a * b][i] },
  { sinal: "×", fim: "−", parte: 1, faz: (a, b, d) => a * b * (1 - d), vale: (a, b, d) => a * b !== 0 && d > 0 && d < 1, volta: (c, [a, b, d], i) => [c / b / (1 - d), c / a / (1 - d), 1 - c / a / b][i] },
  { sinal: "×", fim: "−", parte: 100, faz: (a, b, d) => a * b * (1 - d / 100), vale: (a, b, d) => a * b !== 0 && d > 0 && d < 100, volta: (c, [a, b, d], i) => [c / b / (1 - d / 100), c / a / (1 - d / 100), 100 - c / a / b * 100][i] },
];
const VARIAS = [
  { nome: "Soma", sinal: "+", faz: (...x) => soma(x), vale: (...x) => x.filter(v => v !== 0).length > 1, volta: (c, x, i) => c - soma(x) + x[i] },
  { nome: "Média", sinal: "+", faz: (...x) => soma(x) / x.length, vale: (...x) => new Set(x).size > 1, volta: (c, x, i) => c * x.length - soma(x) + x[i] },
];
const bate = (x, y, folga = 0.0111) => Math.abs(x - y) <= folga;

// Descobre sozinho que, por exemplo, Quantidade × Preço dá o Total: testa as combinações e fica com as que quase sempre dão certo.
function acharContas({ numeros, uteis }) {
  const cols = numeros.slice(0, 14), contas = [];
  if (uteis.length < 8) return contas;
  const testar = ({ faz, vale, folga }, as, c, linhas) => {
    let iguais = 0, vistas = 0, provas = 0;
    for (let u = 0; u < linhas; u++) {
      const z = valor(c, u), x = z === null ? null : as.map(a => valor(a, u));
      if (!x || x.includes(null)) continue;
      vistas++;
      const ok = bate(faz(...x), z, folga);
      if (ok) iguais++;
      if (ok && vale(...x)) provas++;
      if (vistas === 20 && iguais < 10) return 0; // já deu para ver que não é
    }
    // uma soma de várias colunas não fecha por acaso: metade das linhas já basta
    return vistas >= 8 && iguais / vistas >= (as.length > 3 ? 0.5 : 0.8) && provas >= Math.max(5, vistas * 0.1) ? iguais / vistas : 0;
  };
  const amostra = Math.min(uteis.length, 300);
  for (const c of cols) {
    let melhor = null;
    const tentar = (conta, as, linhas = amostra) => {
      if (!testar(conta, as, c, linhas)) return;
      const nota = testar(conta, as, c, uteis.length);
      if (nota > (melhor?.nota || 0)) melhor = { ...conta, as, c, nota };
    };
    const outras = cols.filter(x => x !== c), pares = outras.flatMap((a, i) => outras.slice(i + 1).map(b => [a, b]));
    for (const conta of CONTAS) for (const as of pares) tentar(conta, as);
    if (!melhor) for (const as of pares) for (const d of outras) if (!as.includes(d)) for (const conta of CONTAS_DE_TRES) tentar(conta, [...as, d], Math.min(amostra, 60));
    if (melhor) contas.push(melhor);
  }
  // "2 × 18 − 3 = 33" e "2 × 18 − 33 = 3" são a mesma conta: fica a que dá o total
  const ehTotal = c => /total|liquido|pagar/.test(chave(c.nome)) * 1000 + c.k, mesmas = (a, b) => [...a.as, a.c].every(x => x === b.c || b.as.includes(x)) && a.as.length === b.as.length;
  for (let i = contas.length - 1; i >= 0; i--) if (contas.some(o => o !== contas[i] && mesmas(o, contas[i]) && ehTotal(o.c) > ehTotal(contas[i].c))) contas.splice(i, 1);
  // um mês em cada coluna e o total no fim: soma as colunas vizinhas, pulando as que já são soma de outras
  const feitas = new Set(contas.map(x => x.c));
  numeros.slice(0, 60).forEach((c, i, todas) => {
    if (feitas.has(c)) return;
    let melhor = null;
    for (const antes of [todas.slice(0, i).reverse(), todas.slice(i + 1)])
      for (const vizinhas of [antes.filter(x => !feitas.has(x)), antes.filter(x => feitas.has(x))])
        for (let n = 2; n <= vizinhas.length && !melhor; n++)
          for (const conta of VARIAS) {
            if (conta.nome === "Soma" && n < 3) continue; // a soma de duas já foi procurada
            const as = vizinhas.slice(0, n), esta = conta.nome === "Média" ? { ...conta, folga: 0.5 / 10 ** (c.casas || 0) + 0.0001 } : conta;
            if (conta.nome === "Média" && !c.casas && !/\bmedia\b/.test(chave(c.nome))) continue;
            const nota = testar(esta, as, c, Math.min(amostra, 60)) && testar(esta, as, c, uteis.length);
            if (nota) melhor = { ...esta, as: as.sort((a, b) => a.k - b.k), c, nota };
          }
    if (melhor) { contas.push(melhor); feitas.add(c); }
  });
  return contas;
}

const contaEscrita = (conta, u, com = {}) => {
  const [a, b, d] = conta.as.map(x => mostrarNumero({ ...x, reais: false }, com[x.k] ?? valor(x, u)));
  if (conta.nome) return `${conta.nome} de ${curto(conta.as[0].nome, 20)} ${conta.as.length > 2 ? "a" : "e"} ${curto(conta.as.at(-1).nome, 20)}`;
  const fim = conta.parte ? `${numeroEscrito(Math.round((com[conta.as[2].k] ?? valor(conta.as[2], u)) * 1e4 / conta.parte) / 100, 0, false)}%` : d;
  return `${a} ${conta.sinal} ${b}${d === undefined ? "" : ` ${conta.fim} ${fim}`}`;
};

// 41.450 × 16,8878 não dá o total exato porque o preço foi arredondado: a diferença pequena não é erro
function sobraDoArredondamento({ sinal, as }, [a, b]) {
  if (sinal !== "×") return 0;
  const meia = i => as[i].casas ? 0.5 / 10 ** as[i].casas : 0;
  return Math.abs(a) * meia(1) + Math.abs(b) * meia(0) + 0.01;
}

// 60 no lugar de 6 (um zero a mais ou a vírgula fora do lugar) vale 2; 147 no lugar de 174 (números trocados) vale 1, porque acontece por acaso
function deslize(escrito, seria) {
  if (!escrito || !seria || escrito * seria < 0) return 0;
  const vezes = Math.log10(escrito / seria);
  if (Math.abs(vezes) > 0.5) return Math.abs(vezes - Math.round(vezes)) < 1e-6 ? 2 : 0;
  const [a, b] = [escrito, seria].map(v => String(Math.round(Math.abs(v) * 100)));
  return letrasTrocadas(a, b) ? 1 : 0;
}

// A conta não bate: o errado é o total ou um dos números dela? Procura sinais de erro de digitação em cada um.
// Devolve o número errado com o valor que ele teria, { duvida } quando pode ser mais de um, ou null quando é o total.
function quemErrou(conta, x, z, deveria, faixas) {
  const doTotal = deslize(z, deveria) ? 2 : 1, suspeitos = [];
  conta.as.forEach((a, i) => {
    const { inteira, menor, maior, fundo, topo } = faixas.get(a);
    let v = conta.volta(z, x, i);
    const certinho = Math.round(v * 10 ** (inteira ? 0 : a.casas || 2)) / 10 ** (inteira ? 0 : a.casas || 2);
    if (!Number.isFinite(v) || certinho === x[i] || !bate(conta.faz(...x.map((y, j) => j === i ? certinho : y)), z) || certinho < Math.min(fundo * 2, fundo / 2) || certinho > topo) return;
    v = certinho;
    let sinais = deslize(x[i], v);
    if (v >= menor && v <= maior && (x[i] > maior * 2 || x[i] < menor / 2)) sinais++; // fora do que aparece nas outras linhas
    // 257,40 ÷ 42,90 dá 6 certinho: se está 8, foi um número só. Com preço redondo, ou com mais números diferentes, já não dá para saber.
    if (conta.sinal === "×" && inteira && Math.abs(z / v) !== 1 && v >= menor && v <= maior) {
      const preco = Math.round(Math.abs(z / v) * 100);
      sinais = Math.max(sinais, preco > 100 && preco % 50 && distancia(String(x[i]), String(v), 1) <= 1 ? 2 : 1);
    }
    if (sinais) suspeitos.push({ a, v, sinais });
  });
  suspeitos.sort((p, q) => q.sinais - p.sinais);
  const [s, segundo] = suspeitos;
  if (!s || s.sinais < doTotal) return null;
  return s.sinais === doTotal || segundo?.sinais === s.sinais ? { duvida: suspeitos.filter(p => p.sinais === s.sinais) } : s;
}

function contasErradas(caso, precos) {
  const explicadas = new Set(precos.flatMap(p => p.marcas.map(m => m.l))), jaMudou = new Set();
  return caso.contas.flatMap(conta => {
    const casos = [], trocas = [], duvidas = [], mudou = [], alvos = [...conta.as, conta.c];
    // o menor e o maior valor de cada coluna, sem contar os exageros
    const faixas = new Map(conta.as.map(a => {
      const v = caso.uteis.map((_, u) => valor(a, u)).filter(x => x !== null).sort((p, q) => p - q), corte = Math.min(3, Math.floor(v.length * 0.1));
      return [a, { inteira: v.every(Number.isInteger), menor: v[corte], maior: v[v.length - 1 - corte], fundo: v[0], topo: v.at(-1) }];
    }));
    // se as contas grandes desta planilha fecham certinho, o preço não foi arredondado e nem a diferença de R$ 1,00 passa
    let grandes = 0, certinhas = 0;
    caso.uteis.forEach((_, u) => {
      const x = conta.as.map(a => valor(a, u)), z = valor(conta.c, u);
      if (z === null || x.includes(null) || sobraDoArredondamento(conta, x) < 0.1) return;
      grandes++;
      if (bate(conta.faz(...x), z, conta.folga)) certinhas++;
    });
    const arredonda = grandes < 5 || certinhas < grandes * 0.7;
    caso.uteis.forEach((linha, u) => {
      const x = conta.as.map(a => valor(a, u)), z = valor(conta.c, u);
      if (z === null || x.includes(null) || explicadas.has(linha.pos)) return;
      const deveria = conta.faz(...x);
      if (bate(deveria, z, conta.folga) || arredonda && Math.abs(deveria - z) <= sobraDoArredondamento(conta, x)) return;
      if (alvos.some(a => jaMudou.has(`${linha.pos},${a.k}`))) return; // é consequência de um erro que já apareceu em outra conta
      const mudar = (a, v, texto) => { casos.push([linha, texto]); trocas.push(troca(linha, a.k, mostrarNumero(a, v), v)); mudou.push(`${linha.pos},${a.k}`); };
      // se trocar um dos números pelo valor de costume faz a conta bater, o errado é ele e não o total
      for (const a of conta.as) {
        const normal = caso.regras.find(r => r.alvo === a)?.normal(u);
        if (normal === undefined || normal === valor(a, u)) continue;
        if (!bate(conta.faz(...conta.as.map((b, i) => b === a ? normal : x[i])), z, conta.folga)) continue;
        return mudar(a, normal, `${contaEscrita(conta, u, { [a.k]: normal })} = ${mostrarNumero(conta.c, z)}`);
      }
      const errou = quemErrou(conta, x, z, deveria, faixas);
      if (errou?.duvida) { duvidas.push([linha, `${contaEscrita(conta, u)} = ${mostrarNumero(conta.c, deveria)}, e está ${linha.c[conta.c.k].s}`, [...errou.duvida.map(p => p.a), conta.c], errou.duvida]); return; }
      if (errou) return mudar(errou.a, errou.v, conta.nome ? `${errou.a.nome} ${linha.c[errou.a.k].s} não fecha com ${conta.c.nome} ${linha.c[conta.c.k].s}` : `${contaEscrita(conta, u, { [errou.a.k]: errou.v })} = ${mostrarNumero(conta.c, z)}`);
      mudar(conta.c, Math.round(deveria * (conta.nome === "Média" ? 10 ** (conta.c.casas || 0) : 1e6)) / (conta.nome === "Média" ? 10 ** (conta.c.casas || 0) : 1e6), `${contaEscrita(conta, u)} = ${mostrarNumero(conta.c, deveria)}`);
    });
    for (const m of mudou) jaMudou.add(m);
    for (const [l, , cs] of duvidas) for (const c of cs) jaMudou.add(`${l.pos},${c.k}`);
    return [...(casos.length ? [{
      tipo: "A conta não bate", nivel: CERTO, refaz: true, trocas, marcas: trocas.map(t => ({ l: t.l, k: t.k })),
      prova: provaDasLinhas(casos), conserto: trocas.every(t => t.k === conta.c.k) ? quantas(casos.length, "Refazer a conta", "Refazer as # contas") : quantas(casos.length, `Mudar para ${trocas[0].para}`, "Corrigir os # números"),
    }] : []), ...(duvidas.length ? [{
      tipo: "A conta não bate", nivel: CERTO, trocas: [], conserto: null,
      prova: [...provaDasLinhas(duvidas), ...(duvidas.length === 1 ? [["Também fecharia com", porExtenso(duvidas[0][3].slice(0, 2).map(({ a, v }) => `${curto(a.nome, 20)} ${mostrarNumero(a, v)}`)).replace(/ e (?!.* e )/, " ou ")]] : [])],
      marcas: duvidas.flatMap(([l, , cs]) => cs.map(c => marca(l, c.k))),
    }] : [])];
  });
}

function somaDoFim({ uteis, resumos, linhas, numeros }) {
  if (resumos.length !== 1 || resumos[0] !== linhas.at(-1) || uteis.length < 3) return [];
  return numeros.flatMap(coluna => {
    const c = resumos[0].c[coluna.k];
    if (c.f) return []; // a fórmula se atualiza sozinha
    const escrito = c.t === "n" ? c.v : c.t === "s" ? lerNumero(c.s)?.v : undefined;
    if (escrito === undefined || escrito === null) return [];
    let soma = 0;
    for (let u = 0; u < uteis.length; u++) soma += valor(coluna, u) || 0;
    if (Math.abs(soma - escrito) < 0.02 || Math.abs(soma - escrito) > Math.abs(soma) * 0.5) return [];
    return [{
      tipo: "A soma do fim não bate", nivel: SUSPEITA, marcas: [marca(resumos[0], coluna.k)], trocas: [], conserto: null,
      prova: [["Na planilha", c.s], ["Somando as linhas", mostrarNumero(coluna, soma)]],
    }];
  });
}

// ---------- regras de costume: cada produto tem seu preço, cada cliente tem sua cidade ----------

function acharRegras(caso) {
  const { colunas, uteis, contas, nomeCerto } = caso, regras = [];
  const resultados = new Set(contas.map(c => c.c));
  const nomes = colunas.filter(c => c.tipo === "texto" && !c.codigo), documento = c => c.tipo === "cpf" || c.tipo === "cnpj";
  const lerValor = (alvo, u) => alvo.tipo === "numero" ? valor(alvo, u)
    : documento(alvo) ? (documentoCerto(alvo, uteis[u].c[alvo.k]) ? uteis[u].c[alvo.k].s : null)
    : uteis[u].c[alvo.k].t === "s" ? certo(caso, alvo.k, uteis[u].c[alvo.k].s) : null;
  const temLetra = lembrando(s => /[a-zà-ú]/i.test(s));
  const donos = new Map(nomes.map(c => [c, uteis.map(l => l.c[c.k].t === "s" && temLetra(l.c[c.k].s) ? certo(caso, c.k, l.c[c.k].s) : null)]));
  for (const alvo of [...caso.numeros.filter(c => !resultados.has(c)), ...nomes, ...colunas.filter(documento)]) {
    const lidos = uteis.map((_, u) => { const v = lerValor(alvo, u); return typeof v === "string" && !documento(alvo) && !temLetra(v) ? null : v; });
    const minimo = documento(alvo) ? 2 : alvo.tipo === "numero" ? 3 : 4, exigido = alvo.tipo === "numero" ? 0.85 : 0.95;
    let melhor = null;
    for (const dono of nomes) {
      if (dono === alvo) continue;
      const grupos = new Map(), todos = [], nomesDoDono = donos.get(dono);
      for (let u = 0; u < uteis.length; u++) {
        const g = nomesDoDono[u], v = lidos[u];
        if (g === null || v === null) continue;
        const grupo = grupos.get(g);
        if (grupo) grupo.push(v); else grupos.set(g, [v]);
        todos.push(v);
      }
      let iguais = 0, vistas = 0, firmes = 0;
      const normais = new Map();
      for (const [g, valores] of grupos) {
        if (valores.length < minimo) continue;
        const m = maisComum(valores);
        vistas += valores.length;
        iguais += m.vezes;
        if (m.vezes >= 2 && m.vezes / valores.length >= (alvo.tipo === "numero" ? 0.6 : 0.75)) { normais.set(g, m); firmes++; }
      }
      if (firmes < 2 || vistas < 10 || vistas < todos.length * 0.4 || iguais / vistas < exigido) continue;
      if (maisComum(todos).vezes / todos.length > 0.8) continue; // coluna quase sempre igual não ensina nada
      if (iguais / vistas > (melhor?.nota || 0)) melhor = { dono, alvo, normais, nota: iguais / vistas };
    }
    if (melhor) {
      const grupo = u => { const c = uteis[u].c[melhor.dono.k]; return c.t === "s" ? certo(caso, melhor.dono.k, c.s) : ""; };
      regras.push({ ...melhor, grupo, normal: u => melhor.normais.get(grupo(u))?.valor });
    }
  }
  return regras;
}

function foraDaRegra(caso) {
  return caso.regras.flatMap(regra => {
    const { alvo } = regra, k = alvo.k, pistas = [];
    if (/^(end|endereco|logradouro|rua)\b/.test(chave(alvo.nome))) return []; // uma loja pode ter vários endereços
    const comOutro = (linha, nome) => linha.c.map((x, i) => i === k ? nome : x.s).join("\u0001");
    let todasEscritas = null;
    caso.uteis.forEach((linha, u) => {
      const normal = regra.normal(u), c = linha.c[k];
      if (normal === undefined || !c.t) return;
      if (alvo.tipo !== "numero") {
        if (alvo.tipo !== "texto" && !documentoCerto(alvo, c)) return; // já aparece como inválido
        if (c.t !== "s" || querDizerNada(c) || certo(caso, k, c.s) === normal || parecidos(chave(c.s), chave(normal))) return;
        // se o valor de costume deixaria esta linha igual a outra, as duas existem e a diferença é de verdade
        todasEscritas ||= new Set(caso.uteis.map(o => comOutro(o, certo(caso, k, o.c[k].s))));
        if (todasEscritas.has(comOutro(linha, normal))) return;
        pistas.push({
          tipo: `${alvo.nome} diferente do costume`, nivel: SUSPEITA, marcas: [marca(linha, k)], trocas: [troca(linha, k, normal, normal)],
          prova: [[`Linha ${linha.n}`, `${curto(regra.grupo(u), 40)}: ${curto(c.s, 30)}`], ["Nas outras linhas", curto(normal)]], conserto: `Mudar para ${curto(normal, 30)}`,
        });
        return;
      }
      const v = valor(alvo, u);
      if (v === null || !normal || (v / normal < 3 && v / normal > 1 / 3)) return;
      const trocas = [troca(linha, k, mostrarNumero(alvo, normal), normal), ...totaisQueMudam(caso, u, alvo, normal)];
      pistas.push({
        tipo: `${alvo.nome} fora do normal`, nivel: SUSPEITA, trocas, marcas: trocas.map(t => ({ l: t.l, k: t.k })),
        prova: [[`Linha ${linha.n}`, `${curto(regra.grupo(u), 40)}: ${c.s}`], ["Nas outras linhas", mostrarNumero(alvo, normal)]],
        conserto: `Mudar para ${mostrarNumero(alvo, normal)}`,
      });
    });
    if (alvo.tipo !== "numero" && pistas.length > 4) return []; // exceção demais: não é costume
    return juntar(pistas, 3, pistas[0]?.tipo, p => `Usar o valor de costume nas ${p.length} linhas`);
  });
}

// ---------- linhas repetidas ----------

function linhasRepetidas(caso) {
  const { colunas, uteis } = caso;
  const codigos = colunas.filter(c => c.codigo && !c.periodo && c.cheias > uteis.length * 0.9 || c.tipo === "cpf");
  const outras = colunas.filter(c => !codigos.includes(c) && c.tipo !== "vazia");
  const textos = outras.filter(c => c.tipo === "texto" && !c.codigo);
  const util = outras.length >= 3 && outras.some(c => c.tipo === "numero" || c.tipo === "data" || c.tipo === "email");
  const escrito = (u, c) => {
    const x = c.lidas[u];
    return x.tipo === "n" || x.tipo === "d" ? x.v + (x.hora || "") : chave(certo(caso, c.k, uteis[u].c[c.k].s));
  };
  const pistas = [], usadas = new Set(), vistas = new Map();
  // Cada valor vira um número, e a linha toda vira a mistura deles. Tirar uma coluna da mistura é só misturar de novo.
  const numeroDo = outras.map(() => new Map()), partes = [], misturas = [];
  const pedaco = (i, n) => [Math.imul(n * 31 + i + 1, 0x9e3779b1 ^ i * 0x1b873593), Math.imul(n * 17 + i + 7, 0x85ebca6b ^ i * 0x27d4eb2f)].map((h, j) => Math.imul(h ^ h >>> 15, j ? 0xc2b2ae35 : 0x2c1b3c6d) ^ h >>> 13);
  uteis.forEach((_, u) => {
    let a = 0, b = 0;
    const desta = outras.map((c, i) => {
      const v = escrito(u, c), numeros = numeroDo[i];
      let x = numeros.get(v);
      if (!x) numeros.set(v, x = pedaco(i, numeros.size));
      a ^= x[0]; b ^= x[1];
      return v;
    });
    partes.push(desta);
    misturas.push([a, b]);
  });
  const resumoDa = (u, sem) => {
    const [x, y] = sem === undefined ? [0, 0] : numeroDo[sem].get(partes[u][sem]), [a, b] = misturas[u];
    return ((a ^ x) >>> 0) * 0x200000 + ((b ^ y) >>> 11);
  };
  const iguais = (a, b, menos) => partes[a].every((v, i) => i === menos || v === partes[b][i]);
  const par = (a, b, nivel, prova, ks) => {
    usadas.add(b);
    pistas.push({
      tipo: "Linha repetida", nivel, trocas: [], apagar: [uteis[b].pos], marcas: ks.flatMap(k => [marca(uteis[a], k), marca(uteis[b], k)]),
      prova, conserto: `Apagar a linha ${uteis[b].n}`,
    });
  };

  if (util) {
    uteis.forEach((linha, u) => {
      const id = resumoDa(u), a = vistas.get(id);
      if (a === undefined) { vistas.set(id, u); return; }
      if (!iguais(a, u)) return;
      const mesmoCodigo = codigos.length > 0 && codigos.every(c => linha.c[c.k].s === uteis[a].c[c.k].s);
      par(a, u, mesmoCodigo ? CERTO : SUSPEITA,
        [["Linhas", `${uteis[a].n} e ${linha.n}`], ["De igual", mesmoCodigo || !codigos.length ? "Tudo" : `Tudo, menos ${codigos.map(c => c.nome).join(" e ")}`]],
        [(textos[0] || outras[0]).k]);
    });
    // tudo igual, menos uma letra do nome: "Souza" e "Sousa"
    if (outras.length >= 4) for (const c of textos) {
      const i = outras.indexOf(c), quase = new Map();
      for (let u = 0; u < uteis.length; u++) {
        if (usadas.has(u) || !partes[u][i]) continue;
        const id = resumoDa(u, i), a = quase.get(id);
        if (a === undefined) { quase.set(id, u); continue; }
        if (usadas.has(a) || !iguais(a, u, i) || !parecidos(partes[a][i], partes[u][i])) continue;
        const [x, y] = [uteis[a], uteis[u]];
        par(a, u, SUSPEITA, [[`Linha ${x.n}`, curto(x.c[c.k].s)], [`Linha ${y.n}`, curto(y.c[c.k].s)], ["De igual", codigos.length ? `O resto, menos ${codigos.map(c => c.nome).join(" e ")}` : "Todo o resto"]], [c.k]);
      }
    }
  }
  // numa lista em que linhas iguais são comuns, repetir não é erro
  const muitas = pistas.filter(p => p.nivel === SUSPEITA).length > Math.max(3, uteis.length * 0.05);
  const boas = muitas ? pistas.filter(p => p.nivel === CERTO) : pistas;

  // mesmo código em linhas diferentes
  for (const c of codigos) {
    const grupos = new Map();
    uteis.forEach((l, u) => {
      const s = l.c[c.k].s;
      if (!l.c[c.k].t || usadas.has(u)) return;
      if (grupos.has(s)) grupos.get(s).push(l); else grupos.set(s, [l]);
    });
    if (uteis.length < 10 || grupos.size < uteis.length * 0.95) continue;
    const casos = [...grupos.values()].filter(g => g.length > 1);
    if (casos.length) boas.push({
      tipo: `${c.nome} repetido`, nivel: SUSPEITA, trocas: [], conserto: null, marcas: casos.flat().map(l => marca(l, c.k)),
      prova: casos.slice(0, 4).map(g => [`Linhas ${porExtenso(g.map(l => l.n))}`, g[0].c[c.k].s]),
    });
  }
  return [CERTO, SUSPEITA].flatMap(nivel =>
    juntar(boas.filter(p => p.nivel === nivel && p.apagar), 3, "Linhas repetidas", p => `Apagar as ${p.length} repetidas`)
  ).concat(boas.filter(p => !p.apagar));
}

// ---------- o mesmo nome escrito de jeitos diferentes ----------

const ESTADOS = new Set("ac al ap am ba ce df es go ma mt ms mg pa pb pr pe pi rj rn rs ro rr sc sp se to".split(" "));
const temMistura = s => /[a-zà-ú]/.test(s) && /[A-ZÀ-Ú]/.test(s);

function nomesDiferentes(caso) {
  return caso.colunas.filter(c => c.tipo === "texto" && !c.codigo).flatMap(({ k, nome }) => {
    const vezes = new Map(), onde = new Map();
    for (const linha of caso.uteis) {
      const c = linha.c[k];
      if (c.t !== "s" || c.s.length > 100) continue; // texto comprido é observação, não nome
      const s = arrumado(c.s), linhas = onde.get(s);
      vezes.set(s, (vezes.get(s) || 0) + 1);
      if (linhas) linhas.push(linha); else onde.set(s, [linha]);
    }
    const grupos = new Map(), quaseTudoDiferente = vezes.size > caso.uteis.length * 0.8;
    for (const s of vezes.keys()) {
      if (quaseTudoDiferente && s.length > 40) continue; // coluna de descrição
      const id = chave(s);
      if (id) grupos.set(id, [...(grupos.get(id) || []), s]);
    }
    for (const [id, nomes] of grupos) {
      const base = id.slice(0, -3);
      if (id[id.length - 3] === " " && ESTADOS.has(id.slice(-2)) && grupos.has(base)) {
        grupos.set(base, [...grupos.get(base), ...nomes]);
        grupos.delete(id);
      }
    }
    // "mini flamboyant" e "miniflamboyant"
    const semEspaco = new Map();
    for (const id of [...grupos.keys()]) {
      const junto = id.replace(/(?<=[a-z]) (?=[a-z])/g, "");
      if (junto.length < 8 || !semEspaco.has(junto)) { semEspaco.set(junto, id); continue; }
      const outro = semEspaco.get(junto);
      grupos.set(outro, [...grupos.get(outro), ...grupos.get(id)]);
      grupos.delete(id);
    }
    const pistas = [];
    for (const nomes of grupos.values()) {
      if (nomes.length < 2) continue;
      const nota = s => vezes.get(s) * 10 + (temMistura(s) ? 4 : 0) + (semAcento(s) !== s ? 2 : 0);
      const [melhor, ...outros] = nomes.sort((a, b) => nota(b) - nota(a));
      for (const s of outros) caso.nomeCerto[k].set(s, melhor);
      const trocas = outros.flatMap(s => onde.get(s)).sort((a, b) => a.pos - b.pos).map(l => troca(l, k, melhor, melhor));
      pistas.push({
        tipo: `${melhor.length <= 24 ? melhor : "Mesmo nome"} escrito de ${nomes.length} jeitos`, nivel: CERTO, trocas, marcas: trocas.map(t => ({ l: t.l, k })),
        prova: [["Mais usado", melhor], ["Também aparece", outros.join(", ")]],
        conserto: quantas(trocas.length, `Escrever ${curto(melhor, 30)}`, `Escrever ${curto(melhor, 30)} nas # linhas`),
      });
    }
    return pistas.length > 3 ? [{
      tipo: "Nomes escritos de vários jeitos", nivel: CERTO, marcas: pistas.flatMap(p => p.marcas), trocas: pistas.flatMap(p => p.trocas),
      prova: [["Coluna", nome], ...pistas.slice(0, 4).map(p => [p.prova[0][1], p.prova[1][1]]), ...(pistas.length > 4 ? [["E mais", quantas(pistas.length - 4, "1 nome", "# nomes")]] : [])],
      conserto: "Usar sempre o jeito mais comum",
    }] : pistas;
  });
}

// "Médio " e "Médio" parecem iguais, mas o Excel trata como dois nomes
function espacosSobrando(caso) {
  const casos = [];
  for (const { k, nome } of caso.colunas.filter(c => c.tipo === "texto"))
    for (const linha of caso.uteis) {
      const c = linha.c[k];
      if (c.t !== "s" || c.s.length > 100 || c.s.includes("\n")) continue;
      const s = certo(caso, k, c.s);
      if (arrumado(c.s) === c.s || s !== arrumado(c.s)) continue; // se o nome já vai ser trocado, o espaço some junto
      casos.push([linha, k, s, nome]);
    }
  if (!casos.length) return [];
  const colunas = maisComum(casos.map(c => c[3])).contagem;
  const prova = [...colunas].slice(0, 4).map(([nome, n]) => [nome, `${quantas(n, "1 linha", "# linhas")}, como "${curto(casos.find(c => c[3] === nome)[0].c[casos.find(c => c[3] === nome)[1]].s, 30)}"`]);
  if (colunas.size > 4) prova.push(["E mais", quantas(colunas.size - 4, "1 coluna", "# colunas")]);
  return [{
    tipo: "Espaço sobrando", nivel: CERTO, prova, conserto: "Tirar os espaços a mais",
    marcas: casos.map(([l, k]) => marca(l, k)), trocas: casos.map(([l, k, s]) => troca(l, k, s, s)),
  }];
}

// Quantas letras é preciso mudar para um texto virar o outro (trocar duas vizinhas conta como uma mudança)
function distancia(a, b, limite) {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  let antes2, antes = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const agora = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(antes[j] + 1, agora[j - 1] + 1, antes[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, antes2[j - 2] + 1);
      agora[j] = d;
      if (d < menor) menor = d;
    }
    if (menor > limite) return limite + 1;
    [antes2, antes] = [antes, agora];
  }
  return antes[b.length];
}

// "Foratleza": duas letras vizinhas na ordem errada
function letrasTrocadas(a, b) {
  if (a.length !== b.length) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

// Renato e Renata, caneta e canetas: o fim muda o sentido. Já "Pequeni" não quer dizer nada.
function soMudaOFim(a, b) {
  const x = a.split(" "), y = b.split(" ");
  return x.length === y.length && a !== b && x.every((p, i) => p === y[i] || /[aeos]$/.test(p) && /[aeos]$/.test(y[i]) && p.slice(0, -1) === y[i].slice(0, -1)
    || p + "s" === y[i] || y[i] + "s" === p || p + "a" === y[i] || y[i] + "a" === p);
}

const SAO_OUTRA_COISA = new Set(["julho junho", "maio marco"]);

// Parecidos o bastante para ser erro de digitação, sem confundir coisas diferentes de verdade
function parecidos(a, b) {
  const menor = Math.min(a.length, b.length);
  if (a === b || menor < 5 || Math.abs(a.length - b.length) > 2 || a[0] !== b[0] && a.length !== b.length) return false;
  if (a.replace(/\D/g, "") !== b.replace(/\D/g, "")) return false;            // Papel A4 e Papel A3
  if (SAO_OUTRA_COISA.has([a, b].sort().join(" "))) return false;
  if (letrasTrocadas(a, b)) return true;
  if (a[0] !== b[0]) return false;
  const x = a.split(" "), y = b.split(" ");
  if (x.length === y.length) {
    const mudou = x.map((p, i) => [p, y[i]]).filter(([p, q]) => p !== q);
    if (mudou.some(([p, q]) => /^[ivxlc]+$/.test(p) && /^[ivxlc]+$/.test(q))) return false; // artigo XVIII e artigo XXVIII
    if (mudou.some(([p, q]) => p.length < 4 || q.length < 4)) return false;   // Camisa P e Camisa M
    if (mudou.every(([p, q]) => p.slice(0, -1) === q.slice(0, -1) || p + "s" === q || q + "s" === p || p + "a" === q || q + "a" === p) && soMudaOFim(a, b)) return false; // Renato e Renata
    if (mudou.some(([p, q]) => p[0] !== q[0])) return false;                  // Ana Lima e Ana Rima
    if (mudou.some(([p, q]) => Math.min(p.length, q.length) < 8 && distancia(p, q, 1) > 1)) return false; // Carla e Carlos, Luís e Lucas
  }
  const limite = menor >= 9 ? 2 : 1;
  return distancia(a, b, limite) <= limite;
}

function errosDeDigitacao(caso, jaVistas) {
  return caso.colunas.filter(c => c.tipo === "texto" && !c.codigo).flatMap(({ k }) => {
    const grupos = new Map();
    for (const linha of caso.uteis) {
      if (linha.c[k].t !== "s" || linha.c[k].s.length > 100) continue;
      const s = certo(caso, k, linha.c[k].s);
      if (!grupos.has(s)) grupos.set(s, []);
      grupos.get(s).push(linha);
    }
    if (grupos.size > 3000) return [];
    const comuns = [...grupos].filter(([, l]) => l.length >= 3).map(([s, l]) => [s, chave(s), l.length]);
    const pistas = [];
    for (const [s, linhas] of grupos) {
      if (linhas.length > Math.max(2, caso.uteis.length * 0.01)) continue;
      const id = chave(s);
      // "Pequena" numa coluna curta em que "Pequeno" aparece 40 vezes mais também é suspeito
      const candidatos = comuns.filter(([outro, oid, n]) => outro !== s && n >= linhas.length * 4 && (parecidos(id, oid) || (grupos.size <= 25 && n >= linhas.length * 40 && id.length > 4 && soMudaOFim(id, oid))))
        .map(c => [...c, distancia(id, c[1], 3)]).sort((a, b) => a[3] - b[3]);
      if (!candidatos.length || candidatos[1]?.[3] === candidatos[0][3]) continue;
      const alvo = candidatos[0][0], livres = linhas.filter(l => !jaVistas.has(`${l.pos},${k}`));
      if (!livres.length) continue;
      const trocas = livres.map(l => troca(l, k, alvo, alvo));
      caso.nomeCerto[k].set(s, alvo);
      pistas.push({
        tipo: "Parece erro de digitação", nivel: SUSPEITA, trocas, marcas: trocas.map(t => ({ l: t.l, k })),
        prova: [[`Linha${livres.length > 1 ? "s" : ""} ${porExtenso(livres.map(l => l.n))}`, curto(s)], ["Mais usado", curto(alvo)]], conserto: `Mudar para ${curto(alvo, 30)}`,
      });
    }
    return juntar(pistas, 3, "Parecem erros de digitação", p => `Usar o nome mais comum nos ${p.length} casos`);
  });
}

// ---------- números e datas ----------

function numerosComoTexto(caso) {
  const casos = [], trocas = [], inteiras = [];
  for (const coluna of caso.colunas.filter(c => c.tipo === "numero")) {
    const { k, forma } = coluna, desta = [], motivos = [];
    caso.uteis.forEach((linha, u) => {
      const x = coluna.lidas[u];
      if (x.tipo !== "n") return;
      const s = linha.c[k].s;
      const motivo = x.motivo
        || (forma !== "us" && x.forma === "us" && (s.includes(",") ? "Ponto e vírgula trocados" : "Ponto no lugar da vírgula"))
        || (forma === "us" && x.forma === "br" && (s.includes(".") ? "Ponto e vírgula trocados" : "Vírgula no lugar do ponto"))
        || (forma === "nativo" && x.forma !== "nativo" && "Guardado como texto");
      if (!motivo) return;
      motivos.push([linha, `${s} (${motivo[0].toLowerCase()}${motivo.slice(1)})`]);
      desta.push(troca(linha, k, mostrarNumero(coluna, x.v), x.v));
    });
    for (const m of motivos) casos.push(m);
    for (const t of desta) trocas.push(t);
    if (!caso.tudoTexto && !coluna.codigo && forma !== "nativo") {
      const jaVai = new Set(desta.map(t => t.l));
      const todas = caso.uteis.flatMap((l, u) => coluna.lidas[u].tipo === "n" && !jaVai.has(l.pos) && l.c[k].t === "s"
        ? [troca(l, k, mostrarNumero(coluna, coluna.lidas[u].v), coluna.lidas[u].v)] : []);
      if (todas.length) inteiras.push({
        tipo: `${coluna.nome} guardado como texto`, nivel: CERTO, trocas: todas, marcas: todas.map(t => ({ l: t.l, k })),
        prova: [["Coluna", coluna.nome], ["Números que o Excel não soma", todas.length.toLocaleString("pt-BR")]], conserto: "Transformar em número",
      });
    }
  }
  return [...(casos.length ? [{
    tipo: "Número que o Excel não soma", nivel: CERTO, trocas, marcas: trocas.map(t => ({ l: t.l, k: t.k })),
    prova: provaDasLinhas(casos), conserto: quantas(casos.length, `Mudar para ${trocas[0].para}`, "Transformar os # em número"),
  }] : []), ...inteiras];
}

const colunasDeData = caso => caso.colunas.filter(c => c.tipo === "data");

// O que as outras datas da coluna dizem: entre quais dias uma data cabe, e, se a coluna está em ordem, quais são as vizinhas da linha
function outrasDatas(coluna) {
  const boas = coluna.lidas.map((x, u) => x.tipo === "d" && x.existe ? [u, Math.floor(x.v)] : null).filter(Boolean);
  if (boas.length < 5) return null;
  const ordem = boas.map(b => b[1]).sort((a, b) => a - b), pares = boas.slice(1).map((b, i) => b[1] - boas[i][1]);
  const sobe = pares.filter(p => p >= 0).length >= pares.length * 0.9, desce = pares.filter(p => p <= 0).length >= pares.length * 0.9;
  return {
    faixa: [ordem[Math.floor(ordem.length * 0.01)] - 31, ordem[Math.ceil(ordem.length * 0.99) - 1] + 31],
    vizinhas(u) {
      if (!sobe && !desce) return [Infinity, -Infinity];
      let i = 0, fim = boas.length; // procura pela metade: abre no meio, como numa lista telefônica
      while (i < fim) { const meio = (i + fim) >> 1; if (boas[meio][0] < u) i = meio + 1; else fim = meio; }
      const antes = boas[i - 1]?.[1], depois = boas[boas[i]?.[0] === u ? i + 1 : i]?.[1];
      return sobe ? [antes ?? -Infinity, depois ?? Infinity] : [depois ?? -Infinity, antes ?? Infinity];
    },
  };
}

function datasQueNaoExistem(caso) {
  return colunasDeData(caso).flatMap(coluna => {
    const outras = outrasDatas(coluna), casos = [];
    caso.uteis.forEach((linha, u) => {
      const x = coluna.lidas[u];
      if (x.tipo !== "d" || x.existe) return;
      // 31/04 entre 20/04 e 22/04 só pode ser 21/04. Sem essa certeza, quem sabe a data é a pessoa.
      const v = outras && adivinharData(coluna, linha.c[coluna.k].s, outras.faixa, outras.vizinhas(u));
      casos.push([linha, `${linha.c[coluna.k].s} (o mês só tem ${x.ultimo} dias)`, v === null ? null : trocaDeData(linha, coluna, x, v)]);
    });
    return [true, false].flatMap(sabe => {
      const destes = casos.filter(c => !!c[2] === sabe), trocas = sabe ? destes.map(c => c[2]) : [];
      return destes.length ? [{
        tipo: "Data que não existe", nivel: CERTO, trocas, marcas: destes.map(([l]) => marca(l, coluna.k)), prova: provaDasLinhas(destes),
        conserto: sabe ? quantas(destes.length, `Mudar para ${trocas[0].para}`, "Corrigir as # datas") : null,
      }] : [];
    });
  });
}

function datasMalDigitadas(caso) {
  const casos = [];
  for (const coluna of colunasDeData(caso)) {
    const outras = outrasDatas(coluna);
    if (!outras) continue;
    caso.uteis.forEach((linha, u) => {
      const c = linha.c[coluna.k];
      if (!c.t || c.t === "e" || c.hora || coluna.lidas[u].tipo === "d") return;
      const v = adivinharData(coluna, c.t === "n" ? String(c.v) : c.s, outras.faixa, outras.vizinhas(u));
      if (v !== null) casos.push([linha, troca(linha, coluna.k, mostrarData(coluna, v), v)]);
    });
  }
  caso.jaDeduzidas = new Set(casos.map(([l, t]) => `${l.pos},${t.k}`));
  return casos.length ? [{
    tipo: casos.length > 1 ? "Datas mal digitadas" : "Data mal digitada", nivel: CERTO, trocas: casos.map(c => c[1]), marcas: casos.map(([l, t]) => marca(l, t.k)),
    prova: provaDasLinhas(casos.map(([l, t]) => [l, `${t.de} → ${t.para}`])), conserto: quantas(casos.length, `Mudar para ${casos[0][1].para}`, "Corrigir as # datas"),
  }] : [];
}

// A descrição diz "Poda de 31 árvores" e a coluna Poda diz 21: um dos dois está errado.
function textoContraColuna(caso) {
  const casos = [], emMinusculas = lembrando(s => semAcento(s).toLowerCase());
  for (const texto of caso.colunas.filter(c => c.tipo === "texto" && !c.codigo && c.lidas.some((_, u) => /\d/.test(caso.uteis[u].c[c.k].s))))
    for (const coluna of caso.numeros) {
      const raiz = chave(coluna.nome).split(" ").find(p => p.length >= 4)?.slice(0, 5).replace(/[aeo]$/, "");
      if (!raiz) continue;
      const acha = new RegExp(`\\b${raiz}[a-z]*\\s+(?:de\\s+)?(\\d{1,6})(?![\\d.,/]*\\d)`), destes = [], valores = new Set();
      let vistas = 0;
      caso.uteis.forEach((linha, u) => {
        const v = valor(coluna, u), c = linha.c[texto.k];
        if (v === null || c.t !== "s") return;
        const frase = emMinusculas(c.s), m = frase.match(acha);
        if (!m) return;
        vistas++;
        valores.add(v);
        let soma = 0;
        const somas = [...frase.slice(m.index).matchAll(/\d+/g)].map(n => soma += Number(n[0])); // "03 nins, 04 mutambas e 01 oiti" dá 8
        if (Number(m[1]) !== v && !somas.includes(v)) destes.push([linha, coluna, texto, m[1]]);
      });
      if (vistas >= 15 && valores.size >= 2 && destes.length <= vistas * 0.05) for (const d of destes) casos.push(d);
    }
  return juntar(casos.map(([linha, coluna, texto, escrito]) => ({
    tipo: `${curto(coluna.nome, 20)} diferente do texto`, nivel: SUSPEITA, trocas: [], conserto: null, marcas: [marca(linha, coluna.k), marca(linha, texto.k)], escrever: [marca(linha, coluna.k)],
    prova: [[`Linha ${linha.n}`, curto(linha.c[texto.k].s)], ["No texto", Number(escrito).toLocaleString("pt-BR")], [`Na coluna ${coluna.nome}`, linha.c[coluna.k].s]],
  })), 6, "Número diferente do texto");
}

function datasEmOutroFormato(caso) {
  return colunasDeData(caso).flatMap(coluna => {
    const casos = [];
    caso.uteis.forEach((linha, u) => {
      const x = coluna.lidas[u];
      if (x.tipo === "d" && x.existe && x.forma !== coluna.forma) casos.push([linha, x]);
    });
    const { k, forma } = coluna;
    const pistas = [];
    if (casos.length) pistas.push({
      tipo: "Data em outro formato", nivel: CERTO, marcas: casos.map(([l]) => marca(l, k)), trocas: casos.map(([l, x]) => trocaDeData(l, coluna, x)),
      prova: [...provaDasLinhas(casos.map(([l, x]) => [l, `${l.c[k].s}${forma === "nativo" && x.forma === "d/m/a" ? " (guardada como texto)" : x.forma[0] === "m" ? " (mês antes do dia)" : ""}`]), 3), ["Nas outras linhas", NOME_DA_FORMA[forma]]],
      conserto: quantas(casos.length, `Mudar para ${mostrarData(coluna, casos[0][1].v)}`, "Pôr as # datas no mesmo formato"),
    });
    if (!caso.tudoTexto && forma !== "nativo") {
      const todas = caso.uteis.flatMap((l, u) => coluna.lidas[u].forma === forma && coluna.lidas[u].existe ? [trocaDeData(l, { k, forma: "nativo" }, coluna.lidas[u])] : []);
      pistas.push({
        tipo: `${coluna.nome} guardada como texto`, nivel: CERTO, trocas: todas, marcas: todas.map(t => ({ l: t.l, k })),
        prova: [["Coluna", coluna.nome], ["Datas que o Excel não entende", todas.length.toLocaleString("pt-BR")]], conserto: "Transformar em data",
      });
    }
    return pistas;
  });
}

function datasForaDoLugar(caso) {
  return colunasDeData(caso).flatMap(coluna => {
    const { k } = coluna, pistas = [], datas = [];
    coluna.lidas.forEach((x, u) => { if (x.tipo === "d") datas.push([u, Math.floor(x.v)]); });
    if (datas.length < 10) return [];
    const meio = datas.map(d => d[1]).sort((a, b) => a - b)[datas.length >> 1];
    const juntas = datas.filter(([, v]) => Math.abs(v - meio) <= 550).length / datas.length >= 0.9;
    const pista = (u, tipo, prova, sugestao) => {
      const linha = caso.uteis[u], nova = sugestao === undefined ? null : trocaDeData(linha, coluna, coluna.lidas[u], sugestao), para = nova?.para;
      pistas.push({
        tipo, nivel: SUSPEITA, marcas: [marca(linha, k)], trocas: nova ? [nova] : [],
        prova: [[`Linha ${linha.n}`, linha.c[k].s], ...prova], conserto: para && `Mudar para ${para}`,
      });
    };
    const partes = v => dataEscrita(v).split("/").map(Number);

    if (juntas) for (const [u, v] of datas) {
      if (Math.abs(v - meio) <= 1000) continue;
      const [d, m] = partes(v), ano = partes(meio)[2];
      const perto = [ano - 1, ano, ano + 1].map(a => diasDaData(a, m, Math.min(d, ultimoDia(a, m)))).sort((a, b) => Math.abs(a - meio) - Math.abs(b - meio))[0];
      pista(u, "Data longe das outras", [["As outras", `perto de ${dataEscrita(meio)}`]], perto);
    }

    // coluna que cobre muitos anos, como a data de compra: só estranha o que fica muito depois ou muito antes de todas
    else {
      const ordem = datas.map(d => d[1]).sort((a, b) => a - b), n = ordem.length, hoje = Date.now() / 864e5 + 25569, nasceu = /nascimento|\bnasc\b/.test(chave(coluna.nome));
      const pontas = Math.max(2, Math.floor(n * 0.08)), maior = ordem[n - 1 - pontas], menor = ordem[pontas], longe = Math.max(3000, maior - menor);
      const absurdas = datas.filter(([, v]) => v - maior > longe || menor - v > longe || nasceu && v > hoje);
      if (absurdas.length <= pontas) for (const [u] of absurdas) pista(u, "Data longe das outras", [["As outras", `de ${dataEscrita(menor)} a ${dataEscrita(maior)}`]]);
    }

    const longeDemais = new Set(pistas.map(p => p.marcas[0].l)), seguidas = datas.filter(([u]) => !longeDemais.has(caso.uteis[u].pos));
    // planilha em ordem de data com uma fora do lugar: quase sempre é dia e mês trocados
    let subidas = 0;
    for (let i = 1; i < seguidas.length; i++) if (seguidas[i][1] >= seguidas[i - 1][1]) subidas++;
    if (seguidas.length >= 15 && subidas / (seguidas.length - 1) >= 0.9)
      for (let i = 1; i < seguidas.length - 1; i++) {
        const [u, v] = seguidas[i], antes = seguidas[i - 1][1], depois = seguidas[i + 1][1];
        if (!coluna.lidas[u].existe || antes > depois || (v >= antes - 3 && v <= depois + 3) || Math.abs(v - meio) > 1000) continue;
        const [d, m, a] = partes(v), trocada = d <= 12 ? diasDaData(a, d, m) : NaN;
        const serve = trocada >= antes && trocada <= depois;
        pista(u, serve ? "Dia e mês trocados" : "Data fora da ordem",
          [["Linhas vizinhas", antes === depois ? dataEscrita(antes) : `${dataEscrita(antes)} e ${dataEscrita(depois)}`]], serve ? trocada : antes === depois ? antes : undefined);
      }
    // muitas datas fora da ordem: a planilha é que não está em ordem
    const soltas = pistas.filter(p => p.tipo === "Data fora da ordem");
    return soltas.length > 2 ? pistas.filter(p => !soltas.includes(p)) : pistas;
  });
}

// ---------- células vazias e valores estranhos ----------

// O valor que a célula deveria ter, pelas contas da linha ou pelo que é de costume
function deduzir(caso, coluna, u) {
  for (const conta of caso.contas) {
    const z = valor(conta.c, u);
    if (conta.c === coluna) {
      const x = conta.as.map(a => valor(a, u));
      if (!x.includes(null)) { const v = conta.faz(...x); return { v, prova: `${contaEscrita(conta, u)} = ${mostrarNumero(coluna, v)}` }; }
    } else if (conta.as.includes(coluna) && z !== null) {
      const i = conta.as.indexOf(coluna), x = conta.as.map((a, j) => j === i ? 0 : valor(a, u)), v = x.includes(null) ? NaN : conta.volta(z, x, i);
      if (!Number.isFinite(v) || (conta.sinal === "×" && x.some((y, j) => j !== i && j < 2 && !y))) continue;
      if (conta.as.length > 2) return { v, prova: `É o que falta para ${conta.c.nome} dar ${mostrarNumero(conta.c, z)}` };
      return { v, prova: `${mostrarNumero(conta.c, z)} ${conta.sinal === "×" ? "÷" : "−"} ${mostrarNumero(conta.as[1 - i], x[1 - i])} = ${mostrarNumero(coluna, v)}` };
    }
  }
  const regra = caso.regras.find(r => r.alvo === coluna), v = regra?.normal(u);
  return v === undefined ? null : { v, costume: true, prova: `${curto(regra.grupo(u), 40)}, nas outras: ${typeof v === "number" ? mostrarNumero(coluna, v) : v}` };
}
function trocaDeduzida(linha, coluna, { v }) {
  if (typeof v === "number") v = Math.round(v * 1e6) / 1e6;
  return troca(linha, coluna.k, typeof v === "number" ? mostrarNumero(coluna, v) : v, v);
}

function emBranco(caso) {
  const total = caso.uteis.length;
  if (total < 10) return [];
  const semValor = [];
  const pistas = caso.colunas.flatMap(coluna => {
    const { k, nome } = coluna;
    const vazias = caso.uteis.map((l, u) => [l, u]).filter(([l]) => !l.c[k].t && !l.solta);
    if (coluna.semNome || !vazias.length || vazias.length > Math.max(2, total * 0.05)) return [];
    const casos = [], trocas = [], soltas = [];
    let peloCostume = false;
    for (const [linha, u] of vazias) {
      const achado = deduzir(caso, coluna, u);
      if (!achado) { soltas.push(linha); continue; }
      if (achado.costume) peloCostume = true;
      casos.push([linha, achado.prova]);
      trocas.push(trocaDeduzida(linha, coluna, achado));
    }
    const pistas = [];
    if (casos.length) pistas.push({
      tipo: `${nome} em branco`, nivel: peloCostume ? SUSPEITA : CERTO, trocas, marcas: trocas.map(t => ({ l: t.l, k })), prova: provaDasLinhas(casos),
      conserto: quantas(casos.length, `Preencher com ${trocas[0].para}`, "Preencher as # linhas"),
    });
    if (soltas.length) semValor.push([nome, k, soltas]);
    return pistas;
  });
  if (semValor.length) pistas.push({
    tipo: semValor.length === 1 ? `${semValor[0][0]} em branco` : "Células em branco", nivel: SUSPEITA, trocas: [], conserto: null,
    marcas: semValor.flatMap(([, k, soltas]) => soltas.map(l => marca(l, k))),
    prova: semValor.length === 1 ? [[semValor[0][2].length > 1 ? "Linhas" : "Linha", porExtenso(semValor[0][2].map(l => l.n))]]
      : [...semValor.slice(0, 4).map(([nome, , soltas]) => [nome, `linha${soltas.length > 1 ? "s" : ""} ${porExtenso(soltas.map(l => l.n), 4)}`]),
        ...(semValor.length > 4 ? [["E mais", quantas(semValor.length - 4, "1 coluna", "# colunas")]] : [])],
  });
  return pistas;
}

function valoresEstranhos(caso, precos) {
  const resultados = new Set(caso.contas.map(c => c.c)), vistas = new Set(precos.flatMap(p => p.marcas.map(m => `${m.l},${m.k}`)));
  const comRegra = new Set(caso.regras.map(r => r.alvo));
  return caso.numeros.flatMap(coluna => {
    const valores = [];
    for (let u = 0; u < caso.uteis.length; u++) { const v = valor(coluna, u); if (v !== null) valores.push([v, u]); }
    if (valores.length < 20) return [];
    const { k, nome } = coluna, pistas = [];
    const pista = (tipo, casos, normal) => casos.length && pistas.push({
      tipo, nivel: SUSPEITA, trocas: [], conserto: null, marcas: casos.map(([, u]) => marca(caso.uteis[u], k)),
      prova: [...provaDasLinhas(casos.map(([, u]) => [caso.uteis[u], caso.uteis[u].c[k].s])), ["As outras", normal]],
    });
    const poucos = Math.max(2, valores.length * 0.02);
    const negativos = valores.filter(([v]) => v < 0);
    const podeSerNegativo = resultados.has(coluna) || /saldo|resultado|lucro|variacao|diferenca|ajuste|balanco|temperatura/.test(chave(nome));
    if (negativos.length <= poucos && !podeSerNegativo) pista(`${nome} negativo`, negativos, "todas positivas");
    if (resultados.has(coluna) || comRegra.has(coluna)) return pistas;
    const subindo = valores.filter(([v]) => v > 0).map(([v]) => v).sort((a, b) => a - b);
    if (subindo.length < 20) return pistas;
    const log = p => Math.log(subindo[Math.floor((subindo.length - 1) * p)]);
    const teto = Math.exp(log(0.75) + 4 * Math.max(log(0.75) - log(0.25), 0.25));
    const normais = subindo.filter(v => v <= teto), maior = normais.at(-1);
    const altos = valores.filter(([v, u]) => v > teto && v >= maior * 3 && !vistas.has(`${caso.uteis[u].pos},${k}`));
    if (altos.length <= poucos) pista(`${nome} muito alto`, altos, `de ${mostrarNumero(coluna, normais[0])} a ${mostrarNumero(coluna, maior)}`);
    return pistas;
  });
}

function tipoTrocado(caso) {
  return ["numero", "data"].flatMap(tipo => {
    const errado = tipo === "numero" ? "d" : "n";
    const casos = caso.colunas.filter(c => c.tipo === tipo && !c.semNome).flatMap(coluna => {
      const estes = caso.uteis.filter((l, u) => { const t = coluna.lidas[u].tipo; return (t === "t" || t === errado) && l.c[coluna.k].t !== "e" && !l.solta && !caso.jaDeduzidas.has(`${l.pos},${coluna.k}`); });
      const vistos = estes.length > coluna.cheias * 0.2 ? [] : estes.map(l => [l, coluna, tipo === "numero" && deduzir(caso, coluna, l.u)]);
      return estes.length <= Math.max(2, coluna.cheias * 0.05) ? vistos : vistos.filter(v => v[2] && !v[2].costume); // se são muitos, é o jeito da coluna, a não ser que a conta diga o valor
    }).sort((a, b) => a[0].pos - b[0].pos);
    return [true, false].flatMap(sabe => {
      const destes = casos.filter(c => !!c[2] === sabe), trocas = sabe ? destes.map(([l, coluna, achado]) => trocaDeduzida(l, coluna, achado)) : [];
      return destes.length ? [{
        tipo: tipo === "numero" ? "Texto onde devia ter número" : "Texto onde devia ter data", nivel: SUSPEITA, trocas,
        marcas: destes.map(([l, coluna]) => marca(l, coluna.k)), prova: provaDasLinhas(destes.map(([l, coluna, achado]) => [l, achado ? achado.prova : `${coluna.nome}: ${l.c[coluna.k].s}`])),
        conserto: sabe ? quantas(trocas.length, `Mudar para ${trocas[0].para}`, "Usar os # valores") : null,
      }] : [];
    });
  });
}

function formulasComErro({ colunas, linhas }) {
  const casos = linhas.flatMap(l => colunas.filter(c => l.c[c.k].t === "e").map(c => [l, c.k]));
  return casos.length ? [{
    tipo: "Fórmula com erro", nivel: CERTO, trocas: [], conserto: null, marcas: casos.map(([l, k]) => marca(l, k)),
    prova: provaDasLinhas(casos.map(([l, k]) => [l, `${colunas[k].nome}: ${l.c[k].s}`])),
  }] : [];
}

// ---------- CPF, CNPJ, e-mail e telefone ----------

// Os últimos dígitos do CPF e do CNPJ são calculados a partir dos outros, então dá para saber se um deles foi digitado errado.
function digitosConferem(numeros, pesos) {
  const n = [...numeros].map(Number);
  if (n.every(d => d === n[0])) return false;
  return pesos.every(p => {
    const resto = p.reduce((s, peso, i) => s + peso * n[i], 0) % 11;
    return n[p.length] === (resto < 2 ? 0 : 11 - resto);
  });
}
const PESOS_CPF = [[10, 9, 8, 7, 6, 5, 4, 3, 2], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]];
const PESOS_CNPJ = [[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]];
const cpfCerto = n => n.length === 11 && digitosConferem(n, PESOS_CPF);
const cnpjCerto = n => n.length === 14 && digitosConferem(n, PESOS_CNPJ);
const documentoCerto = ({ tipo }, c) => (tipo === "cpf" ? cpfCerto : cnpjCerto)(c.t === "n" ? String(c.v) : c.s.replace(/\D/g, ""));

function documentos(caso) {
  return caso.colunas.filter(c => c.tipo === "cpf" || c.tipo === "cnpj").flatMap(coluna => {
    const { k, tipo } = coluna;
    const sigla = tipo.toUpperCase(), [certoAssim, tamanho] = tipo === "cpf" ? [cpfCerto, 11] : [cnpjCerto, 14];
    const comPontos = caso.uteis.filter(l => /[.\-]/.test(l.c[k].s)).length > caso.uteis.length / 2;
    const escrever = n => !comPontos ? n : tipo === "cpf" ? n.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : n.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
    const semZero = [], errados = [], conhecidos = [], regra = caso.regras.find(r => r.alvo === coluna);
    for (const linha of caso.uteis) {
      if (!linha.c[k].t || querDizerNada(linha.c[k])) continue;
      const n = linha.c[k].t === "n" ? String(linha.c[k].v) : linha.c[k].s.replace(/\D/g, "");
      if (certoAssim(n)) continue;
      const cheio = n.padStart(tamanho, "0");
      if (n.length < tamanho && n.length >= tamanho - 3 && certoAssim(cheio)) semZero.push([linha, escrever(cheio)]);
      else if (regra?.normal(linha.u)) conhecidos.push([linha, regra.normal(linha.u), regra.grupo(linha.u)]);
      else errados.push([linha, `${linha.c[k].s} ${n.length === tamanho ? "(os últimos números não conferem)" : `(tem ${n.length} números, e não ${tamanho})`}`]);
    }
    const pistas = [];
    if (errados.length) pistas.push({ tipo: `${sigla} inválido`, nivel: CERTO, trocas: [], conserto: null, marcas: errados.map(([l]) => marca(l, k)), prova: provaDasLinhas(errados) });
    if (conhecidos.length) pistas.push({
      tipo: `${sigla} inválido`, nivel: CERTO, marcas: conhecidos.map(([l]) => marca(l, k)), trocas: conhecidos.map(([l, para]) => troca(l, k, para, para)),
      prova: provaDasLinhas(conhecidos.map(([l, para, nome]) => [l, `${l.c[k].s}. ${curto(nome, 30)}, nas outras: ${para}`])), conserto: quantas(conhecidos.length, `Mudar para ${conhecidos[0][1]}`, "Usar o das outras linhas"),
    });
    if (semZero.length) pistas.push({
      tipo: `${sigla} sem o zero do começo`, nivel: CERTO, marcas: semZero.map(([l]) => marca(l, k)), trocas: semZero.map(([l, para]) => troca(l, k, para, para)),
      prova: provaDasLinhas(semZero.map(([l]) => [l, l.c[k].s])), conserto: quantas(semZero.length, `Mudar para ${semZero[0][1]}`, "Pôr o zero nas # linhas"),
    });
    return pistas;
  });
}

const PROVEDORES = [[/^(gmial|gmal|gamil|gmai|gnail|gmaill|gemail)\./, "gmail."], [/^(hotmal|hotmai|homail|hotamil|rotmail)\./, "hotmail."], [/^(outlok|outloook|oulook)\./, "outlook."], [/^(yaho|yahho|iahoo)\./, "yahoo."]];

function emails(caso) {
  return caso.colunas.filter(c => c.tipo === "email").flatMap(({ k }) => {
    const casos = [], casas = maisComum(caso.uteis.map(l => l.c[k].s.trim().toLowerCase()).filter(s => EMAIL.test(s)).map(s => s.split("@")[1])).contagem;
    const conhecida = casa => casas.has(casa) ? casa : [...casas].filter(([outra, n]) => n > 1 && outra.split(".")[0] === casa.split(".")[0]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? casa; // "empresa.con" onde as outras são "empresa.com.br"
    for (const linha of caso.uteis) {
      const s = linha.c[k].s;
      if (!linha.c[k].t || querDizerNada(linha.c[k])) continue;
      let [nome, ...resto] = s.trim().replace(/\s+/g, "").replace(/,/g, ".").replace(/@+/, "@").replace(/^([^@]+?)((?:gmail|hotmail|outlook|yahoo)\.com(?:\.br)?)$/i, "$1@$2").split("@");
      let casa = resto.join("@").toLowerCase().replace(/\.{2,}/g, ".").replace(/\.$/, "").replace(/\.(con|cmo|comm|vom|coom)$/, ".com").replace(/\.com\.(b|r|rb)$/, ".com.br");
      for (const [errado, provedor] of PROVEDORES) casa = casa.replace(errado, provedor);
      if (/^(gmail|hotmail|outlook|yahoo)$/.test(casa)) casa += ".com";
      if (/^gmail\.com\.?br$|^gmailcom$/.test(casa)) casa = "gmail.com";
      if (casa !== s.trim().split("@")[1]?.toLowerCase()) casa = conhecida(casa);
      const novo = `${nome}@${casa}`;
      if (EMAIL.test(s.trim()) && casa === s.trim().split("@")[1].toLowerCase()) continue;
      casos.push([linha, EMAIL.test(novo) && resto.length === 1 ? novo : null]);
    }
    return [true, false].flatMap(tem => {
      const destes = casos.filter(([, novo]) => !!novo === tem);
      return destes.length ? [{
        tipo: "E-mail errado", nivel: CERTO, marcas: destes.map(([l]) => marca(l, k)), trocas: tem ? destes.map(([l, novo]) => troca(l, k, novo, novo)) : [],
        prova: provaDasLinhas(destes.map(([l]) => [l, l.c[k].s])), conserto: tem ? quantas(destes.length, `Mudar para ${destes[0][1]}`, "Corrigir os # e-mails") : null,
      }] : [];
    });
  });
}

function telefones(caso) {
  return caso.colunas.filter(c => c.tipo === "telefone").flatMap(({ k }) => {
    const numeros = l => l.c[k].s.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").replace(/^0(?=\d{10,11}$)/, "");
    const cheiasDeste = caso.uteis.filter(l => l.c[k].t && !querDizerNada(l.c[k]));
    const comDdd = cheiasDeste.filter(l => [10, 11].includes(numeros(l).length)).length >= cheiasDeste.length * 0.7;
    const bons = comDdd ? [10, 11] : [8, 9, 10, 11];
    const casos = cheiasDeste.filter(l => !bons.includes(numeros(l).length) && !/\d.*[/;,].*\d/.test(l.c[k].s));
    return casos.length && casos.length <= Math.max(3, cheiasDeste.length * 0.2) ? [{
      tipo: "Telefone incompleto", nivel: SUSPEITA, trocas: [], conserto: null, marcas: casos.map(l => marca(l, k)),
      prova: [...provaDasLinhas(casos.map(l => [l, l.c[k].s]), 3), ["O certo", comDdd ? "10 ou 11 números, com DDD" : "8 ou 9 números"]],
    }] : [];
  });
}
