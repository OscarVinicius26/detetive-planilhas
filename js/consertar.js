// Junta as decisões da pessoa: o que mudar em cada célula e quais linhas apagar.

// Entende o valor que a pessoa escreveu. Devolve { v, para } ou { erro }.
function valorEscrito(coluna, texto) {
  const t = arrumado(texto);
  if (!t) return { erro: "Escreva o valor certo" };
  if (coluna.tipo === "numero") {
    const x = lerNumero(t);
    if (!x) return { erro: "Isto não é um número" };
    let v = x.forma === "ambos" && coluna.forma === "us" ? x.outro : x.v;
    if (coluna.porcento && !t.includes("%")) v /= 100;
    return { v, para: mostrarNumero(coluna, v) };
  }
  if (coluna.tipo === "data") {
    const x = lerDataDaColuna(coluna, t);
    if (!x) return { erro: "Isto não é uma data" };
    return x.existe ? { v: x.v + horaEmDias(x.hora), para: mostrarData(coluna, x.v) + (x.hora ? " " + x.hora : "") } : { erro: "Esta data não existe" };
  }
  return { v: t, para: t };
}

// Se a pessoa muda o preço, o total que foi calculado com ele muda junto.
function trocasDoValor(tabela, { l, k }, { v, para }) {
  const linha = tabela.linhas[l], coluna = tabela.colunas[k];
  return [troca(linha, k, para, v), ...(typeof v === "number" && linha.u !== undefined ? totaisQueMudam(tabela, linha.u, coluna, v) : [])];
}

function totaisQueMudam({ contas, uteis }, u, coluna, novo) {
  return contas.filter(c => c.as.includes(coluna)).flatMap(conta => {
    const x = conta.as.map(a => valor(a, u)), z = valor(conta.c, u);
    if (z === null || x.includes(null) || !bate(conta.faz(...x), z)) return [];
    const total = Math.round(conta.faz(...conta.as.map((a, i) => a === coluna ? novo : x[i])) * 1e6) / 1e6;
    return [{ ...troca(uteis[u], conta.c.k, mostrarNumero(conta.c, total), total), acompanha: true }];
  });
}

// decisoes: [{ pista, trocas }] na ordem em que foram tomadas; na mesma célula vale a última,
// mas tirar um espaço ou acertar uma maiúscula não desfaz uma troca maior feita antes
const soAparencia = t => typeof t.v === "string" && chave(t.de) === chave(t.para);
function juntarDecisoes(decisoes) {
  const novos = new Map(), apagadas = new Map();
  for (const { pista, trocas } of decisoes) {
    for (const t of trocas) {
      const antes = novos.get(`${t.l},${t.k}`);
      if (antes && soAparencia(t) && !soAparencia(antes)) continue;
      novos.delete(`${t.l},${t.k}`); novos.set(`${t.l},${t.k}`, { ...t, motivo: pista.tipo });
    }
    for (const l of pista.apagar || []) apagadas.set(l, pista.tipo);
  }
  return { novos, apagadas: new Set(apagadas.keys()), motivos: apagadas };
}

// O que mudou, em ordem de linha, para mostrar e para baixar
function listaDeMudancas(tabela, { novos, apagadas, motivos }) {
  const lista = [];
  for (const t of novos.values()) if (!apagadas.has(t.l)) lista.push({ l: t.l, n: tabela.linhas[t.l].n, coluna: tabela.colunas[t.k].nome, de: t.de || "(vazio)", para: t.para, motivo: t.motivo });
  for (const l of apagadas) lista.push({ l, n: tabela.linhas[l].n, coluna: "Todas", de: tabela.linhas[l].c.filter(c => c.t).slice(0, 2).map(c => c.s).join(", "), para: "Apagada", motivo: motivos.get(l) });
  return lista.sort((a, b) => a.l - b.l);
}
