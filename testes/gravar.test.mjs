import { test } from "node:test";
import assert from "node:assert/strict";
import { arquivoDeExemplo, consertarTudo, investigar, juntarDecisoes, lerArquivo, montarTabela, mudarFormula, planilhaLimpa, trocasDoValor, valorEscrito } from "./carregar.mjs";
import { fazerXlsx, zipar } from "./fazer-xlsx.mjs";
import { ESTRAGOS, sorteador, TIPOS } from "./planilhas.mjs";

const csv = (texto, codigo = "utf8") => new Uint8Array(Buffer.from(texto, codigo));
const escrito = aba => aba.linhas.map(l => l.map(c => c.s));
const sobrou = aba => investigar(montarTabela(aba)).filter(p => p.conserto).map(p => p.tipo);
const abrir = async limpa => (await lerArquivo(limpa.nome, limpa.bytes));
const parte = async (limpa, nome) => (await abrir(limpa)).zip.abrir(nome);
const mudar = async (planilha, trocas, apagar = []) => { // trocas: [linha da tabela, coluna, texto escrito pela pessoa]
  const [aba] = planilha.abas, tabela = montarTabela(aba);
  investigar(tabela);
  const decisoes = trocas.map(([l, k, texto]) => ({ pista: { tipo: "teste" }, trocas: trocasDoValor(tabela, { l, k }, valorEscrito(tabela.colunas[k], texto)) }));
  return planilhaLimpa(planilha, [{ aba, tabela, ...juntarDecisoes([...decisoes, { pista: { tipo: "teste", apagar }, trocas: [] }]) }]);
};

test("a planilha de exemplo sai limpa", async () => {
  const { limpa, planilha } = await consertarTudo("vendas-novembro.xlsx", await arquivoDeExemplo());
  const [aba] = (await abrir(limpa)).abas;
  assert.equal(limpa.nome, "vendas-novembro-limpa.xlsx");
  assert.deepEqual(sobrou(aba), []);
  assert.equal(aba.linhas.length, planilha.abas[0].linhas.length - 1); // a venda repetida saiu e as de baixo subiram
  assert.deepEqual(aba.linhas[10].map(c => c.s).slice(4), ["Mochila escolar", "1", "129,90", "129,90"]);
  assert.deepEqual([aba.linhas[21][1].t, aba.linhas[21][1].s], ["d", "12/11/2026"]);
  assert.match(await parte(limpa, "xl/worksheets/sheet1.xml"), /<row r="60">(?!.*<row r="61">)/s);
});

test("em planilhas sorteadas, depois de consertar não sobra nada para consertar", async () => {
  for (const criar of Object.values(TIPOS)) for (const [nome, estragar] of Object.entries(ESTRAGOS)) for (let n = 1; n <= 4; n++) {
    const s = sorteador(n), t = criar(s);
    if (estragar(t, s.entre(2, t.length - 2), s) === null) continue;
    const { limpa } = await consertarTudo("a.xlsx", fazerXlsx({ Dados: t }));
    if (limpa) assert.deepEqual(sobrou((await abrir(limpa)).abas[0]), [], nome);
  }
});

test("copia fórmula para outra linha como o Excel faz", () => {
  assert.equal(mudarFormula("F2*G2", 1, 0), "F3*G3");
  assert.equal(mudarFormula('SUM($A$1:A2)+$B2*C$3&"A1"', 2, 1), 'SUM($A$1:B4)+$B4*D$3&"A1"');
  assert.equal(mudarFormula("LOG10(A1)+Plan1!A1+'Mês 1'!A1+SUM(C:C)+SUM(2:2)", 1, 0), "LOG10(A2)+Plan1!A2+'Mês 1'!A2+SUM(C:C)+SUM(3:3)");
});

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const comFormulas = (linhas, extra = {}) => zipar({
  "[Content_Types].xml": '<Types><Override PartName="/xl/workbook.xml" ContentType="a"/><Override PartName="/xl/calcChain.xml" ContentType="b"/></Types>',
  "xl/workbook.xml": `<workbook ${NS}><sheets><sheet name="A" sheetId="1" r:id="R1"/></sheets><definedNames><definedName name="x">A!$A$1</definedName></definedNames></workbook>`,
  "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="R1" Target="worksheets/a.xml"/><Relationship Id="R2" Target="calcChain.xml"/></Relationships>',
  "xl/styles.xml": `<styleSheet ${NS}><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="4" fillId="7"/><xf numFmtId="49" fillId="9" quotePrefix="1"/></cellXfs></styleSheet>`,
  "xl/calcChain.xml": "<calcChain/>", "xl/theme/theme1.xml": "<tema/>",
  "xl/worksheets/a.xml": `<worksheet ${NS}><sheetData>${linhas}</sheetData><pageMargins left="1"/></worksheet>`, ...extra,
});
const texto = (ref, t) => `<c r="${ref}" t="inlineStr"><is><t>${t}</t></is></c>`;
const vendas = Array.from({ length: 12 }, (_, i) => {
  const r = i + 2, q = i % 5 + 2, p = [10, 20.5, 7.25][i % 3];
  return `<row r="${r}">${texto("A" + r, ["Lápis", "Caderno", "Cola"][i % 3])}<c r="B${r}"><v>${q}</v></c>${r === 5 ? texto("C5", "1O,00").replace("<c ", '<c s="2" ') : `<c r="C${r}" s="1"><v>${p}</v></c>`}<c r="D${r}" s="1"${r === 5 ? ' t="e"' : ""}><f t="shared" ${r === 2 ? 'ref="D2:D13" si="0">B2*C2</f>' : 'si="0"/>'}<v>${r === 5 ? "#VALUE!" : q * p}</v></c></row>`;
}).join("");
const titulos = `<row r="1">${["Produto", "Quant.", "Preço", "Total"].map((t, i) => texto("ABCD"[i] + 1, t)).join("")}</row>`;
const total = '<row r="14"><c r="A14" t="inlineStr"><is><t>Total</t></is></c><c r="D14" s="1"><f>SUM(D2:D13)</f><v>1</v></c></row>';

test("muda o preço, mantém as fórmulas e pede para o Excel refazer as contas", async () => {
  const planilha = await lerArquivo("v.xlsx", comFormulas(titulos + vendas + total));
  const limpa = await mudar(planilha, [[0, 2, "12,50"], [3, 2, "10"]]);
  const xml = await parte(limpa, "xl/worksheets/a.xml"), livro = await parte(limpa, "xl/workbook.xml");
  assert.match(xml, /<c r="C2" s="1"><v>12.5<\/v><\/c><c r="D2" s="1"><f t="shared" ref="D2:D13" si="0">B2\*C2<\/f><v>25<\/v><\/c>/);
  assert.match(xml, /<c r="C5" s="3"><v>10<\/v><\/c>/);
  assert.match(await parte(limpa, "xl/styles.xml"), /count="4".*<xf numFmtId="4" applyNumberFormat="1" fillId="9"\/><\/cellXfs>/); // mesma cor, formato de número
  assert.match(xml, /<f>SUM\(D2:D13\)<\/f>/);
  assert.match(livro, /<\/definedNames><calcPr fullCalcOnLoad="1"\/>/);
  assert.equal(await parte(limpa, "xl/calcChain.xml"), null);
  assert.doesNotMatch(await parte(limpa, "[Content_Types].xml") + await parte(limpa, "xl/_rels/workbook.xml.rels"), /calcChain/);
  assert.equal(await parte(limpa, "xl/theme/theme1.xml"), "<tema/>");
});

test("trocar a fórmula que serve de molde não estraga as outras", async () => {
  const planilha = await lerArquivo("v.xlsx", comFormulas(titulos + vendas + total));
  const xml = await parte(await mudar(planilha, [[0, 3, "99"]]), "xl/worksheets/a.xml");
  assert.match(xml, /<c r="D2" s="1"><v>99<\/v><\/c>/);
  assert.match(xml, /<c r="D3" s="1"><f>B3\*C3<\/f>/);
  assert.match(xml, /<c r="D13" s="1"><f>B13\*C13<\/f>/);
  assert.doesNotMatch(xml, /shared/);
});

test("com fórmulas, a linha apagada fica em branco e as de baixo não saem do lugar", async () => {
  const planilha = await lerArquivo("v.xlsx", comFormulas(titulos + vendas + total));
  const limpa = await mudar(planilha, [], [0]);
  const [aba] = (await abrir(limpa)).abas;
  assert.deepEqual(limpa.emBranco, [2]);
  assert.equal(aba.linhas[1].filter(c => c.t).length, 0);
  assert.equal(aba.linhas[2][0].s, "Caderno");
  assert.match(await parte(limpa, "xl/worksheets/a.xml"), /<c r="D3" s="1"><f>B3\*C3<\/f>/);
});

test("preenche célula que nem existia, com data de 1904, prefixo e sem endereço", async () => {
  const linha = (a, b) => `<x:row>${a}${b}</x:row>`, t = s => `<x:c t="inlineStr"><x:is><x:t>${s}</x:t></x:is></x:c>`, d = v => `<x:c s="1"><x:v>${v}</x:v></x:c>`;
  const zip = comFormulas("", {
    "xl/workbook.xml": '<x:workbook><x:workbookPr date1904="1"/><x:sheets><x:sheet name="A" sheetId="1" r:id="R1"/></x:sheets></x:workbook>',
    "xl/styles.xml": '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
    "xl/worksheets/a.xml": `<x:worksheet><x:sheetData>${linha(t("Nome"), t("Dia"))}${linha(t("Ana"), d(44894))}${linha(t("Bia"), "")}${linha(t("Caio"), d(44896))}${linha(t("Davi"), d(44897))}</x:sheetData></x:worksheet>`,
  });
  const limpa = await mudar(await lerArquivo("a.xlsx", zip), [[1, 1, "1/12/2026"], [0, 0, "Ana & <Lia>"]]);
  assert.deepEqual(escrito((await abrir(limpa)).abas[0]).slice(1, 4), [["Ana & <Lia>", "30/11/2026"], ["Bia", "01/12/2026"], ["Caio", "02/12/2026"]]);
  assert.match(await parte(limpa, "xl/worksheets/a.xml"), /<x:c r="B3" s="1"><x:v>44895<\/x:v><\/x:c>/);
});

test("CSV muda só o campo certo e mantém separador, aspas, acento e fim de linha", async () => {
  const linhas = ['Nome;"Preço";Obs', 'Ana;"1,50";x', "José;2,00", '"Silva; Bia";3,00;"diz ""oi"""', "Caio;4,00;y", "Lia;5,00;z"];
  const original = linhas.join("\r\n") + "\r\n", planilha = await lerArquivo("a.csv", csv(original, "latin1"));
  const limpa = await mudar(planilha, [[0, 1, "7"], [1, 2, "a;b"]], [4]);
  assert.equal(limpa.nome, "a-limpa.csv");
  assert.equal(Buffer.from(limpa.bytes).toString("latin1"), ['Nome;"Preço";Obs', 'Ana;"7,00";x', 'José;2,00;"a;b"', linhas[3], linhas[4], ""].join("\r\n"));
  assert.deepEqual((await mudar(planilha, [])).bytes, csv(original, "latin1"));
  const comAviso = await mudar(planilha, [[0, 0, "Ana 😀"]]); // esta letra não existe no código antigo
  assert.ok(Buffer.from(comAviso.bytes).toString("utf8").startsWith('\ufeffNome;"Preço";Obs\r\nAna 😀;'));
});

test("CSV em UTF-16 e com sep= volta igual", async () => {
  for (const bytes of [csv("\ufeffa;b\n1;ação\n2;c", "utf16le"), csv("\ufeffsep=|\r\na|b\r\n1|ação\r\n2|c")]) {
    const planilha = await lerArquivo("a.csv", bytes);
    assert.deepEqual((await mudar(planilha, [])).bytes, bytes);
    const limpa = await mudar(planilha, [[0, 1, "não"]]);
    assert.deepEqual(escrito((await abrir(limpa)).abas[0]), [["a", "b"], ["1", "não"], ["2", "c"]]);
  }
});

test("entende o valor que a pessoa escreve", () => {
  const preco = { tipo: "numero", forma: "br", casas: 2, milhar: true }, data = { tipo: "data", forma: "nativo" };
  assert.deepEqual(valorEscrito(preco, " 1299,9 "), { v: 1299.9, para: "1.299,90" });
  assert.deepEqual(valorEscrito({ ...preco, casas: 0, porcento: true }, "15"), { v: 0.15, para: "15%" });
  assert.equal(valorEscrito(preco, "caro").erro, "Isto não é um número");
  assert.equal(valorEscrito(data, "5/1/27").para, "05/01/2027");
  assert.equal(valorEscrito(data, "31/11/2026").erro, "Esta data não existe");
  assert.equal(valorEscrito({ tipo: "texto" }, "  ").erro, "Escreva o valor certo");
});
