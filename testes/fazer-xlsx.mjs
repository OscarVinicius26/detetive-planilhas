// Monta um .xlsx com a mesma estrutura que o Excel grava, para testar a leitura.
// Célula: número, texto, Date (vira data), null (vazia) ou { formula, valor } / { erro } / { hora } / { porcento }.
import { deflateRawSync, crc32 } from "node:zlib";

const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const letra = n => (n >= 26 ? letra(Math.floor(n / 26) - 1) : "") + String.fromCharCode(65 + n % 26);

export function zipar(arquivos) {
  const partes = [], indice = [];
  let onde = 0;
  for (const [nome, texto] of Object.entries(arquivos)) {
    const n = Buffer.from(nome), cru = Buffer.from(texto), z = deflateRawSync(cru);
    const local = Buffer.alloc(30), central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(cru), 14); local.writeUInt32LE(z.length, 18); local.writeUInt32LE(cru.length, 22); local.writeUInt16LE(n.length, 26);
    central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); local.copy(central, 10, 8, 28);
    central.writeUInt16LE(n.length, 28); central.writeUInt32LE(onde, 42);
    partes.push(local, n, z); indice.push(central, n);
    onde += 30 + n.length + z.length;
  }
  const meio = Buffer.concat(indice), fim = Buffer.alloc(22), q = Object.keys(arquivos).length;
  fim.writeUInt32LE(0x06054b50); fim.writeUInt16LE(q, 8); fim.writeUInt16LE(q, 10); fim.writeUInt32LE(meio.length, 12); fim.writeUInt32LE(onde, 16);
  return new Uint8Array(Buffer.concat([...partes, meio, fim]));
}

export function fazerXlsx(abas) {
  const textos = [], onde = new Map();
  const indice = t => onde.get(t) ?? (onde.set(t, textos.push(t) - 1), textos.length - 1);
  const celula = (v, ref) => {
    if (v === null || v === undefined || v === "") return "";
    if (v instanceof Date) return `<c r="${ref}" s="1"><v>${v.getTime() / 864e5 + 25569}</v></c>`;
    if (typeof v === "number") return `<c r="${ref}"${Number.isInteger(v) ? "" : ' s="2"'}><v>${v}</v></c>`;
    if (typeof v === "string") return `<c r="${ref}" t="s"><v>${indice(v)}</v></c>`;
    if (v.erro) return `<c r="${ref}" t="e"><f>1/0</f><v>${v.erro}</v></c>`;
    if (v.hora !== undefined) return `<c r="${ref}" s="3"><v>${v.hora}</v></c>`;
    if (v.porcento !== undefined) return `<c r="${ref}" s="4"><v>${v.porcento}</v></c>`;
    return `<c r="${ref}" s="2">${v.formula ? `<f>${esc(v.formula)}</f>` : ""}<v>${v.valor}</v></c>`;
  };
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const arquivos = {}, nomes = Object.keys(abas);
  nomes.forEach((nome, k) => {
    const linhas = abas[nome].map((l, i) => l.length ? `<row r="${i + 1}" spans="1:${l.length}">${l.map((v, j) => celula(v, letra(j) + (i + 1))).join("")}</row>` : "").join("");
    arquivos[`xl/worksheets/sheet${k + 1}.xml`] = `${cab}<worksheet ${ns}><cols><col min="1" max="1" width="9"/></cols><sheetData>${linhas}</sheetData></worksheet>`;
  });
  return zipar({
    "[Content_Types].xml": `${cab}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${nomes.map((_, k) => `<Override PartName="/xl/worksheets/sheet${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`,
    "_rels/.rels": `${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${cab}<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nomes.map((n, k) => `<sheet name="${esc(n)}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${nomes.map((_, k) => `<Relationship Id="rId${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${k + 1}.xml"/>`).join("")}<Relationship Id="rId98" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    "xl/styles.xml": `${cab}<styleSheet ${ns}><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" xfId="0"/><xf numFmtId="14" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" xfId="0" applyNumberFormat="1"/><xf numFmtId="20" xfId="0"/><xf numFmtId="9" xfId="0"/></cellXfs></styleSheet>`,
    ...arquivos,
    "xl/sharedStrings.xml": `${cab}<sst ${ns} count="${textos.length}" uniqueCount="${textos.length}">${textos.map(t => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join("")}</sst>`,
  });
}
