// Grava a planilha consertada. O arquivo original é copiado como está e só as células consertadas mudam:
// cores, larguras, fórmulas, gráficos e as outras abas continuam iguais.
//
// mudancas: [{ aba, tabela, novos: Map("l,k" -> troca), apagadas: Set(l) }], uma para cada aba mexida

async function planilhaLimpa(planilha, mudancas) {
  const [, nome, fim] = planilha.arquivo.match(/^(.*?)(\.\w+)?$/s);
  const pronta = planilha.zip ? await gravarXlsx(planilha, mudancas) : { bytes: gravarCsv(planilha.csv, mudancas[0]), emBranco: [] };
  return { nome: `${nome}-limpa${fim || (planilha.zip ? ".xlsx" : ".csv")}`, ...pronta };
}

// ---------- CSV ----------

function gravarCsv({ texto, comeco, codigo, separador }, { tabela, novos, apagadas }) {
  const linhas = trechos(texto, separador), pedacos = [];
  const porLinha = new Map();
  for (const t of novos.values()) porLinha.set(t.l, [...(porLinha.get(t.l) || []), t]);
  let onde = 0;
  const ate = (fim, novo = "") => { pedacos.push(texto.slice(onde, fim), novo); };
  for (const { pos, n } of tabela.linhas) {
    const campos = linhas[n - 1], depois = linhas[n]?.[0][0] ?? texto.length;
    if (apagadas.has(pos)) { ate(campos[0][0]); onde = depois; continue; }
    const trocas = (porLinha.get(pos) || []).map(t => [tabela.colunas[t.k].j, t.para]).sort((a, b) => a[0] - b[0]);
    let faltando = campos.length;
    for (const [j, para] of trocas) {
      const aspas = para.includes(separador) || /["\r\n]/.test(para) || (campos[j] && texto[campos[j][0]] === '"');
      const novo = aspas ? `"${para.replace(/"/g, '""')}"` : para;
      if (campos[j]) { ate(campos[j][0], novo); onde = campos[j][1]; continue; }
      const fim = campos.at(-1)[1]; // a linha terminava antes desta coluna
      ate(fim, separador.repeat(j - faltando + 1) + novo);
      onde = fim; faltando = j + 1;
    }
  }
  ate(texto.length);
  return codificar(comeco + pedacos.join(""), codigo);
}

function codificar(texto, codigo) {
  if (codigo === "utf-16le") {
    const b = new Uint8Array(texto.length * 2);
    for (let i = 0; i < texto.length; i++) { const c = texto.charCodeAt(i); b[i * 2] = c; b[i * 2 + 1] = c >> 8; }
    return b;
  }
  if (codigo === "windows-1252") {
    const byte = new Map([...new TextDecoder("windows-1252").decode(Uint8Array.from({ length: 256 }, (_, i) => i))].map((letra, i) => [letra, i]));
    if ([...texto].every(letra => byte.has(letra))) return Uint8Array.from(texto, letra => byte.get(letra));
    texto = "\ufeff" + texto; // alguma letra não existe no código antigo: passa para o novo, com o aviso que o Excel entende
  }
  return new TextEncoder().encode(texto);
}

// ---------- XLSX ----------

const emCodigo = t => t.replace(/_x[\da-f]{4}_/gi, m => "_x005F" + m).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/[\x00-\x08\x0b-\x1f\ufffe\uffff]/g, c => `_x${c.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase()}_`);
const LINHAS = /<((?:\w+:)?)row(?=[\s/>])([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g;
const CELULAS = /<((?:\w+:)?)c(?=[\s/>])([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
const FORMULA = /<(?:\w+:)?f(?:\s([^>]*?))?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?f>)/;
const TEM_FORMULA = /<(?:\w+:)?f[\s>/]/;
const SEM_CELULAS = /<(?:\w+:)?sheetData[\s>][\s\S]*<\/(?:\w+:)?sheetData>/;
// Só é seguro subir as linhas de baixo quando nada mais na aba aponta para elas.
const NAO_APONTAM = new Set("worksheet sheetPr tabColor outlinePr pageSetUpPr dimension sheetViews sheetView pane selection sheetFormatPr cols col mergeCells mergeCell pageMargins pageSetup headerFooter oddHeader oddFooter evenHeader evenFooter printOptions phoneticPr".split(" "));

async function gravarXlsx({ zip, desde1904 }, mudancas) {
  const novos = new Map(), emBranco = [];
  const estilos = criarEstilos(await zip.abrir("xl/styles.xml"));
  const livro = await zip.abrir("xl/workbook.xml");
  let temFormula = false;
  for (const nome of zip.nomes()) if (/^xl\/worksheets\/[^/]+\.xml$/.test(nome) && TEM_FORMULA.test(await zip.abrir(nome))) { temFormula = true; break; }
  const apontada = temFormula || /<(?:\w+:)?definedName[\s>]/.test(livro);

  for (const m of mudancas) {
    const xml = await zip.abrir(m.aba.caminho);
    const apagar = new Set([...m.apagadas].map(l => m.tabela.linhas[l].n));
    const fora = xml.replace(SEM_CELULAS, "");
    const primeira = [...apagar].reduce((a, b) => Math.min(a, b), Infinity);
    const simples = !apontada && [...fora.matchAll(/<(?:\w+:)?(\w+)/g)].every(t => NAO_APONTAM.has(t[1]))
      && [...marcas(fora, "mergeCell")].every(c => Number(atributo(c[1], "ref").match(/\d+$/)) < primeira);
    if (!simples) for (const n of apagar) emBranco.push(n);
    novos.set(m.aba.caminho.toLowerCase(), mudarAba(xml, m, apagar, simples, estilos, desde1904));
  }
  if (estilos.mudou()) novos.set("xl/styles.xml", estilos.xml());
  if (temFormula) {
    novos.set("xl/workbook.xml", pedirContas(livro));
    // a ordem das contas guardada pelo Excel não vale mais; ele faz outra sozinho
    if (zip.nomes().includes("xl/calcchain.xml")) {
      novos.set("xl/calcchain.xml", null);
      for (const nome of ["[Content_Types].xml", "xl/_rels/workbook.xml.rels"])
        novos.set(nome.toLowerCase(), (await zip.abrir(nome)).replace(/<(?:\w+:)?(?:Override|Relationship)\s[^>]*calcChain\.xml"[^>]*?(?:\/>|>\s*<\/(?:\w+:)?(?:Override|Relationship)>)/gi, ""));
    }
  }
  return { bytes: await refazerZip(zip, novos), emBranco: emBranco.sort((a, b) => a - b) };
}

// Pede para o Excel refazer todas as fórmulas ao abrir
function pedirContas(livro) {
  if (/<(?:\w+:)?calcPr[\s/>]/.test(livro))
    return livro.replace(/<((?:\w+:)?)calcPr([^>]*?)(\/?)>/, (_, p, a, fim) => `<${p}calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"${fim}>`);
  const depois = ["definedNames", "externalReferences", "functionGroups", "sheets"].map(n => livro.match(new RegExp(`</((?:\\w+:)?)${n}>`))).find(Boolean);
  const onde = depois.index + depois[0].length;
  return `${livro.slice(0, onde)}<${depois[1]}calcPr fullCalcOnLoad="1"/>${livro.slice(onde)}`;
}

function criarEstilos(xml) {
  const bloco = xml?.match(/<((?:\w+:)?)cellXfs[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/);
  const lista = bloco ? bloco[2].match(/<(?:\w+:)?xf(?=[\s/>])(?:[^>]*\/>|[\s\S]*?<\/(?:\w+:)?xf>)/g) || [] : [];
  const formatos = lerEstilos(xml), antes = lista.length;
  const id = s => Number(lista[s]?.match(/\snumFmtId="(\d+)"/)?.[1] || 0);
  return {
    tem: antes > 0, formatos, id,
    // o mesmo estilo da célula (cor, borda, letra), só que com outro formato de número
    comFormato(s, formato) {
      const [abre] = (lista[s] || lista[0]).match(/^<[^>]*>/);
      const nova = abre.replace(/\s(numFmtId|applyNumberFormat|quotePrefix)="[^"]*"/g, "").replace(/^<(?:\w+:)?xf/, m => `${m} numFmtId="${formato}" applyNumberFormat="1"`)
        + (lista[s] || lista[0]).slice(abre.length);
      const ja = lista.indexOf(nova);
      return ja >= 0 ? ja : lista.push(nova) - 1;
    },
    mudou: () => lista.length > antes,
    xml: () => xml.replace(bloco[0], () => `<${bloco[1]}cellXfs count="${lista.length}">${lista.join("")}</${bloco[1]}cellXfs>`),
  };
}

function percorrer(xml, naLinha) {
  let l = 0;
  return xml.replace(LINHAS, (tudo, prefixo, atributos, dentro = "") => {
    l = Number(atributos.match(/\sr="(\d+)"/)?.[1]) || l + 1;
    return naLinha(l, tudo, prefixo, atributos, dentro) ?? tudo;
  });
}
function percorrerCelulas(dentro, naCelula) {
  let c = -1;
  return dentro.replace(CELULAS, (tudo, prefixo, atributos, miolo = "") => {
    const ref = atributos.match(/\sr="([A-Z]+)/)?.[1];
    c = ref ? numeroDaColuna(ref) : c + 1;
    return naCelula(c, tudo, prefixo, atributos, miolo) ?? tudo;
  });
}

function mudarAba(xml, { tabela, novos }, apagar, simples, estilos, desde1904) {
  const trocas = new Map(); // linha -> coluna -> troca, com os números que o arquivo usa
  for (const t of novos.values()) {
    const { n } = tabela.linhas[t.l];
    if (apagar.has(n)) continue;
    if (!trocas.has(n)) trocas.set(n, new Map());
    trocas.get(n).set(tabela.colunas[t.k].j, { ...t, tipo: tabela.colunas[t.k].tipo });
  }
  const perdeFormula = (l, c) => apagar.has(l) || (trocas.get(l)?.has(c) && !trocas.get(l).get(c).acompanha);

  // primeira passada: o formato mais usado em cada coluna e as fórmulas que servem de molde para outras
  const usados = new Map(), moldes = new Map();
  const colunasNovas = new Set([...trocas.values()].flatMap(m => [...m.keys()]));
  percorrer(xml, (l, _, __, ___, dentro) => {
    percorrerCelulas(dentro, (c, _, __, a, miolo) => {
      if (miolo.includes('t="shared"')) {
        const f = miolo.match(FORMULA), si = f?.[1]?.match(/\bsi="(\d+)"/)?.[1];
        if (f?.[2]) moldes.set(si, { l, c, conta: semCodigo(f[2]), quebrado: perdeFormula(l, c) });
      }
      if (!colunasNovas.has(c) || !miolo) return;
      const s = Number(a.match(/\ss="(\d+)"/)?.[1] || 0), f = estilos.formatos[s] || {};
      if (f.hora) return;
      const id = `${c} ${/\st="(?!n")/.test(a) ? "texto" : f.data ? "data" : "numero"}`;
      if (!usados.has(id)) usados.set(id, new Map());
      usados.get(id).set(s, (usados.get(id).get(s) || 0) + 1);
    });
  });
  const quebrou = [...moldes.values()].some(m => m.quebrado);

  const estiloPara = (c, s, tipo) => {
    const contagem = usados.get(`${c} ${tipo}`), comum = contagem && [...contagem].sort((a, b) => b[1] - a[1])[0][0];
    s ??= comum; // célula que não existia fica igual às vizinhas da coluna
    if (!estilos.tem || tipo === "texto") return s;
    const f = estilos.formatos[s ?? 0] || {}, serve = tipo === "data" ? f.data : f.casas !== undefined;
    if (serve) return s;
    const formato = contagem ? estilos.id(comum) : tipo === "data" ? 14 : 0;
    return formato === estilos.id(s ?? 0) ? s : estilos.comFormato(s ?? 0, formato);
  };
  const escrever = (p, l, c, s, t) => {
    const abre = estilo => `<${p}c r="${letraDaColuna(c)}${l}"${estilo === undefined ? "" : ` s="${estilo}"`}`;
    const data = t.tipo === "data";
    if (typeof t.v === "number" && (!data || estilos.tem))
      return `${abre(estiloPara(c, s, data ? "data" : "numero"))}><${p}v>${data && desde1904 ? t.v - 1462 : t.v}</${p}v></${p}c>`;
    return `${abre(estiloPara(c, s, "texto"))} t="inlineStr"><${p}is><${p}t xml:space="preserve">${emCodigo(t.para)}</${p}t></${p}is></${p}c>`;
  };

  let subir = 0;
  const pronto = percorrer(xml, (l, tudo, p, atributos, dentro) => {
    const destas = trocas.get(l), some = apagar.has(l);
    if (some && simples) { subir++; return ""; }
    if (!destas && !some && !quebrou && !subir) return tudo;
    const novaLinha = l - subir, faltam = new Map([...destas || []].sort((a, b) => a[0] - b[0]));
    let mudou = !!subir;
    const antesDe = limite => { // células que nem existiam, na posição certa
      let t = "";
      for (const [c, troca] of faltam) if (c < limite) { t += escrever(p, novaLinha, c, undefined, troca); faltam.delete(c); mudou = true; }
      return t;
    };
    const celulas = percorrerCelulas(dentro, (c, celula, pc, a, miolo) => {
      const criadas = antesDe(c), troca = faltam.get(c), s = a.match(/\ss="(\d+)"/)?.[1];
      faltam.delete(c);
      if (some) { mudou = true; return s === undefined ? "" : `<${pc}c r="${letraDaColuna(c)}${l}" s="${s}"/>`; }
      if (troca && !(troca.acompanha && FORMULA.test(miolo))) { mudou = true; return criadas + escrever(pc, novaLinha, c, s === undefined ? s : Number(s), troca); }
      if (troca) { // a fórmula continua; só o resultado guardado é atualizado
        mudou = true;
        a = a.replace(/\st="[^"]*"/, "");
        miolo = `${miolo.match(FORMULA)[0]}<${pc}v>${troca.v}</${pc}v>`;
      }
      const f = quebrou && miolo.includes('t="shared"') && miolo.match(FORMULA), molde = f && moldes.get(f[1].match(/\bsi="(\d+)"/)?.[1]);
      if (molde?.quebrado) { mudou = true; miolo = miolo.replace(f[0], () => `<${pc}f>${emCodigo(mudarFormula(molde.conta, l - molde.l, c - molde.c))}</${pc}f>`); }
      if (!troca && !molde?.quebrado && !subir && !destas) return criadas + celula;
      const lugar = ` r="${letraDaColuna(c)}${novaLinha}"`;
      a = /\sr="/.test(a) ? a.replace(/\sr="[^"]*"/, lugar) : lugar + a;
      return `${criadas}<${pc}c${a}${miolo ? `>${miolo}</${pc}c>` : "/>"}`;
    }) + antesDe(Infinity);
    if (!mudou) return tudo;
    const a = /\sr="/.test(atributos) ? atributos.replace(/\sr="\d+"/, ` r="${novaLinha}"`) : ` r="${novaLinha}"${atributos}`;
    return `<${p}row${a}${celulas ? `>${celulas}</${p}row>` : "/>"}`;
  });
  return subir ? pronto.replace(/(<(?:\w+:)?dimension\s[^>]*ref="[A-Z]+\d+:[A-Z]+)(\d+)"/, (_, antes, n) => `${antes}${Math.max(1, n - subir)}"`) : pronto;
}

// Copia uma fórmula para outra célula, como o Excel faz ao arrastar: F2*G2 vira F3*G3, mas $F$2 fica igual
function mudarFormula(conta, linhas, colunas) {
  const lin = (preso, n) => preso ? "$" + n : String(Number(n) + linhas);
  const col = (preso, c) => preso ? "$" + c : letraDaColuna(numeroDaColuna(c) + colunas);
  return conta.split(/("(?:[^"]|"")*"|'(?:[^']|'')*')/).map((t, i) => i % 2 ? t : t
    .replace(/(?<![\w.$])(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![\w(!.])/g, (_, pc, c, pl, l) => col(pc, c) + lin(pl, l))
    .replace(/(?<![\w.$])(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})(?![\w(!.$])/g, (_, p1, a, p2, b) => `${col(p1, a)}:${col(p2, b)}`)
    .replace(/(?<![\w.$:])(\$?)(\d+):(\$?)(\d+)(?![\w.])/g, (_, p1, a, p2, b) => `${lin(p1, a)}:${lin(p2, b)}`)).join("");
}

// ---------- zip ----------

const TABELA_CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABELA_CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function apertar(texto) {
  const cru = new TextEncoder().encode(texto);
  const dados = new Uint8Array(await new Response(new Blob([cru]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  return { metodo: 8, crc: crc(cru), tamanho: dados.length, inteiro: cru.length, dados };
}

// Troca alguns arquivos de dentro do zip (null apaga) e copia os outros sem mexer
async function refazerZip(zip, novos) {
  const entradas = [];
  for (const [id, e] of zip.entradas) {
    if (!novos.has(id)) entradas.push({ ...e, dados: zip.cru(e) });
    else if (novos.get(id) !== null) entradas.push({ ...e, ...await apertar(novos.get(id)) });
  }
  return montarZip(entradas);
}

function montarZip(entradas) {
  const partes = [], indice = [];
  let onde = 0;
  const cabecalho = (tamanho, preencher) => { const v = new DataView(new ArrayBuffer(tamanho)); preencher(v); return new Uint8Array(v.buffer); };
  for (const e of entradas) {
    const comuns = (v, p) => {
      v.setUint16(p, 20, true); v.setUint16(p + 2, (e.sinais || 0) & 0x0806, true); v.setUint16(p + 4, e.metodo, true);
      v.setUint32(p + 6, e.quando ?? 0x00210000, true); v.setUint32(p + 10, e.crc, true);
      v.setUint32(p + 14, e.tamanho, true); v.setUint32(p + 18, e.inteiro, true); v.setUint16(p + 22, e.nome.length, true);
    };
    const local = cabecalho(30, v => { v.setUint32(0, 0x04034b50, true); comuns(v, 4); });
    indice.push(cabecalho(46, v => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); comuns(v, 6); v.setUint32(42, onde, true); }), e.nome);
    partes.push(local, e.nome, e.dados);
    onde += 30 + e.nome.length + e.dados.length;
  }
  const tamanho = indice.reduce((n, p) => n + p.length, 0);
  const fim = cabecalho(22, v => {
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, entradas.length, true); v.setUint16(10, entradas.length, true);
    v.setUint32(12, tamanho, true); v.setUint32(16, onde, true);
  });
  const tudo = [...partes, ...indice, fim], bytes = new Uint8Array(onde + tamanho + 22);
  let p = 0;
  for (const parte of tudo) { bytes.set(parte, p); p += parte.length; }
  return bytes;
}

// ---------- planilha nova, do zero ----------
// Valor: número, texto, { data: dias }, { dinheiro: v } ou null. A primeira linha é a de títulos.

async function criarXlsx(aba, linhas, larguras) {
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', casa = "http://schemas.openxmlformats.org", ns = `xmlns="${casa}/spreadsheetml/2006/main"`;
  const oficio = `${casa}/officeDocument/2006/relationships`, tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const celula = (v, l, c) => {
    if (v === null || v === "") return "";
    const abre = `<c r="${letraDaColuna(c)}${l + 1}"`;
    if (typeof v === "string") return `${abre}${l ? "" : ' s="1"'} t="inlineStr"><is><t xml:space="preserve">${emCodigo(v)}</t></is></c>`;
    if (typeof v === "number") return `${abre}><v>${v}</v></c>`;
    return `${abre} s="${v.data === undefined ? 3 : 2}"><v>${v.data ?? v.dinheiro}</v></c>`;
  };
  const arquivos = {
    "[Content_Types].xml": `<Types xmlns="${casa}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${tipo}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${tipo}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}.styles+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${casa}/package/2006/relationships"><Relationship Id="rId1" Type="${oficio}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook ${ns} xmlns:r="${oficio}"><sheets><sheet name="${emCodigo(aba)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${casa}/package/2006/relationships"><Relationship Id="rId1" Type="${oficio}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${oficio}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet ${ns}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `<worksheet ${ns}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${linhas.map((l, i) => `<row r="${i + 1}">${l.map((v, c) => celula(v, i, c)).join("")}</row>`).join("")}</sheetData></worksheet>`,
  };
  const entradas = [];
  for (const [nome, xml] of Object.entries(arquivos)) entradas.push({ nome: new TextEncoder().encode(nome), ...await apertar(cab + xml) });
  return montarZip(entradas);
}
