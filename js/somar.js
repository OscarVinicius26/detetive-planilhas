// Soma a planilha por categoria e por data, já com os consertos. Serve para os gráficos e para comparar.

const SEM_CONSERTOS = { novos: new Map(), apagadas: new Set() };

// Cada linha útil com o valor final de cada coluna: número, dia (número) ou texto; null quando não dá para usar
const jaProntas = new WeakMap(); // os gráficos e a comparação usam as mesmas linhas: não precisa refazer
function linhasProntas(tabela, decidido = SEM_CONSERTOS) {
  const dono = decidido === SEM_CONSERTOS ? tabela : decidido, feitas = jaProntas.get(dono);
  if (feitas?.tabela === tabela) return feitas.linhas;
  const linhas = prontas(tabela, decidido);
  jaProntas.set(dono, { tabela, linhas });
  return linhas;
}

function prontas(tabela, { novos, apagadas }) {
  const mudadas = new Set([...novos.values()].map(t => t.l)), novo = (linha, k) => mudadas.has(linha.pos) ? novos.get(`${linha.pos},${k}`) : undefined;
  return tabela.uteis.flatMap((linha, u) => apagadas.has(linha.pos) ? [] : [{
    n: linha.n,
    v: tabela.colunas.map((coluna, k) => {
      const nova = novo(linha, k), lida = coluna.lidas[u], c = linha.c[k];
      if (coluna.tipo === "numero") {
        if (nova) return typeof nova.v === "number" ? nova.v : null;
        return lida.tipo === "n" && (tabela.tudoTexto || c.t === "n") ? lida.v : null; // número guardado como texto fica fora da soma do Excel
      }
      if (coluna.tipo === "data") return nova ? Math.floor(nova.v) : lida.tipo === "d" && lida.existe ? Math.floor(lida.v) : null;
      return arrumado(nova?.para ?? c.s) || null;
    }),
    s: tabela.colunas.map((_, k) => arrumado(novo(linha, k)?.para ?? linha.c[k].s)),
  }]);
}

// Somar preço, idade ou latitude não diz nada
const NAO_SE_SOMA = /\b(preco|unitario|unit|vlr unitario|valor unitario|custo|idade|latitude|longitude|lat|long|lon|taxa|media|nota|percentual|indice|idh|ano|mes|dia|regional|territorio|distrito|zona|saldo|prova|trabalho|cnae|inep|ibge|gid|uasg|cnes|ine|cadum|lote|processo|code|razao|matricula)\b|^(ano|mes|cod|num)[a-z]*(base|referencia|cnae|proc|lic)|^c.?digo|^cod[a-z]/;
const PARECE_GRUPO = /\b(regional|territorio|distrito|zona|turma|serie|ano|mes|setor|lote)\b/;

const colunasDeSoma = tabela => tabela.colunas.filter(c => c.tipo === "numero" && !c.codigo && !c.porcento && !c.semNome && !c.nome.includes("%") && !NAO_SE_SOMA.test(chave(c.nome)));

// A coluna que vale a pena somar: o resultado de uma conta ou uma coluna de dinheiro
const colunaDaSoma = tabela => tabela.contas.at(-1)?.c
  || tabela.colunas.find(c => c.tipo === "numero" && !c.codigo && /total|valor|gasto|receita|salario|faturamento|cobranca/.test(chave(c.nome)));

const EH_DINHEIRO = /\b(total|valor|vlr|preco|custo|gasto|despesa|receita|salario|faturamento|cobranca|pago|saldo|entrada|saida|r)\b/;
const escreverSoma = (coluna, v) => !coluna ? v.toLocaleString("pt-BR")
  : (coluna.reais || coluna.casas === 2 && EH_DINHEIRO.test(chave(coluna.nome)) ? "R$ " : "") + mostrarNumero({ ...coluna, forma: "br", milhar: true, reais: false }, coluna.casas ? v : Math.round(v * 100) / 100);

// Colunas que dividem a planilha em grupos: Cidade, Produto, Regional. As melhores para um gráfico vêm primeiro.
function colunasDeGrupo(tabela) {
  const total = tabela.uteis.length;
  return tabela.colunas.flatMap(c => {
    const serve = c.tipo === "texto" && !c.codigo || c.tipo === "numero" && (c.periodo || PARECE_GRUPO.test(chave(c.nome)));
    if (!serve || c.semNome) return [];
    const textos = tabela.uteis.map(l => arrumado(l.c[c.k].s)).filter(Boolean), grupos = new Set(textos.map(chave)).size;
    const comprido = textos.reduce((n, t) => n + t.length, 0) / textos.length > 45;
    if (grupos < 2 || grupos > total * 0.6 || grupos > 400 || comprido || textos.length < total * 0.3) return [];
    return [{ coluna: c, ponto: grupos >= 3 && grupos <= 15 ? 0 : grupos <= 40 ? 1 : 2 }];
  }).sort((a, b) => a.ponto - b.ponto || a.coluna.k - b.coluna.k).map(x => x.coluna);
}

// { rotulo: soma } na coluna escolhida; sem coluna de soma, conta as linhas
function somarPor(linhas, grupo, coluna) {
  const somas = new Map();
  for (const l of linhas) {
    const nome = l.v[grupo.k], v = coluna ? l.v[coluna.k] : 1;
    if (nome === null) continue;
    const rotulo = typeof nome === "number" ? String(nome) : nome;
    somas.set(rotulo, (somas.get(rotulo) || 0) + (v ?? 0));
  }
  return somas;
}

// Por dia, mês ou ano, conforme o tempo que a planilha cobre. Os dias sem nada também entram.
function somarNoTempo(linhas, data, coluna) {
  const dias = linhas.map(l => l.v[data.k]).filter(d => d !== null).sort((a, b) => a - b);
  if (dias.length < 5) return null;
  // uma data perdida em 2062 não pode espremer o gráfico inteiro
  const q = p => dias[Math.floor((dias.length - 1) * p)], folga = Math.max(31, (q(0.95) - q(0.05)) * 1.5);
  const primeiro = q(0.05) - folga, ultimo = q(0.95) + folga, cabe = d => d !== null && d >= primeiro && d <= ultimo;
  const usados = dias.filter(cabe), inicio = usados[0], fim = usados.at(-1), partes = d => dataEscrita(d).split("/").map(Number);
  const jeito = fim - inicio <= 62 ? "dia" : fim - inicio <= 36 * 31 ? "mês" : "ano";
  const id = lembrando(d => { const [, m, a] = partes(d); return jeito === "dia" ? d : jeito === "mês" ? a * 12 + m - 1 : a; });
  if (id(fim) - id(inicio) < 2) return null;
  const pontos = [];
  for (let i = id(inicio); i <= id(fim); i++) pontos.push({ id: i, nome: jeito === "dia" ? dataEscrita(i).slice(0, 5) : jeito === "mês" ? `${MESES[i % 12]}/${String(Math.floor(i / 12)).slice(2)}` : String(i), v: 0 });
  for (const l of linhas) if (cabe(l.v[data.k])) pontos[id(l.v[data.k]) - id(inicio)].v += (coluna ? l.v[coluna.k] : 1) ?? 0;
  return { jeito, pontos, id };
}
