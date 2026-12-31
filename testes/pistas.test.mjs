import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { chave, dataEscrita, examinar, investigar, juntarDecisoes, lerData, lerNumero, montarTabela, parecidos, planilhaDeExemplo, resumo } from "./carregar.mjs";
import { fazerXlsx } from "./fazer-xlsx.mjs";
import { medir } from "./medir.mjs";
import { sorteador, TIPOS } from "./planilhas.mjs";

const csv = (texto, codigo = "utf8") => new Uint8Array(Buffer.from(texto, codigo));
const achar = async (nome, bytes) => { const { tabela, pistas } = await examinar(nome, bytes); return resumo(tabela, pistas); };
const curto = pistas => pistas.map(p => `${p.tipo}: ${p.linhas.join()}`);

test("lê números escritos de vários jeitos", () => {
  const casos = { "1.299,00": 1299, "29.90": 29.9, "36,5O": 36.5, "R$ 7,50": 7.5, "R$7,50 un": 7.5, "-3": -3, "1 299,00": 1299, "12%": 0.12, "10 kg": 10, "l2": 12 };
  for (const [texto, v] of Object.entries(casos)) assert.equal(lerNumero(texto)?.v, v, texto);
  for (const texto of ["", "abc", "A4", "(85) 3101-0000", "10/12", "Rua 7", "12:30", "3mm x 4mm"]) assert.equal(lerNumero(texto), null, texto);
});

test("lê datas escritas de vários jeitos e percebe as que não existem", () => {
  for (const t of ["12/11/2026", "2026-11-12", "12.11.26", "12-11-2026", "12 nov 26", "12 de novembro de 2026", "11/12/2026 08:30", "2026-11-12T10:00:00"]) {
    const d = lerData(t);
    assert.equal(dataEscrita(d.v), t.startsWith("11/12") ? "11/12/2026" : "12/11/2026", t);
    assert.ok(d.existe);
  }
  assert.equal(lerData("11/25/2026").forma, "m/d/a");
  assert.equal(lerData("31/11/2026").existe, false);
  assert.equal(lerData("29/02/2027").existe, false);
  assert.equal(lerData("29/02/2028").existe, true);
  for (const t of ["12/2026", "45/45/2026", "12 xyz 2026", "10.5", "1.299,00", "192.168.0.1"]) assert.equal(lerData(t), null, t);
});

test("sabe separar erro de digitação de coisas diferentes", () => {
  const p = (a, b) => parecidos(chave(a), chave(b));
  for (const [a, b] of [["Fortaleza", "Fortalesa"], ["Mariana Souza", "Mariana Sousa"], ["Juazeiro do Norte", "Juazeiro od Norte"], ["Calculadora", "Calcualdora"], ["Papelaria Sol", "Papelria Sol"]]) assert.ok(p(a, b), `${a} / ${b}`);
  for (const [a, b] of [["Renato Lima", "Renata Lima"], ["Papel A4", "Papel A3"], ["Camisa P", "Camisa M"], ["Junho", "Julho"], ["Caneta", "Canetas"], ["Ana Lima", "Ana Rima"], ["Vendedor", "Vendedora"], ["Norte", "Morte"], ["Turma 10", "Turma 11"], ["Artigo XVIII", "Artigo XXVIII"]]) assert.ok(!p(a, b), `${a} / ${b}`);
});

test("acha todos os erros da planilha de exemplo", () => {
  const tabela = montarTabela(planilhaDeExemplo().abas[0]);
  assert.deepEqual(curto(resumo(tabela, investigar(tabela))), [
    "A conta não bate: 7,33", "Preço fora do normal: 11", "Linha repetida: 15,16", "Número que o Excel não soma: 28,40,53", "Data que não existe: 60",
    "Fortaleza escrito de 3 jeitos: 4,21,30,49", "Parece erro de digitação: 19", "Data em outro formato: 23,38,46", "Preço em branco: 36",
  ]);
});

test("o arquivo .xlsx do exemplo dá o mesmo resultado", { skip: !existsSync(new URL("../exemplos/vendas-novembro.xlsx", import.meta.url)) }, async () => {
  const tabela = montarTabela(planilhaDeExemplo().abas[0]);
  const doArquivo = await achar("v.xlsx", new Uint8Array(readFileSync(new URL("../exemplos/vendas-novembro.xlsx", import.meta.url))));
  assert.deepEqual(doArquivo, resumo(tabela, investigar(tabela)));
});

test("relatório com título em cima, linha em branco e total no fim", async () => {
  const linhas = [["Relatório de gastos"], ["Emitido em 30/11/2026"], [], ["Data", "Conta", "Valor"]];
  let soma = 0;
  for (let i = 1; i <= 20; i++) { linhas.push([new Date(Date.UTC(2026, 10, i)), ["Luz", "Água", "Aluguel"][i % 3], 10.5 * i]); soma += 10.5 * i; }
  assert.deepEqual(await achar("g.xlsx", fazerXlsx({ G: [...linhas, ["Total", null, soma]] })), []);
  assert.deepEqual(curto(await achar("g.xlsx", fazerXlsx({ G: [...linhas, ["Total", null, soma + 100]] }))), ["A soma do fim não bate: 25"]);
});

test("CSV salvo pelo Excel brasileiro, com R$ e acento antigo", async () => {
  const linhas = ["Mês;Serviço;Horas;Valor hora;Cobrança"];
  for (let i = 1; i <= 24; i++) linhas.push(`${["Janeiro", "Março", "Maio"][i % 3]};${["Manutenção", "Instalação"][i % 2]};${i};R$ ${i % 2 ? "80,00" : "95,50"};R$ ${(i * (i % 2 ? 80 : 95.5)).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`);
  assert.deepEqual(await achar("h.csv", csv(linhas.join("\r\n"), "latin1")), []);
  linhas[5] = linhas[5].replace("Manutenção", "manutencao").replace("Instalação", "instalacao");
  linhas[9] = linhas[9].replace(/;R\$ [\d.,]+$/, ";R$ 1.000,00");
  linhas[12] = linhas[12].replace("95,50", "95.50");
  const p = await achar("h.csv", csv(linhas.join("\r\n"), "latin1"));
  assert.deepEqual(curto(p), ["A conta não bate: 10", "Número que o Excel não soma: 13", "Instalação escrito de 2 jeitos: 6"]);
});

test("CSV americano, com ponto nos centavos, não é erro", async () => {
  const linhas = ["month,product,qty,price"];
  for (let i = 0; i < 24; i++) linhas.push(`${["Jan", "Feb"][i % 2]},${["Rice", "Milk", "Beans"][i % 3]},${i + 3},${["6.50", "5.80", "8.00"][i % 3]}`);
  assert.deepEqual(await achar("e.csv", csv(linhas.join("\n"))), []);
});

test("quantidade × preço − desconto", async () => {
  const t = [["Item", "Qtd", "Preço", "Desconto", "Total"]];
  for (let i = 1; i <= 30; i++) t.push([`Item ${i}`, i % 7 + 1, 10 + i, i % 4, (i % 7 + 1) * (10 + i) - i % 4]);
  assert.deepEqual(await achar("d.xlsx", fazerXlsx({ D: t })), []);
  t[8][4] += 5;
  const [p] = await achar("d.xlsx", fazerXlsx({ D: t }));
  assert.equal(p.tipo, "A conta não bate");
  assert.deepEqual(p.linhas, [9]);
  assert.equal(p.conserto, "Refazer a conta");
});

test("preço arredondado com quantidade grande não é conta errada", async () => {
  const linhas = ["Item;Quantidade;Preço;Total"];
  for (let i = 1; i <= 20; i++) {
    const total = 1000 * i + 0.31, q = i % 4 ? i : 41450 + i;
    linhas.push(`Item ${i};${q};${(total / q).toFixed(4).replace(".", ",")};${total.toFixed(2).replace(".", ",")}`);
  }
  assert.deepEqual(await achar("q.csv", csv(linhas.join("\n"))), []);
});

test("coluna inteira guardada como texto no Excel", async () => {
  const t = [["Produto", "Preço", "Entrega"]];
  for (let i = 1; i <= 15; i++) t.push([`Item ${i}`, `${i + 3},90`, `${String(i).padStart(2, "0")}/11/2026`]);
  assert.deepEqual((await achar("t.xlsx", fazerXlsx({ T: t }))).map(p => [p.tipo, p.trocas.length]), [["Preço guardado como texto", 15], ["Entrega guardada como texto", 15]]);
});

test("CPF, e-mail e telefone", async () => {
  const t = TIPOS.funcionarios(sorteador(3), 30);
  t[4][2] = "111.111.111-11";
  t[6][3] = "ana.lima@gmial.com";
  t[7][3] = "sem arroba";
  t[9][4] = "(85) 9123-4";
  const p = await achar("f.xlsx", fazerXlsx({ F: t }));
  assert.deepEqual(curto(p), ["CPF inválido: 5", "E-mail errado: 7", "E-mail errado: 8", "Telefone incompleto: 10"]);
  assert.deepEqual(p[1].trocas, ["ana.lima@gmial.com>ana.lima@gmail.com"]);
  assert.equal(p[2].conserto, null);
});

test("dia e mês trocados numa planilha em ordem", async () => {
  const t = [["Data", "Valor"]];
  for (let i = 1; i <= 25; i++) t.push([new Date(Date.UTC(2026, 10, i)), i * 3.5]);
  t[5][0] = new Date(Date.UTC(2026, 4, 11));
  const [p] = await achar("o.xlsx", fazerXlsx({ O: t }));
  assert.equal(p.tipo, "Dia e mês trocados");
  assert.deepEqual(p.trocas, ["11/05/2026>05/11/2026"]);
});

test("planilhas pequenas, sem título ou só de texto não quebram nem são acusadas", async () => {
  assert.deepEqual(await achar("a.csv", csv("a;b\n1;2")), []);
  assert.deepEqual(await achar("a.csv", csv("só uma coluna\num\ndois")), []);
  assert.deepEqual(await achar("a.csv", csv("1;2;3\n4;5;6\n7;8;9")), []);
  assert.deepEqual(await achar("a.csv", csv("Nome;Recado\nAna;Oi\nBia;Tchau\nCaio;Até")), []);
});

test("em planilhas sorteadas, acha quase tudo e quase nunca acusa à toa", async () => {
  const { certas, acusadas, achou } = await medir(12);
  assert.ok(acusadas <= certas * 0.03, `acusou ${acusadas} de ${certas}`);
  for (const [nome, a] of Object.entries(achou)) assert.ok(a.achados >= a.feitos * 0.85, `${nome}: ${a.achados} de ${a.feitos}`);
});

// ---------- deduzir o que a pessoa quis escrever ----------

const comDatas = trocas => csv(["Data;Serviço;Quantidade", ...Array.from({ length: 30 }, (_, i) =>
  `${trocas[i] ?? `${String(i + 1).padStart(2, "0")}/05/2023`};Serviço ${"abcdefghijklmnopqrstuvwxyzABCD"[i]}${i * 7};${i * 3 + 2}`)].join("\n"));
const paraOnde = async (errada, i) => {
  const { pistas } = await examinar("d.csv", comDatas({ [i]: errada }));
  return pistas.flatMap(p => p.trocas).map(t => t.para);
};

test("data mal digitada ganha o conserto certo", async () => {
  const casos = [["1505/2023", 14], ["15/052023", 14], ["15052023", 14], ["15//05/2023", 14], ["15/05/0203", 14], ["15/05/203", 14], ["15/05/20223", 14], ["15/O5/2023", 14], ["15|05|2023", 14], ["15/05/2032", 14], ["3005/2023", 29], ["35/05/2023", 14], ["l5/05/2023", 14]];
  for (const [errada, i] of casos) assert.deepEqual(await paraOnde(errada, i), [`${String(i + 1).padStart(2, "0")}/05/2023`], errada);
});

test("dia que não existe usa as datas vizinhas", async () => {
  const linhas = Array.from({ length: 28 }, (_, i) => `${i === 20 ? "31" : String(i + 1).padStart(2, "0")}/04/2023;Serviço ${i * 7};${i * 3 + 2}`);
  const { pistas } = await examinar("d.csv", csv(["Data;Serviço;Quantidade", ...linhas].join("\n")));
  assert.deepEqual(pistas.map(p => [p.tipo, p.trocas[0].para]), [["Data que não existe", "21/04/2023"]]);
});

test("quando não dá para saber a data, não inventa", async () => {
  for (const errada of ["conferir", "maio", "??/05/2023", "99999"]) {
    const { pistas } = await examinar("d.csv", comDatas({ 14: errada }));
    assert.equal(pistas.length, 1, errada);
    assert.equal(pistas[0].conserto, null, errada);
  }
});

test("número da descrição diferente do número da coluna", async () => {
  const linhas = Array.from({ length: 24 }, (_, i) => `Poda de ${String(i % 7 + 1).padStart(2, "0")} árvores na Rua ${i * 13 + 100};${i === 9 ? 21 : i % 7 + 1};SER ${i % 5 + 1}`);
  const { pistas, tabela } = await examinar("p.csv", csv(["Descrição;Poda;Regional", ...linhas].join("\n")));
  assert.deepEqual(pistas.map(p => p.tipo), ["Poda diferente do texto"]);
  assert.equal(tabela.linhas[pistas[0].marcas[0].l].n, 11);
});

test("na mesma célula, tirar o espaço não desfaz o conserto do nome", () => {
  const troca = (de, para) => ({ l: 3, k: 1, de, para, v: para });
  const nome = { pista: { tipo: "Parece erro de digitação" }, trocas: [troca("Fortalesa  ", "Fortaleza")] }, espaco = { pista: { tipo: "Espaço sobrando" }, trocas: [troca("Fortalesa  ", "Fortalesa")] };
  for (const ordem of [[nome, espaco], [espaco, nome]]) assert.equal(juntarDecisoes(ordem).novos.get("3,1").para, "Fortaleza");
});
