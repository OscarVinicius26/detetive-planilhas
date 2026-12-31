// O que a pessoa já decidiu numa planilha e pode valer para a próxima.
// Fica guardado só neste navegador, e só quando ela pede. Nada muda sozinho: na planilha nova vira uma pista para confirmar.

// Só dá para lembrar do que vale em qualquer linha. "Fortalesa" é sempre "Fortaleza";
// já trocar Caucaia por Fortaleza dependia do cliente daquela linha, então não entra.
function aprender({ tabela, pistas, estado, decidido }) {
  const trocas = [], mantidos = [];
  for (const coluna of tabela.colunas) {
    if (coluna.tipo !== "texto" || coluna.codigo || coluna.semNome) continue;
    const ficou = new Map(), destinos = new Map(), titulo = chave(coluna.nome);
    for (const linha of tabela.uteis) {
      if (decidido.apagadas.has(linha.pos)) continue;
      const c = linha.c[coluna.k], nova = decidido.novos.get(`${linha.pos},${coluna.k}`), antes = arrumado(c.s), agora = arrumado(nova?.para ?? c.s);
      ficou.set(agora, (ficou.get(agora) || 0) + 1);
      if (nova && antes && antes !== agora) destinos.set(antes, (destinos.get(antes) || new Set()).add(agora));
    }
    for (const [de, para] of destinos) {
      const [unico] = para;
      if (para.size === 1 && !ficou.has(de) && ficou.get(unico) >= 2 && de.length <= 60) trocas.push({ coluna: titulo, de, para: unico });
    }
    pistas.forEach((p, n) => {
      if (estado[n] !== "mantida" || p.apagar) return;
      for (const t of p.trocas) if (t.k === coluna.k && soMudaONome(p) && ficou.has(arrumado(t.de))) mantidos.push({ coluna: titulo, valor: arrumado(t.de) });
    });
  }
  return { trocas, mantidos: semRepetir(mantidos, m => `${m.coluna}|${m.valor}`) };
}

const soMudaONome = p => p.tipo === "Parece erro de digitação" || /jeitos$/.test(p.tipo);
const semRepetir = (itens, id) => [...new Map(itens.map(i => [id(i), i])).values()];

// O mais novo vale. Se antes A virava B e agora B vira A, o antigo sai.
function juntarLembrancas(antigas, novas) {
  const daMesma = (a, b) => a.coluna === b.coluna;
  const trocas = [...antigas.trocas.filter(a => !novas.trocas.some(b => daMesma(a, b) && (a.de === b.de || a.de === b.para))), ...novas.trocas];
  const mantidos = [...antigas.mantidos.filter(a => !novas.trocas.some(b => daMesma(a, b) && a.valor === b.de)), ...novas.mantidos];
  return {
    trocas: trocas.filter(t => !novas.mantidos.some(m => daMesma(m, t) && m.valor === t.de)).slice(-3000),
    mantidos: semRepetir(mantidos, m => `${m.coluna}|${m.valor}`).slice(-3000),
  };
}

// Procura os erros como se o que já é conhecido estivesse resolvido, e junta o conhecido numa pista só.
function comLembrancas(tabela, lembrancas, procurar) {
  const guardadas = [], trocas = [];
  for (const coluna of tabela.colunas) {
    if (coluna.tipo !== "texto") continue;
    const destas = new Map(lembrancas.trocas.filter(t => t.coluna === chave(coluna.nome)).map(t => [t.de, t.para]));
    if (destas.size) for (const linha of tabela.uteis) {
      const c = linha.c[coluna.k], para = c.t === "s" && !c.f && destas.get(arrumado(c.s));
      if (!para) continue;
      trocas.push([linha, troca(linha, coluna.k, para, para)]);
      guardadas.push([linha, coluna.k, c]);
    }
  }
  for (const [, t] of trocas) { const linha = tabela.linhas[t.l]; linha.c[t.k] = { ...linha.c[t.k], s: t.para, v: t.para }; }
  let pistas;
  try { pistas = procurar(); } finally { for (const [linha, k, c] of guardadas) linha.c[k] = c; }

  const mantidos = new Set(lembrancas.mantidos.map(m => `${m.coluna}|${m.valor}`));
  const vale = p => !(soMudaONome(p) && p.trocas.length && p.trocas.every(t => mantidos.has(`${chave(tabela.colunas[t.k].nome)}|${arrumado(t.de)}`)));
  const restam = pistas.filter(vale);
  tabela.jaMantidas = pistas.length - restam.length;
  if (!trocas.length) return restam;
  trocas.sort((a, b) => a[0].pos - b[0].pos);
  return [{
    tipo: "Você já consertou antes", nivel: "Lembrado", trocas: trocas.map(t => t[1]), marcas: trocas.map(([l, t]) => marca(l, t.k)),
    prova: provaDasLinhas(trocas.map(([l, t]) => [l, `${t.de} → ${t.para}`])), conserto: quantas(trocas.length, `Mudar para ${trocas[0][1].para}`, "Mudar igual nas # células"),
  }, ...restam];
}

// ---------- guardar neste navegador ----------

const GAVETA = "detetive-de-planilhas", SEM_LEMBRANCAS = { trocas: [], mantidos: [] };

function lerLembrancas() {
  try {
    const x = JSON.parse(localStorage.getItem(GAVETA));
    return Array.isArray(x?.trocas) && Array.isArray(x.mantidos) ? x : SEM_LEMBRANCAS;
  } catch { return SEM_LEMBRANCAS; }
}
const guardarLembrancas = x => localStorage.setItem(GAVETA, JSON.stringify(x));
const esquecerLembrancas = () => localStorage.removeItem(GAVETA);
const quantasLembrancas = x => x.trocas.length + x.mantidos.length;
