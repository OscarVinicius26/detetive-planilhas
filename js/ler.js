// Abre planilhas (.xlsx e .csv) sem biblioteca nenhuma e sem mandar nada para fora.
//
// Cada célula vira { t, v, s }:
//   t  tipo guardado no arquivo: "n" número, "d" data, "s" texto, "b" verdadeiro/falso, "e" erro, "" vazia
//   v  valor (datas são o número de dias que o Excel usa, contando desde 1900)
//   s  o que aparece escrito na tela
//   f  verdadeiro quando o valor vem de uma fórmula

const VAZIA = Object.freeze({ t: "", v: "", s: "" });

class ErroDeLeitura extends Error {}

const doisDigitos = n => String(n).padStart(2, "0");

function dataEscrita(dias) {
  const d = new Date(Math.round((dias - 25569) * 86400) * 1000);
  const dia = `${doisDigitos(d.getUTCDate())}/${doisDigitos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return dias % 1 ? `${dia} ${horaEscrita(dias % 1)}` : dia;
}

function horaEscrita(fracao) {
  const minutos = Math.round(fracao * 1440);
  return `${doisDigitos(Math.floor(minutos / 60))}:${doisDigitos(minutos % 60)}`;
}

const diasDaData = (ano, mes, dia) => Date.UTC(ano, mes - 1, dia) / 864e5 + 25569;

const formatadores = new Map(); // criar um formatador é lento, então cada tipo é criado uma vez só
function numeroEscrito(v, casas, milhar = true) {
  const id = `${casas} ${milhar}`;
  if (!formatadores.has(id))
    formatadores.set(id, new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas ?? 0, maximumFractionDigits: casas ?? 10, useGrouping: milhar }));
  return formatadores.get(id).format(v);
}

// ---------- escolher o leitor certo ----------

async function lerArquivo(nome, bytes) {
  const comeca = (...b) => b.every((x, i) => bytes[i] === x);
  if (!bytes.length) throw new ErroDeLeitura("O arquivo está vazio.");
  if (comeca(0xd0, 0xcf, 0x11, 0xe0))
    throw new ErroDeLeitura("Este Excel é antigo ou tem senha. Abra nele, tire a senha e salve como .xlsx.");
  const lido = comeca(0x50, 0x4b) ? await lerXlsx(bytes) : lerCsv(bytes);
  const cheias = lido.abas.filter(a => a.linhas.some(l => l.some(c => c?.t)));
  if (!cheias.length) throw new ErroDeLeitura("Não achei nenhum dado nesta planilha.");
  return { ...lido, arquivo: nome, abas: cheias };
}

// ---------- CSV ----------

function decodificar(bytes) {
  const ler = (codigo, fatal) => ({ codigo, tudo: new TextDecoder(codigo, { fatal, ignoreBOM: true }).decode(bytes) });
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return ler("utf-16le");
  try {
    return ler("utf-8", true);
  } catch {
    return ler("windows-1252"); // o CSV que o Excel brasileiro costuma salvar
  }
}

function acharSeparador(texto) {
  const comeco = texto.slice(0, 20000);
  let melhor = ";", nota = 0;
  for (const s of [";", ",", "\t", "|"]) {
    const larguras = separar(comeco, s).slice(0, 30).map(l => l.length).filter(n => n > 1);
    if (!larguras.length) continue;
    const vezes = {};
    for (const n of larguras) vezes[n] = (vezes[n] || 0) + 1;
    const [largura, quantas] = Object.entries(vezes).sort((a, b) => b[1] - a[1])[0];
    const pontos = quantas * 10 + Number(largura);
    if (pontos > nota) [melhor, nota] = [s, pontos];
  }
  return melhor;
}

// Onde começa e termina cada campo: [[inicio, fim], ...] para cada linha
function trechos(texto, separador) {
  const linhas = [];
  let linha = [], inicio = 0, aspas = false;
  const semRetorno = fim => fim > inicio && texto[fim - 1] === "\r" ? fim - 1 : fim;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === '"') { if (texto[i + 1] === '"') i++; else aspas = false; } }
    else if (c === '"' && i === inicio) aspas = true;
    else if (c === separador) { linha.push([inicio, i]); inicio = i + 1; }
    else if (c === "\n") {
      linha.push([inicio, semRetorno(i)]);
      linhas.push(linha);
      linha = []; inicio = i + 1;
    }
  }
  if (inicio < texto.length || linha.length) { linha.push([inicio, semRetorno(texto.length)]); linhas.push(linha); }
  return linhas;
}

const semAspas = campo => {
  if (campo[0] !== '"') return campo;
  const fim = campo.match(/^"((?:[^"]|"")*)"?/);
  return fim[1].replace(/""/g, '"') + campo.slice(fim[0].length);
};
const separar = (texto, separador) => trechos(texto, separador).map(l => l.map(([a, b]) => semAspas(texto.slice(a, b))));

function lerCsv(bytes) {
  const { codigo, tudo } = decodificar(bytes);
  if (tudo.includes("\0")) throw new ErroDeLeitura("Este arquivo não é uma planilha.");
  const [comeco, , escolhido] = tudo.match(/^\ufeff?(sep=(.)\r?\n)?/i);
  const texto = tudo.slice(comeco.length), separador = escolhido || acharSeparador(texto);
  const linhas = separar(texto, separador).map(l => l.map(s => !s.trim() ? VAZIA : { t: "s", v: s, s }));
  return { abas: [{ nome: "", linhas, tudoTexto: true }], csv: { texto, comeco, codigo, separador } };
}

// ---------- XLSX: um zip com arquivos XML dentro ----------

function abrirZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fim = bytes.length - 22;
  while (fim >= 0 && v.getUint32(fim, true) !== 0x06054b50) fim--;
  if (fim < 0) throw new ErroDeLeitura("O arquivo está incompleto ou estragado.");
  const entradas = new Map();
  let p = v.getUint32(fim + 16, true);
  for (let n = v.getUint16(fim + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new ErroDeLeitura("O arquivo está incompleto ou estragado.");
    const tamNome = v.getUint16(p + 28, true);
    const nome = bytes.subarray(p + 46, p + 46 + tamNome);
    entradas.set(new TextDecoder().decode(nome).replace(/\\/g, "/").toLowerCase(), {
      nome, sinais: v.getUint16(p + 8, true), metodo: v.getUint16(p + 10, true), quando: v.getUint32(p + 12, true), crc: v.getUint32(p + 16, true),
      tamanho: v.getUint32(p + 20, true), inteiro: v.getUint32(p + 24, true), inicio: v.getUint32(p + 42, true),
    });
    p += 46 + tamNome + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const cru = e => {
    const dados = e.inicio + 30 + v.getUint16(e.inicio + 26, true) + v.getUint16(e.inicio + 28, true);
    return bytes.subarray(dados, dados + e.tamanho);
  };
  const abrir = async nome => {
    const e = entradas.get(nome.toLowerCase());
    if (!e) return null;
    const pedaco = cru(e);
    if (e.metodo === 0) return new TextDecoder().decode(pedaco);
    return new Response(new Blob([pedaco]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  };
  return { entradas, cru, abrir, nomes: () => [...entradas.keys()] };
}

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const semCodigo = t => t
  .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (tudo, hexa, dec, nome) =>
    hexa ? String.fromCodePoint(parseInt(hexa, 16)) : dec ? String.fromCodePoint(+dec) : ENTIDADES[nome] ?? tudo)
  .replace(/_x([\da-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

// Acha cada <nome ...>dentro</nome>, com ou sem prefixo (alguns programas gravam <x:row>)
const marcas = (xml, nome) =>
  xml.matchAll(new RegExp(`<(?:\\w+:)?${nome}(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${nome}>)`, "g"));
const atributo = (texto, nome) => {
  const m = texto.match(new RegExp(`(?:^|\\s)(?:\\w+:)?${nome}="([^"]*)"`));
  return m ? semCodigo(m[1]) : null;
};
const textoDe = xml => {
  let t = "";
  for (const m of marcas(xml.replace(/<(?:\w+:)?rPh[\s>][\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t")) t += m[2] || "";
  return semCodigo(t);
};

// O Excel guarda datas como números comuns; só o formato da célula diz que aquilo é uma data.
function lerFormato(id, codigo) {
  if ((id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return { data: true };
  if ((id >= 18 && id <= 21) || (id >= 45 && id <= 47)) return { hora: true };
  const fixos = { 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 39: "#,##0.00", 40: "#,##0.00", 44: "#,##0.00" };
  const limpo = (codigo ?? fixos[id] ?? "").replace(/"[^"]*"|\\.|\[[^\]]*\]|_./g, "").split(";")[0];
  if (/[dy]/i.test(limpo)) return { data: true };
  if (/[hs]/i.test(limpo)) return { hora: true };
  if (!/[0#]/.test(limpo)) return {};
  return { casas: (limpo.match(/\.([0#]+)/)?.[1] || "").length, milhar: limpo.includes(","), porcento: limpo.includes("%") };
}

function lerEstilos(xml) {
  if (!xml) return [];
  const codigos = {};
  for (const m of marcas(xml, "numFmt")) codigos[atributo(m[1], "numFmtId")] = atributo(m[1], "formatCode");
  const lista = [...marcas(xml, "cellXfs")][0]?.[2] || "";
  return [...marcas(lista, "xf")].map(m => {
    const id = Number(atributo(m[1], "numFmtId") || 0);
    return lerFormato(id, codigos[id]);
  });
}

function numeroDaColuna(ref) {
  let n = 0;
  for (let i = 0; i < ref.length; i++) {
    const c = ref.charCodeAt(i);
    if (c < 65 || c > 90) break;
    n = n * 26 + c - 64;
  }
  return n - 1;
}

function lerCelula(atributos, dentro, textos, estilos, desde1904) {
  const tipo = atributo(atributos, "t") || "n";
  if (tipo === "inlineStr") { const s = textoDe(dentro); return s ? { t: "s", v: s, s } : VAZIA; }
  const bruto = dentro.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
  if (bruto === undefined || bruto === "") return VAZIA;
  if (tipo === "s") { const s = textos[+bruto] ?? ""; return s.trim() ? { t: "s", v: s, s } : VAZIA; }
  if (tipo === "str") { const s = semCodigo(bruto); return s ? { t: "s", v: s, s } : VAZIA; }
  if (tipo === "e") return { t: "e", v: bruto, s: semCodigo(bruto) };
  if (tipo === "b") return { t: "b", v: bruto === "1", s: bruto === "1" ? "Verdadeiro" : "Falso" };
  if (tipo === "d") { const v = Date.parse(bruto + (/T/.test(bruto) ? "Z" : "")) / 864e5 + 25569; return { t: "d", v, s: dataEscrita(v) }; }
  let v = Number(bruto);
  if (!Number.isFinite(v)) return { t: "s", v: bruto, s: bruto };
  const f = estilos[Number(atributo(atributos, "s") || 0)] || {};
  if (f.data && v >= 0 && v < 2958466) { if (desde1904) v += 1462; return { t: "d", v, s: dataEscrita(v) }; }
  if (f.hora) return { t: "s", v: horaEscrita(v % 1), s: horaEscrita(v % 1), hora: true };
  if (f.porcento) return { t: "n", v, s: numeroEscrito(v * 100, f.casas) + "%" };
  return { t: "n", v, s: numeroEscrito(v, f.casas, f.milhar || false) };
}

function lerAba(xml, textos, estilos, desde1904) {
  const linhas = [];
  let ultima = -1;
  for (const [, atributos, dentro] of marcas(xml, "row")) {
    const r = Number(atributo(atributos, "r")) - 1;
    const i = r >= 0 ? r : ultima + 1;
    ultima = i;
    if (!dentro) continue;
    const linha = [];
    let coluna = -1;
    for (const [, a, d] of marcas(dentro, "c")) {
      const ref = atributo(a, "r");
      coluna = ref ? numeroDaColuna(ref) : coluna + 1;
      if (!d) continue;
      linha[coluna] = lerCelula(a, d, textos, estilos, desde1904);
      if (linha[coluna].t && /<(?:\w+:)?f[\s>/]/.test(d)) linha[coluna].f = true; // o valor vem de uma fórmula
    }
    linhas[i] = Array.from(linha, c => c || VAZIA);
  }
  return Array.from(linhas, l => l || []);
}

async function lerXlsx(bytes) {
  const zip = abrirZip(bytes), { abrir } = zip;
  const livro = await abrir("xl/workbook.xml");
  if (!livro) throw new ErroDeLeitura("Este arquivo não é uma planilha do Excel.");
  const caminhos = {};
  for (const m of marcas(await abrir("xl/_rels/workbook.xml.rels") || "", "Relationship"))
    caminhos[atributo(m[1], "Id")] = atributo(m[1], "Target");
  const xmlTextos = await abrir("xl/sharedStrings.xml");
  const textos = xmlTextos ? Array.from(marcas(xmlTextos, "si"), m => textoDe(m[2] || "")) : [];
  const estilos = lerEstilos(await abrir("xl/styles.xml"));
  const desde1904 = /date1904="(1|true)"/.test(livro);
  const abas = [];
  for (const m of marcas(livro, "sheet")) {
    if (/hidden/i.test(atributo(m[1], "state") || "")) continue;
    const alvo = caminhos[m[1].match(/\w+:id="([^"]+)"/)?.[1]] || "";
    const caminho = alvo.startsWith("/") ? alvo.slice(1) : "xl/" + alvo, xml = await abrir(caminho);
    if (xml) abas.push({ caminho, nome: atributo(m[1], "name"), linhas: lerAba(xml, textos, estilos, desde1904), tudoTexto: false });
  }
  return { abas, zip, desde1904 };
}
