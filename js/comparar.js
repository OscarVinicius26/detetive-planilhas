// Compara duas planilhas. "Nesta" é a que está aberta, "outra" é a que chegou depois.
//
//   linha por linha   quando dá para saber qual linha é qual: por uma coluna que não se repete, ou por linhas quase iguais
//   totais            quando são listas diferentes, como as vendas de dois meses

const mesmoValor = (a, b) => typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) + 1e-9 : a === b;

// "vendas-novembro.xlsx" e "vendas-outubro.xlsx" viram "novembro" e "outubro": só o que muda no nome
function nomesCurtos(a, b) {
  const partes = t => t.replace(/\.\w+$/, "").split(/[-_ .()]+/).filter(Boolean), x = partes(a), y = partes(b);
  while (x.length && y.length && x[0].toLowerCase() === y[0].toLowerCase()) { x.shift(); y.shift(); }
  while (x.length && y.length && x.at(-1).toLowerCase() === y.at(-1).toLowerCase()) { x.pop(); y.pop(); }
  const nomes = [x.join(" "), y.join(" ")];
  return nomes.every(n => n && n.length <= 18 && /[a-zà-ú]/i.test(n)) ? nomes : ["Nesta", "Na outra"];
}

function colunasIguais(a, b) {
  // se há dois "Total", o primeiro combina com o primeiro e o segundo com o segundo
  const comId = colunas => { const vezes = new Map(); return colunas.filter(c => !c.semNome).map(c => { const nome = chave(c.nome) || c.nome, n = (vezes.get(nome) || 0) + 1; vezes.set(nome, n); return [`${nome} ${n}`, c]; }); };
  const doOutro = new Map(comId(b.colunas));
  return comId(a.colunas).flatMap(([id, c]) => doOutro.has(id) ? [[c, doOutro.get(id)]] : []);
}

function comparar(nesta, outra) {
  const pares = colunasIguais(nesta.tabela, outra.tabela);
  if (!pares.length) return null;
  const falta = (a, b) => a.colunas.filter(c => !c.semNome && c.cheias && !b.some(p => p.includes(c))).map(c => c.nome);
  const resultado = {
    pares, linhas: porChave(nesta.linhas, outra.linhas, pares) || porSemelhanca(nesta.linhas, outra.linhas, pares),
    soNesta: falta(nesta.tabela, pares), soNaOutra: falta(outra.tabela, pares),
  };
  return resultado;
}

// lado a lado, o que há de diferente entre duas linhas
const igualAqui = (x, y, [c, d]) => c.tipo === d.tipo ? mesmoValor(x.v[c.k] ?? x.s[c.k], y.v[d.k] ?? y.s[d.k]) : x.s[c.k] === y.s[d.k];
const diferencas = (x, y, pares) => pares.filter(p => !igualAqui(x, y, p)).map(([c, d]) => ({ coluna: c.nome, nesta: x.s[c.k], outra: y.s[d.k] }));
// só conta, e desiste quando passa do limite
function quantasDiferencas(x, y, pares, limite) {
  let n = 0;
  for (const p of pares) if (!igualAqui(x, y, p) && ++n > limite) break;
  return n;
}

function porChave(a, b, pares) {
  let melhor = null;
  for (const [c, d] of pares) {
    if (c.tipo === "data" || c.tipo === "numero" && !c.codigo) continue;
    const ids = (linhas, k) => {
      const m = new Map();
      for (const l of linhas) { const s = chave(l.s[k]); if (s) m.has(s) ? m.get(s).push(l) : m.set(s, [l]); }
      return m;
    };
    const x = ids(a, c.k), y = ids(b, d.k);
    const unicos = m => [...m.values()].filter(v => v.length === 1).length;
    if (unicos(x) < a.length * 0.95 || unicos(y) < b.length * 0.95) continue;
    const juntos = [...x.keys()].filter(s => y.has(s)).length, nota = juntos / Math.min(x.size, y.size);
    if (nota >= 0.3 && nota > (melhor?.nota || 0)) melhor = { nota, c, d, y };
  }
  if (!melhor) return null;
  const { c, y } = melhor, achadas = new Set(), semCodigo = b.filter(o => !chave(o.s[melhor.d.k])), r = { chave: c.nome, k: c.k, iguais: 0, diferentes: [], soNesta: [], soNaOutra: [] };
  for (const l of a) {
    // código repetido ou vazio: fica com a linha mais parecida que ainda não tem par
    const id = chave(l.s[c.k]);
    let par = null, menos = Infinity;
    for (const o of id ? y.get(id) || [] : semCodigo) {
      if (achadas.has(o)) continue;
      const n = quantasDiferencas(l, o, pares, menos);
      if (n < menos) [par, menos] = [o, n];
      if (!n) break;
    }
    if (!par) { r.soNesta.push(l); continue; }
    achadas.add(par);
    const d = menos ? diferencas(l, par, pares) : [];
    if (d.length) r.diferentes.push({ nesta: l, outra: par, celulas: d }); else r.iguais++;
  }
  r.soNaOutra = b.filter(l => !achadas.has(l));
  return r;
}

function porSemelhanca(a, b, pares) {
  const inteira = (l, i) => pares.map(p => { const v = l.v[p[i].k]; return p[0].tipo === p[1].tipo && v !== null ? v : l.s[p[i].k]; }).join("\u0001");
  const naOutra = new Map();
  for (const l of b) { const s = inteira(l, 1); if (!naOutra.has(s)) naOutra.set(s, []); naOutra.get(s).push(l); }
  const r = { chave: null, iguais: 0, diferentes: [], soNesta: [], soNaOutra: [] }, sobrouA = [], usadas = new Set();
  for (const l of a) {
    const par = naOutra.get(inteira(l, 0))?.shift();
    if (par) { r.iguais++; usadas.add(par); } else sobrouA.push(l);
  }
  if (r.iguais < Math.min(a.length, b.length) * 0.2) return null; // são listas diferentes
  const sobrouB = b.filter(l => !usadas.has(l)), cabeNoTempo = sobrouA.length * sobrouB.length < 4e6;
  for (const l of sobrouA) {
    let par = null, menos = Math.floor(pares.length * 0.4) + 1;
    if (cabeNoTempo) for (const o of sobrouB) {
      if (usadas.has(o)) continue;
      const n = quantasDiferencas(l, o, pares, menos - 1);
      if (n < menos) [par, menos] = [o, n];
    }
    if (!par) { r.soNesta.push(l); continue; }
    usadas.add(par);
    r.diferentes.push({ nesta: l, outra: par, celulas: diferencas(l, par, pares) });
  }
  r.soNaOutra = sobrouB.filter(l => !usadas.has(l));
  return r;
}

// Os mesmos grupos nas duas, mesmo que uma escreva "FORTALEZA" e a outra "Fortaleza"
function totaisLadoALado(nesta, outra, [g1, g2], soma) {
  const x = somarPor(nesta.linhas, g1, soma?.[0]), y = somarPor(outra.linhas, g2, soma?.[1]), grupos = new Map();
  for (const [lado, somas] of [["nesta", x], ["outra", y]]) for (const [nome, v] of somas) {
    const id = chave(nome) || nome, g = grupos.get(id) || { nome, nesta: 0, outra: 0 };
    g[lado] += v;
    grupos.set(id, g);
  }
  return [...grupos.values()].sort((a, b) => Math.max(b.nesta, b.outra) - Math.max(a.nesta, a.outra));
}
