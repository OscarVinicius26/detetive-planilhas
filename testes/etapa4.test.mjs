import { test } from "node:test";
import assert from "node:assert/strict";
import { aprender, arquivoDeExemplo, colunaDaSoma, colunasDeGrupo, colunasDeSoma, comparar, criarXlsx, examinar, juntarLembrancas, linhasProntas, nomesCurtos, somarNoTempo, somarPor, totaisLadoALado, trabalhar } from "./carregar.mjs";

const csv = linhas => new Uint8Array(Buffer.from(linhas.join("\n")));
const exemplo = async (opcoes, ...resto) => trabalhar("e.xlsx", await arquivoDeExemplo(opcoes), ...resto);
const NADA = { trocas: [], mantidos: [] };

// ---------- lembrar ----------

test("lembra dos nomes consertados, mas não do que dependia da linha", async () => {
  const t = await exemplo();
  assert.deepEqual(aprender(t).trocas.map(x => `${x.coluna}: ${x.de} > ${x.para}`).sort(), ["cidade: FORTALEZA > Fortaleza", "cidade: Fortalesa > Fortaleza", "cidade: fortaleza-ce > Fortaleza"]);
});

test("na planilha seguinte vira uma pista só, e a planilha não muda sozinha", async () => {
  const memoria = aprender(await exemplo()), t = await exemplo({ mes: 10 }, () => "aberta", memoria);
  assert.equal(t.pistas[0].tipo, "Você já consertou antes");
  assert.deepEqual(t.pistas[0].trocas.map(x => `${x.de} > ${x.para}`), ["Fortalesa > Fortaleza", "fortaleza-ce > Fortaleza"]);
  assert.equal(t.pistas.length, 1);
  const cidade = t.tabela.colunas.find(c => c.nome === "Cidade").k;
  assert.ok(t.tabela.linhas.some(l => l.c[cidade].s === "Fortalesa"), "o texto original continua lá");
});

test("o que foi deixado assim não volta a ser pista, e a tela sabe quantas ficaram de fora", async () => {
  const primeira = await exemplo(undefined, p => p.tipo === "Parece erro de digitação" ? "mantida" : "aberta");
  const memoria = aprender(primeira);
  assert.ok(memoria.mantidos.some(m => m.valor === "Fortalesa"));
  const segunda = await exemplo(undefined, () => "aberta", memoria);
  assert.equal(segunda.pistas.length, primeira.pistas.length - segunda.tabela.jaMantidas);
  assert.ok(segunda.tabela.jaMantidas > 0);
});

test("a decisão mais nova vale", () => {
  const t = (de, para) => ({ coluna: "cidade", de, para });
  assert.deepEqual(juntarLembrancas({ trocas: [t("a", "b"), t("x", "y")], mantidos: [] }, { trocas: [t("b", "a")], mantidos: [] }).trocas, [t("x", "y"), t("b", "a")]);
  assert.deepEqual(juntarLembrancas({ trocas: [t("a", "b")], mantidos: [] }, { trocas: [], mantidos: [{ coluna: "cidade", valor: "a" }] }).trocas, []);
  assert.deepEqual(juntarLembrancas(NADA, NADA), NADA);
});

// ---------- somar ----------

test("a soma dos grupos e a soma dos dias dão o total da planilha", async () => {
  const { tabela, linhas } = await exemplo(), soma = colunaDaSoma(tabela), total = linhas.reduce((n, l) => n + l.v[soma.k], 0);
  for (const g of colunasDeGrupo(tabela)) assert.ok(Math.abs([...somarPor(linhas, g, soma).values()].reduce((a, b) => a + b) - total) < 0.01, g.nome);
  const tempo = somarNoTempo(linhas, tabela.colunas.find(c => c.tipo === "data"), soma);
  assert.equal(tempo.jeito, "dia");
  assert.ok(Math.abs(tempo.pontos.reduce((n, p) => n + p.v, 0) - total) < 0.01);
});

test("não oferece somar preço nem código", async () => {
  const { tabela } = await exemplo();
  assert.deepEqual(colunasDeSoma(tabela).map(c => c.nome), ["Quant.", "Total"]);
});

test("uma data perdida no futuro não espreme o gráfico", async () => {
  const linhas = Array.from({ length: 30 }, (_, i) => `${String(i + 1).padStart(2, "0")}/06/${i === 20 ? 2062 : 2026};Item ${i % 4};${i + 1}`);
  const { tabela } = await examinar("a.csv", csv(["Data;Item;Valor", ...linhas]));
  assert.equal(somarNoTempo(linhasProntas(tabela), tabela.colunas[0], tabela.colunas[2]).pontos.length, 30);
});

// ---------- comparar ----------

const produtos = (mudar = l => l) => csv(["Código;Produto;Saldo;Preço", ...mudar(Array.from({ length: 30 }, (_, i) => [`P${100 + i}`, ["Porca", "Broca", "Cabo", "Lixa", "Fita", "Prego"][i % 6] + ` ${3 + (i / 6 | 0)}mm`, i * 3 + 1, `${i + 2},50`])).map(l => l.join(";"))]);

test("acha pela coluna que não se repete, mesmo com as linhas em outra ordem", async () => {
  const a = await trabalhar("a.csv", produtos()), b = await trabalhar("b.csv", produtos(l => { l[4][2] = 99; l.splice(10, 1); l.push(["P900", "Peça nova", 5, "1,50"]); return l.reverse(); }));
  const r = comparar(a, b).linhas;
  assert.equal(r.chave, "Código");
  assert.deepEqual(r.diferentes.map(d => [d.nesta.n, d.celulas]), [[6, [{ coluna: "Saldo", nesta: "13", outra: "99" }]]]);
  assert.deepEqual([r.soNesta.map(l => l.s[0]), r.soNaOutra.map(l => l.s[0]), r.iguais], [["P110"], ["P900"], 28]);
});

test("sem coluna de código, junta as linhas quase iguais", async () => {
  const base = Array.from({ length: 40 }, (_, i) => [`${String(i % 28 + 1).padStart(2, "0")}/05/2026`, ["Norte", "Sul", "Leste"][i % 3], ["Poda", "Corte"][i % 2], i % 7 + 1]);
  const arq = linhas => csv(["Data;Zona;Serviço;Quantidade", ...linhas.map(l => l.join(";"))]), outra = base.map(l => [...l]);
  outra[7][3] = 50;
  const [a, b] = [await trabalhar("a.csv", arq(base), () => "aberta"), await trabalhar("b.csv", arq(outra), () => "aberta")], r = comparar(a, b).linhas;
  assert.equal(r.iguais, 39);
  assert.deepEqual(r.diferentes.map(d => d.celulas), [[{ coluna: "Quantidade", nesta: String(base[7][3]), outra: "50" }]]);
});

test("planilha comparada com ela mesma não tem diferença", async () => {
  const a = await exemplo(), b = await exemplo(), r = comparar(a, b).linhas;
  assert.deepEqual([r.diferentes.length, r.soNesta.length, r.soNaOutra.length], [0, 0, 0]);
});

test("colunas com o mesmo nome e códigos repetidos não confundem", async () => {
  const linhas = Array.from({ length: 40 }, (_, i) => `C${i === 9 ? 8 : i};Peça ${i % 5};${i + 1};${i * 2 + 7}`), arq = csv(["Código;Peça;Total;Total", ...linhas]);
  const a = await trabalhar("a.csv", arq, () => "aberta"), r = comparar(a, await trabalhar("b.csv", arq, () => "aberta")).linhas;
  assert.deepEqual([r.iguais, r.diferentes.length, r.soNesta.length, r.soNaOutra.length], [40, 0, 0, 0]);
});

test("meses diferentes viram totais, sem separar FORTALEZA de Fortaleza", async () => {
  const a = await exemplo(), b = await exemplo({ mes: 10 }), r = comparar(a, b), coluna = nome => r.pares.find(p => p[0].nome === nome);
  assert.equal(r.linhas, null);
  const totais = totaisLadoALado(a, b, coluna("Cidade"), coluna("Total"));
  assert.equal(new Set(totais.map(t => t.nome.toLowerCase())).size, totais.length);
  const soma = (t, lado) => Math.round(t.reduce((n, g) => n + g[lado], 0) * 100);
  assert.equal(soma(totais, "nesta"), Math.round(a.linhas.reduce((n, l) => n + l.v[coluna("Total")[0].k], 0) * 100));
});

test("sem nenhuma coluna em comum não compara", async () => {
  const a = await trabalhar("a.csv", produtos()), b = await trabalhar("b.csv", csv(["Nome;Idade", ...Array.from({ length: 12 }, (_, i) => `Fulano ${i};${20 + i}`)]));
  assert.equal(comparar(a, b), null);
});

test("nomes curtos dos arquivos", () => {
  assert.deepEqual(nomesCurtos("vendas-novembro.xlsx", "vendas-outubro.xlsx"), ["novembro", "outubro"]);
  assert.deepEqual(nomesCurtos("podas-fortaleza-maio-2023.csv", "podas-fortaleza-julho-2023.csv"), ["maio", "julho"]);
  assert.deepEqual(nomesCurtos("a.csv", "a.csv"), ["Nesta", "Na outra"]);
  assert.deepEqual(nomesCurtos("estoque.csv", "estoque-limpa.csv"), ["Nesta", "Na outra"]);
});

test("a comparação baixada abre de novo", async () => {
  const bytes = await criarXlsx("Totais", [["Cidade", "novembro", "outubro"], ...Array.from({ length: 9 }, (_, i) => [`Cidade ${"abcdefghi"[i]}`, i + 0.5, null])], [20, 10, 10]);
  const { tabela } = await examinar("c.xlsx", bytes);
  assert.equal(tabela.linhas.length, 9);
  assert.equal(tabela.linhas[2].c[1].v, 2.5);
});
