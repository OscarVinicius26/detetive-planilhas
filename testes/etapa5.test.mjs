// Planilhas difíceis, vários erros ao mesmo tempo e planilhas grandes.
import test from "node:test";
import assert from "node:assert/strict";
import { examinar, resumo, consertarTudo } from "./carregar.mjs";
import { fazerXlsx } from "./fazer-xlsx.mjs";
import { sorteador } from "./planilhas.mjs";
import { TODOS, ESTRAGOS_DIFICEIS } from "./planilhas-dificeis.mjs";
import { medir } from "./medir.mjs";

const csv = linhas => new TextEncoder().encode(linhas.join("\r\n"));
const achar = async (nome, bytes) => { const { tabela, pistas } = await examinar(nome, bytes); return resumo(tabela, pistas); };

for (const formato of ["xlsx", "br", "us"]) test(`acha os erros e não conserta errado (${formato})`, async () => {
  const { certas, acusadas, achou } = await medir(5, undefined, formato);
  assert.equal(certas, 70);
  assert.equal(acusadas, 0);
  for (const [nome, a] of Object.entries(achou)) assert.deepEqual([nome, a.achados, a.errados], [nome, a.feitos, 0]);
});

test("cinco erros na mesma planilha: nenhum conserto põe um valor errado", async () => {
  let consertos = 0;
  for (const [tipo, criar] of Object.entries(TODOS)) for (let n = 1; n <= 4; n++) {
    const s = sorteador(n + 900), t = criar(s), certa = t.map(l => [...l]), usadas = new Set();
    const nomes = Object.keys(ESTRAGOS_DIFICEIS).filter(e => !/repetid|não existe/.test(e));
    for (let vez = 0; usadas.size < 5 && vez < 60; vez++) {
      const l = s.entre(2, t.length - 2);
      if (usadas.has(l) || t[l].length < t[0].length || t[l][0] === null) continue;
      if (ESTRAGOS_DIFICEIS[s.um(nomes)](t, l, s) !== null) usadas.add(l);
    }
    const { tabela, pistas } = await examinar("a.xlsx", fazerXlsx({ D: t }));
    for (const p of pistas) for (const x of p.trocas) {
      const era = certa[tabela.linhas[x.l].n - 1][tabela.colunas[x.k].j];
      const certo = era instanceof Date ? Math.floor(x.v) === era.getTime() / 864e5 + 25569 : typeof era === "number" ? Math.abs(x.v - era) < 0.006 : x.para === era;
      assert.ok(certo, `${tipo} ${n}: ${p.tipo}, ${x.de} -> ${x.para}, era ${era}`);
      consertos++;
    }
  }
  assert.ok(consertos > 150, String(consertos));
});

test("um mês em cada coluna: o total errado e o mês com um zero a mais", async () => {
  const t = [["Setor", "Jan", "Fev", "Mar", "Abr", "Total"]];
  for (let i = 1; i <= 12; i++) { const v = [101.37 * i, 98.11 + i * 7, 120.5 + i, 77.77 * i].map(x => Math.round(x * 100) / 100); t.push([`Setor ${"ABCDEFGHIJKL"[i - 1]}`, ...v, Math.round(v.reduce((a, b) => a + b) * 100) / 100]); }
  assert.deepEqual(await achar("m.xlsx", fazerXlsx({ D: t })), []);
  const certo = t[4][5], mes = t[8][2];
  t[4][5] += 200; t[8][2] = Math.round(mes * 1000) / 100;
  const [p] = await achar("m.xlsx", fazerXlsx({ D: t }));
  assert.equal(p.tipo, "A conta não bate");
  assert.deepEqual(p.linhas, [5, 9]);
  const br = v => v.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
  assert.deepEqual(p.trocas.map(x => x.split(">")[1]), [br(certo), br(mes)]);
});

test("quando o erro pode estar na quantidade ou no total, só aponta", async () => {
  const linhas = ["Item;Quantidade;Preço;Total"];
  for (let i = 1; i <= 20; i++) linhas.push(`Item ${"ABCDEFGHIJKLMNOPQRST"[i - 1]};${i % 8 + 2};${i + 9},00;${(i % 8 + 2) * (i + 9)},00`);
  linhas[5] = "Item E;9;14,00;98,00"; // 7 × 14 = 98 e 9 × 14 = 126
  const [p] = await achar("q.csv", csv(linhas));
  assert.equal(p.conserto, null);
  assert.deepEqual(p.trocas, []);
  assert.deepEqual(p.prova, [["Linha 6", "9 × 14,00 = 126,00, e está 98,00"], ["Também fecharia com", "Quantidade 7"]]);
});

test("Carla Farias e Carlos Farias são duas pessoas", async () => {
  const linhas = ["Data;Paciente;Idade"];
  for (let i = 1; i <= 40; i++) linhas.push(`${String(i % 28 + 1).padStart(2, "0")}/08/2026;${i % 4 ? ["Carlos Farias", "Lucas Pinto", "Ana Rocha"][i % 3] : "Rui Teles"};${20 + i}`);
  linhas.push("30/08/2026;Carla Farias;33", "30/08/2026;Luís Pinto;41");
  assert.deepEqual((await achar("p.csv", csv(linhas))).filter(p => /digitação/.test(p.tipo)), []);
});

test("20 mil linhas com erros espalhados abrem, são consertadas e gravadas em poucos segundos", async () => {
  const linhas = ["Pedido;Data;Cliente;Produto;Quant.;Preço;Total"], s = sorteador(3);
  for (let i = 0; i < 20000; i++) {
    const p = s.ate(300), q = s.entre(1, 9), preco = (p % 90 + 1) * 1.35, data = new Date(Date.UTC(2024, 0, 1 + (i / 80 | 0))).toISOString().slice(0, 10).split("-").reverse().join("/"), br = v => v.toFixed(2).replace(".", ",");
    linhas.push([1000 + i, i % 97 ? data : data.replace("/", ""), `Cliente ${String.fromCharCode(65 + p % 26, 97 + s.ate(26), 97 + s.ate(26))}`, `Produto ${String.fromCharCode(97 + p % 26, 97 + (p / 26 | 0))}${i % 71 ? "" : " "}`, q, br(preco), br(q * preco + (i % 83 ? 0 : 7))].join(";"));
  }
  const comeco = performance.now();
  await consertarTudo("g.csv", csv(linhas));
  assert.ok(performance.now() - comeco < 12000, `${Math.round(performance.now() - comeco)} ms`); // folga grande: aqui o normal é menos de 2 segundos
});
