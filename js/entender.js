// Descobre o que é cada parte da planilha: onde estão os títulos, o que cada coluna guarda
// e qual o jeito "normal" de escrever em cada uma.

// ---------- ler um texto como número ----------

const NUMERO_BR = /^-?((\d{1,3}(\.\d{3})+|\d+)(,\d+)?|,\d+)$/;
const NUMERO_US = /^-?((\d{1,3}(,\d{3})+|\d+)(\.\d+)?|\.\d+)$/;

// Devolve { v, forma, motivo } ou null. "forma" é br (1.299,00), us (1,299.00), int (12) ou ambos (1.299).
// "motivo" só aparece quando foi preciso limpar o texto para achar o número.
function lerNumero(texto) {
  let t = texto.replace(/\u00a0/g, " ").trim();
  if (!/\d/.test(t) || t.length > 30) return null;
  t = t.replace(/^(-?)\s*R\$\s*(-?)/i, "$1$2");
  const porcento = /\d\s*%$/.test(t);
  if (porcento) t = t.replace(/\s*%$/, "");
  const simples = lerNumeroSimples(t);
  if (simples) return porcento ? { ...simples, v: simples.v / 100 } : simples;

  const tentativas = [
    [/^-?[\dOoIl.,]+$/.test(t) && /\d/.test(t), () => t.replace(/[Oo]/g, "0").replace(/[Il]/g, "1"), /[Oo]/.test(t) ? "Letra O no lugar do zero" : "Letra no lugar do número 1"],
    [/^-?\d[\d ]*\d([.,]\d+)?$/.test(t), () => t.replace(/ /g, ""), "Espaço no meio do número"],
    [/^-?[\d.,]*\d\s*[a-zA-Zç²³º°/]+\.?$/.test(t), () => t.replace(/\s*[a-zA-Zç²³º°/]+\.?$/, ""), "Texto junto do número"],
    [/^(RS|R|US\$|\$|€)\s*-?\d[\d.,]*$/i.test(t), () => t.replace(/^[a-zA-Z$€]+\s*/, ""), "Texto junto do número"],
    [/^-?\d[\d.]*,\d{1,2}$/.test(t), () => t.replace(/\./g, ""), "Ponto fora do lugar"],
    [/^-?\d{1,3}(,\d{3})+,\d{2}$|^-?\d{1,3}(\.\d{3})+\.\d{2}$/.test(t), () => t.slice(0, -3).replace(/[.,]/g, "") + "," + t.slice(-2), "Ponto e vírgula trocados"],
    [/^-?\d[\d.]* [,.]\d+$/.test(t), () => t.replace(" ", ""), "Espaço no meio do número"],
    [/^\([\d.,]+\)$|^[\d.,]+-$/.test(t), () => "-" + t.replace(/[()-]/g, ""), "Negativo escrito de outro jeito"],
    [/^-?\d[\d.]*,\d+[.;]$/.test(t), () => t.slice(0, -1), "Ponto sobrando"],
    [/^-?\d[\d.]*,\d+,$|^-?\d+[.,]{2}\d+$/.test(t), () => t.replace(/,$/, "").replace(/[.,]{2}/, ","), "Vírgula sobrando"],
  ];
  for (const [serve, limpar, motivo] of tentativas) {
    const achado = serve && lerNumeroSimples(limpar());
    if (achado) return { ...achado, motivo };
  }
  return null;
}

function lerNumeroSimples(t) {
  const br = NUMERO_BR.test(t), us = NUMERO_US.test(t);
  if (!br && !us) return null;
  const comoBr = () => Number(t.replace(/\./g, "").replace(",", ".")), comoUs = () => Number(t.replace(/,/g, ""));
  if (/^-?\d+$/.test(t)) return { v: Number(t), forma: "int" };
  if (br && us) return { v: comoBr(), outro: comoUs(), forma: "ambos" };
  return br ? { v: comoBr(), forma: "br" } : { v: comoUs(), forma: "us" };
}

// ---------- ler um texto como data ----------

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const NOME_DA_FORMA = {
  "d/m/a": "dia/mês/ano", "d/m/aa": "dia/mês/ano com 2 números", "a-m-d": "ano-mês-dia", "d-m-a": "dia-mês-ano",
  "d.m.a": "dia.mês.ano", "d mes a": "dia, nome do mês e ano", "m/d/a": "mês/dia/ano", "m-d-a": "mês-dia-ano", "m.d.a": "mês.dia.ano", nativo: "dia/mês/ano", texto: "texto",
};
const ultimoDia = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

function lerData(texto) {
  const [, t, hora = ""] = texto.trim().toLowerCase().match(/^(.*?)(?:(?:\s+|(?<=\d)t)(\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?)z?)?$/s);
  let m, d, mes, a, forma;
  if ((m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) [, a, mes, d] = m, forma = "a-m-d";
  else if ((m = t.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})$/))) {
    [, d, , mes, a] = m;
    forma = { "/": "d/m/a", "-": "d-m-a", ".": "d.m.a" }[m[2]];
    if (forma === "d/m/a" && a.length === 2) forma = "d/m/aa";
  } else if ((m = t.match(/^(\d{1,2})(?:\s+de\s+|[\s/-]+)([a-zç]{3,9})\.?(?:\s+de\s+|[\s/-]+)(\d{4}|\d{2})$/))) {
    mes = MESES.indexOf(m[2].slice(0, 3)) + 1;
    if (!mes) return null;
    [d, a, forma] = [m[1], m[3], "d mes a"];
  } else return null;
  a = Number(a); d = Number(d); mes = Number(mes);
  if (a < 100) a += a < 50 ? 2000 : 1900;
  if (a < 1900 || a > 2199 || !d || !mes) return null;
  if (mes > 12 && d <= 12 && forma[0] === "d") [d, mes, forma] = [mes, d, `m${m[2]}d${m[2]}a`];
  if (mes > 12 || d > 31) return null;
  const ultimo = ultimoDia(a, mes);
  return { v: diasDaData(a, mes, Math.min(d, ultimo)), forma, existe: d <= ultimo, ultimo, mes, hora };
}

// Numa coluna americana, 09-12-2019 é 12 de setembro
function lerDataDaColuna(coluna, texto) {
  const x = lerData(texto);
  if (!x || coluna.forma?.[0] !== "m" || !/^d(.)m\1a$/.test(x.forma)) return x;
  const [d, m, a] = dataEscrita(x.v).split("/").map(Number);
  if (d > 12 || !x.existe) return x;
  return { ...x, v: diasDaData(a, d, m), forma: x.forma.replace("d", "x").replace("m", "d").replace("x", "m"), mes: d };
}

// ---------- adivinhar a data que a pessoa quis escrever ----------

// "3105/2023" vira 31/05/2023: testa cada mudança de uma letra só e vê quais dão uma data possível nesta coluna.
// vizinhas: [a menor, a maior] das datas em volta, para desempatar quando a coluna está em ordem
function adivinharData(coluna, texto, [menor, maior], [antes, depois]) {
  const t = texto.replace(/\s+\d{1,2}:\d{2}(:\d{2})?$/, "").replace(/[Oo]/g, "0").replace(/[Il]/g, "1").replace(/\s/g, "").replace(/[/\\|;,:_.-]+/g, s => s[0] === "-" || s[0] === "." ? s[0] : "/").replace(/^[/.'"´`-]+|[/.'"´`-]+$/g, "");
  if (!/^[\d/.-]{5,12}$/.test(t) || t.replace(/\D/g, "").length < 4) return null;
  const sinal = coluna.forma?.match(/[/.-]/)?.[0] || "/";
  const possiveis = textos => {
    const dias = new Set();
    for (const s of textos) { const x = lerDataDaColuna(coluna, s); if (x?.existe && (x.forma[0] === "m") === (coluna.forma?.[0] === "m") && x.v >= menor && x.v <= maior) dias.add(x.v); }
    const v = [...dias], entre = v.filter(d => d >= antes && d <= depois);
    return v.length === 1 ? v[0] : entre.length === 1 ? entre[0] : v.length ? null : undefined;
  };
  const uniforme = t.replace(/[/.-]/g, sinal), tentativas = [[uniforme]];
  const so = t.match(/^(\d{2})(\d{2})(\d{4}|\d{2})$/);
  if (so) tentativas.push([so.slice(1).join(sinal)]);
  tentativas.push([...uniforme].map((_, i) => uniforme.slice(0, i) + sinal + uniforme.slice(i))); // faltou só uma barra
  const umaMudanca = [], sinais = "0123456789" + sinal;
  for (let i = 0; i <= uniforme.length; i++) {
    const a = uniforme.slice(0, i), b = uniforme.slice(i);
    for (const c of sinais) umaMudanca.push(a + c + b, a + c + b.slice(1));
    umaMudanca.push(a + b.slice(1), a + (b[1] || "") + (b[0] || "") + b.slice(2));
  }
  tentativas.push(umaMudanca);
  const temCaraDeData = s => /^\d{1,4}\D\d{1,2}\D\d{1,4}$/.test(s);
  for (const textos of tentativas) { const v = possiveis(textos.filter(temCaraDeData)); if (v !== undefined) return v; }
  return null;
}

// ---------- comparar textos ----------

// Numa planilha grande o mesmo texto aparece milhares de vezes: a resposta da primeira vez serve para as outras
function lembrando(fazer) {
  let feitos = new Map();
  return texto => {
    let r = feitos.get(texto);
    if (r === undefined) {
      if (feitos.size > 50000) feitos = new Map(); // não deixa a memória crescer sem fim
      feitos.set(texto, r = fazer(texto));
    }
    return r;
  };
}

const semAcento = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const arrumado = lembrando(t => t.replace(/[\s\u00a0]+/g, " ").trim());
// "-", "n/a" e parecidos: a pessoa quis dizer "não tem", então não é erro nem conta como preenchida
const querDizerNada = c => c.t === "s" && /^\s*([-–—.*_]+|n\s?\/\s?[ad]|n[ãa]o se aplica|null|nan)\s*$/i.test(c.s);
const horaEmDias = hora => hora ? hora.split(":").reduce((s, p, i) => s + Number(p) / [24, 1440, 86400][i], 0) : 0;
const chave = lembrando(t => semAcento(arrumado(t)).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());

const maisComum = lista => {
  const vezes = new Map();
  for (const x of lista) vezes.set(x, (vezes.get(x) || 0) + 1);
  let melhor, n = 0;
  for (const [x, q] of vezes) if (q > n) [melhor, n] = [x, q];
  return { valor: melhor, vezes: n, contagem: vezes };
};

// ---------- achar a tabela ----------

const cheias = linha => linha.reduce((n, c) => n + (c.t ? 1 : 0), 0);
const pareceValor = c => c.t === "n" || c.t === "d" || (c.t === "s" && (!!lerNumero(c.s) || !!lerData(c.s)));

// A linha de títulos é a primeira linha "larga" feita só de textos. O que vem antes é cabeçalho de relatório.
function acharTitulos(linhas) {
  const primeiras = linhas.slice(0, 80).map(cheias).filter(n => n > 1);
  if (!primeiras.length) return -1;
  const largura = maisComum(primeiras).valor;
  for (let i = 0; i < Math.min(linhas.length, 30); i++) {
    const n = cheias(linhas[i]);
    if (n < 2 || n < largura * 0.6) continue;
    return linhas[i].filter(c => c.t && pareceValor(c)).length <= n * 0.2 ? i : -1;
  }
  return -1;
}

const letraDaColuna = n => (n >= 26 ? letraDaColuna(Math.floor(n / 26) - 1) : "") + String.fromCharCode(65 + n % 26);
const PALAVRA_TOTAL = /^(sub\s?)?tota(l|is)( geral)?\s*:?$|^soma\s*:?$/i;

function montarTabela(aba) {
  const titulos = acharTitulos(aba.linhas);
  const linhas = [], resumos = [];
  let largura = 0;
  for (const l of aba.linhas) largura = Math.max(largura, l.length);
  for (let i = titulos + 1; i < aba.linhas.length; i++) {
    const celulas = aba.linhas[i];
    const n = cheias(celulas);
    if (!n) continue;
    const linha = { n: i + 1, c: celulas };
    const iguais = titulos >= 0 ? celulas.filter((c, j) => c.t === "s" && c.s === aba.linhas[titulos][j]?.s).length : 0;
    const tituloDeNovo = iguais >= 2 && iguais >= n * 0.4;
    if (tituloDeNovo || celulas.some(c => c.t === "s" && PALAVRA_TOTAL.test(c.s.trim()))) resumos.push(linha);
    linhas.push(linha);
  }
  const colunas = [];
  for (let j = 0; j < largura; j++) {
    const nome = titulos >= 0 ? arrumado(aba.linhas[titulos][j]?.s || "").replace(/:$/, "") : "";
    // título em dois andares: quando a célula de baixo está vazia, o nome está na linha de cima
    const acima = titulos >= 0 && !nome ? [1, 2].map(n => aba.linhas[titulos - n]).find(l => l && cheias(l) > 1 && l[j]?.t === "s") : null;
    if (nome || linhas.some(l => l.c[j]?.t)) colunas.push({ j, nome: nome || (acima ? arrumado(acima[j].s) : `Coluna ${letraDaColuna(j)}`), semNome: !nome && !acima });
  }
  linhas.forEach((l, pos) => { l.pos = pos; l.c = colunas.map(c => l.c[c.j] || VAZIA); });
  // última linha só com números, embaixo de linhas que têm texto: é um total, mesmo sem a palavra "Total"
  const comTexto = l => l.c.some(c => c.t === "s" && !pareceValor(c)), ultima = linhas.at(-1);
  if (linhas.length > 10 && !resumos.includes(ultima) && !comTexto(ultima) && linhas.filter(comTexto).length >= (linhas.length - 1) * 0.9) resumos.push(ultima);
  const fora = new Set(resumos);
  const tabela = { linhas, colunas, resumos, tudoTexto: aba.tudoTexto, uteis: linhas.filter(l => !fora.has(l) && cheias(l.c) > 1) };
  tabela.uteis.forEach((l, u) => { l.u = u; });
  colunas.forEach((c, k) => entenderColuna(tabela, c, k));
  return tabela;
}

// ---------- entender cada coluna ----------

const TITULO_DE_CODIGO = /\b(ids?|cod|codigo|pedido|nota|nf|nfe|numero|num|no|n|matricula|cep|cpf|cnpj|cpf cnpj|rg|telefone|celular|fone|whatsapp|contato|sku|ean|registro|protocolo|ordem|os|placa|chamado|ramal)\b/;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i;

function entenderColuna(tabela, coluna, k) {
  const celulas = tabela.uteis.map(l => querDizerNada(l.c[k]) ? VAZIA : l.c[k]);
  const lerTexto = lembrando(s => {
    const data = lerData(s), numero = !data && lerNumero(s);
    return data ? { tipo: "d", ...data } : numero ? { tipo: "n", ...numero } : { tipo: "t" };
  });
  const lidas = coluna.lidas = celulas.map(c => {
    if (c.t === "n") return { tipo: "n", v: c.v, forma: "nativo" };
    if (c.t === "d") return { tipo: "d", v: c.v, forma: "nativo", existe: true };
    if (c.t !== "s" || c.hora) return { tipo: c.t && "t" };
    return { ...lerTexto(c.s) };
  });
  const cheia = celulas.filter(c => c.t).length;
  coluna.cheias = cheia;
  coluna.k = k;
  coluna.tipo = "texto";
  if (!cheia) { coluna.tipo = "vazia"; return; }
  const parte = f => lidas.filter(f).length / cheia;
  const titulo = chave(coluna.nome);
  const pareceCodigo = TITULO_DE_CODIGO.test(titulo);
  const digitos = t => t.replace(/\D/g, "").length;
  const textos = celulas.filter(c => c.t && c.t !== "e").map(c => c.s.trim());
  const casam = f => textos.filter(f).length / cheia;

  if (/e ?mail/.test(titulo) ? casam(t => t.includes("@")) >= 0.5 : casam(t => EMAIL.test(t)) >= 0.7) { coluna.tipo = "email"; return; }
  if (/\bcpf\b/.test(titulo) && !/cnpj/.test(titulo) && casam(t => /^[\d.\-/ ]+$/.test(t)) >= 0.7) { coluna.tipo = "cpf"; return; }
  if (/\bcnpj\b/.test(titulo) && !/cpf/.test(titulo) && casam(t => /^[\d.\-/ ]+$/.test(t)) >= 0.7) { coluna.tipo = "cnpj"; return; }
  if (/telefone|celular|fone|whats/.test(titulo) && casam(t => digitos(t) >= 7) >= 0.7) { coluna.tipo = "telefone"; return; }

  if (cheia >= 3 && parte(x => x.tipo === "d") >= 0.7) {
    coluna.tipo = "data";
    const deMes = lidas.filter(x => x.forma?.[0] === "m").length, deDia = lidas.filter(x => /^d.m.a/.test(x.forma) && Number(dataEscrita(x.v).slice(0, 2)) > 12).length;
    if (deMes >= 3 && deMes > deDia) lidas.forEach((x, u) => { if (x.tipo === "d") Object.assign(x, lerDataDaColuna({ forma: "m" }, celulas[u].s)); });
    coluna.forma = maisComum(lidas.filter(x => x.tipo === "d").map(x => x.forma)).valor;
    return;
  }
  if (cheia >= 3 && parte(x => x.tipo === "n" && !x.motivo) >= 0.7) {
    coluna.tipo = "numero";
    // "1.299" pode ser mil duzentos e noventa e nove ou 1,299: quem decide é o resto da coluna
    const conta = f => lidas.filter(x => x.forma === f && !x.motivo).length;
    coluna.forma = conta("nativo") >= cheia * 0.5 ? "nativo" : conta("us") > conta("br") ? "us" : "br";
    if (coluna.forma === "us") for (const x of lidas) if (x.forma === "ambos") x.v = x.outro;
    coluna.casas = maisComum(celulas.filter((c, i) => lidas[i].tipo === "n" && !lidas[i].motivo)
      .map(c => (c.s.match(coluna.forma === "us" ? /\.(\d+)/ : /,(\d+)/)?.[1] || "").length)).valor;
    const mil = celulas.some(c => /\d\.\d{3}(,|$)/.test(c.s)), milSemPonto = celulas.some(c => /^\D*\d{4,}(,|$)/.test(c.s));
    coluna.milhar = mil || (coluna.forma === "br" && !milSemPonto);
    coluna.porcento = celulas.filter(c => c.t && c.s.trim().endsWith("%")).length > cheia / 2;
    coluna.reais = coluna.forma === "br" && celulas.filter(c => /^-?\s*R\$ /.test(c.s)).length > cheia / 2;
    const valores = lidas.filter(x => x.tipo === "n").map(x => x.v);
    const inteiros = valores.every(Number.isInteger), unicos = new Set(valores).size / valores.length;
    const emOrdem = valores.every((v, i) => !i || v >= valores[i - 1]);
    const zeroNaFrente = celulas.filter(c => c.t === "s" && /^0\d/.test(c.s)).length > cheia * 0.1;
    const periodo = inteiros && (/\bano\b/.test(titulo) && valores.every(v => v > 1900 && v < 2100) || /\bmes\b/.test(titulo) && valores.every(v => v >= 1 && v <= 12));
    coluna.periodo = periodo;
    coluna.codigo = inteiros && (periodo || pareceCodigo || zeroNaFrente || (k === 0 && unicos >= Math.min(0.98, 1 - 1 / valores.length) && emOrdem && valores.length >= 10));
    return;
  }
  coluna.codigo = pareceCodigo || (cheia >= 10 && new Set(textos).size === cheia && casam(t => /\d/.test(t) && !/\s/.test(t)) >= 0.9);
}

const mostrarNumero = (coluna, v) => {
  if (coluna.porcento) return mostrarNumero({ ...coluna, porcento: false }, Math.round(v * 1e8) / 1e6) + "%";
  if (coluna.forma === "us") return v.toFixed(coluna.casas || (Number.isInteger(v) ? 0 : 2));
  return (coluna.reais ? "R$ " : "") + numeroEscrito(v, coluna.casas || (Number.isInteger(v) ? 0 : 2), coluna.milhar);
};

function mostrarData(coluna, dias) {
  const [d, m, a] = dataEscrita(Math.floor(dias)).split("/");
  return { "a-m-d": `${a}-${m}-${d}`, "d-m-a": `${d}-${m}-${a}`, "d.m.a": `${d}.${m}.${a}`, "d/m/aa": `${d}/${m}/${a.slice(2)}`, "m/d/a": `${m}/${d}/${a}`, "m-d-a": `${m}-${d}-${a}`, "m.d.a": `${m}.${d}.${a}` }[coluna.forma] || `${d}/${m}/${a}`;
}
