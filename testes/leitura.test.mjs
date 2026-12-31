import { test } from "node:test";
import assert from "node:assert/strict";
import { lerArquivo as ler } from "./carregar.mjs";
import { fazerXlsx, zipar } from "./fazer-xlsx.mjs";

const dia = (a, m, d) => new Date(Date.UTC(a, m - 1, d));
const texto = t => new TextEncoder().encode(t);
const escrito = linhas => linhas.map(l => l.map(c => c.s));

test("lê números, datas, texto, fórmula, hora, porcentagem e erro de um .xlsx", async () => {
  const { abas } = await ler("a.xlsx", fazerXlsx({ Vendas: [
    ["Data", "Produto", "Total"], [],
    [dia(2026, 11, 30), "Lápis & <cor>", 1299.9, { formula: "A1*2", valor: 5.5 }, { hora: 0.5625 }, { porcento: 0.12 }, { erro: "#DIV/0!" }],
    [null, "  dois  espaços ", 7],
  ] }));
  assert.equal(abas[0].nome, "Vendas");
  assert.deepEqual(escrito(abas[0].linhas), [
    ["Data", "Produto", "Total"], [],
    ["30/11/2026", "Lápis & <cor>", "1.299,90", "5,50", "13:30", "12%", "#DIV/0!"],
    ["", "  dois  espaços ", "7"],
  ]);
  assert.deepEqual(abas[0].linhas[2].map(c => c.t), ["d", "s", "n", "n", "s", "n", "e"]);
});

test("lê XML com prefixo, sem referência de célula e com texto colorido", async () => {
  const { abas } = await ler("a.xlsx", zipar({
    "xl/workbook.xml": '<x:workbook><x:workbookPr date1904="1"/><x:sheets><x:sheet name="Aba" sheetId="1" r:id="R1"/><x:sheet name="Escondida" sheetId="2" state="hidden" r:id="R2"/></x:sheets></x:workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Target="/xl/worksheets/a.xml" Id="R1"/></Relationships>',
    "xl/styles.xml": '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="[$-416]d&quot; de &quot;mmmm;@"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/></cellXfs></styleSheet>',
    "xl/worksheets/a.xml": '<x:worksheet><x:sheetData><x:row><x:c t="inlineStr"><x:is><x:r><x:t>Pa</x:t></x:r><x:r><x:t>pel</x:t></x:r></x:is></x:c><x:c s="1"><x:v>44894</x:v></x:c><x:c/><x:c t="b"><x:v>1</x:v></x:c></x:row></x:sheetData></x:worksheet>',
  }));
  assert.equal(abas.length, 1);
  assert.deepEqual(escrito(abas[0].linhas), [["Papel", "30/11/2026", "", "Verdadeiro"]]);
});

test("lê CSV com ponto e vírgula, vírgula, aspas e acento antigo do Windows", async () => {
  const um = async b => escrito((await ler("a.csv", b)).abas[0].linhas);
  assert.deepEqual(await um(texto('\ufeffNome;Valor\r\n"Silva; Ana";1,50\r\n"diz ""oi""";2\r\n')), [["Nome", "Valor"], ["Silva; Ana", "1,50"], ['diz "oi"', "2"]]);
  assert.deepEqual(await um(texto("mes,preco\nJaneiro,6.50\nMarço,8.00")), [["mes", "preco"], ["Janeiro", "6.50"], ["Março", "8.00"]]);
  assert.deepEqual(await um(new Uint8Array(Buffer.from("Preço;Mês\r\n1;Março", "latin1"))), [["Preço", "Mês"], ["1", "Março"]]);
  assert.deepEqual(await um(texto("sep=|\na|b\n1|2")), [["a", "b"], ["1", "2"]]);
});

test("explica em português quando não dá para abrir", async () => {
  await assert.rejects(ler("a", new Uint8Array()), /vazio/);
  await assert.rejects(ler("a.xls", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1])), /antigo ou tem senha/);
  await assert.rejects(ler("a.xlsx", texto("PK só isso")), /incompleto/);
  await assert.rejects(ler("a.docx", zipar({ "word/document.xml": "<a/>" })), /não é uma planilha/);
  await assert.rejects(ler("a.csv", texto(";;\n;;")), /nenhum dado/);
});
