// Mede quanto o programa acerta: node testes/medir.mjs [quantas planilhas de cada tipo] [xlsx, br ou us]
import { examinar, resumo } from "./carregar.mjs";
import { fazerXlsx } from "./fazer-xlsx.mjs";
import { sorteador } from "./planilhas.mjs";
import { TODOS, ESTRAGOS_DIFICEIS, emCsv } from "./planilhas-dificeis.mjs";

const gravar = { xlsx: t => ["a.xlsx", fazerXlsx({ Dados: t })], br: t => ["a.csv", emCsv(t, "br")], us: t => ["a.csv", emCsv(t, "us")] };
// num CSV tudo é texto, e uma data brasileira solta num arquivo americano não tem como ser entendida
const naoVale = (nome, formato) => formato !== "xlsx" && /como texto|outro formato/.test(nome) || formato === "us" && nome.startsWith("data");

export async function medir(vezes, mostrar = () => {}, formato = "xlsx") {
  const examinarTabela = t => examinar(...gravar[formato](t));
  let certas = 0, acusadas = 0;
  const achou = {};
  for (const [tipo, criar] of Object.entries(TODOS)) for (let n = 1; n <= vezes; n++) {
    const limpa = await examinarTabela(criar(sorteador(n)));
    certas++;
    if (limpa.pistas.length) { acusadas++; mostrar(`ACUSOU ERRADO ${tipo} ${n}`, resumo(limpa.tabela, limpa.pistas).map(p => `${p.tipo} ${JSON.stringify(p.prova)}`)); }
    for (const [nome, estragar] of Object.entries(ESTRAGOS_DIFICEIS)) {
      if (naoVale(nome, formato)) continue;
      const s = sorteador(n), t = criar(s);
      let linha = s.entre(2, t.length - 2);
      while (t[linha].length < t[0].length || t[linha][0] === null) linha--; // subtotal e linha em branco não contam
      const original = [...t[linha]], j = estragar(t, linha, s);
      if (j === null || j >= 0 && String(t[linha][j]) === String(original[j])) continue;
      const escrito = l => new TextDecoder().decode(emCsv([t[0], ...t.slice(1).map((x, i) => i + 1 === linha ? l : x)], formato));
      if (formato !== "xlsx" && j >= 0 && escrito(t[linha]) === escrito(original)) continue; // no CSV este estrago não muda nada
      const { tabela, pistas } = await examinarTabela(t);
      const pos = tabela.linhas.findIndex(l => l.n === linha + 1 + (j < 0 ? 1 : 0));
      const ok = pistas.some(p => j < 0 ? p.apagar?.includes(pos) : p.marcas.some(m => m.l === pos && m.k === j));
      const a = achou[nome] ||= { feitos: 0, achados: 0, outras: 0, certos: 0, errados: 0 };
      a.feitos++;
      const novo = pistas.flatMap(p => p.trocas).findLast(t => t.l === pos && t.k === j), era = original[j];
      if (novo || j < 0) {
        const igual = j < 0 ? ok : era instanceof Date ? Math.floor(novo.v) === era.getTime() / 864e5 + 25569 : typeof era === "number" ? Math.abs(novo.v - era) < 0.006 : novo.para === era;
        if (igual) a.certos++; else { a.errados++; mostrar(`CONSERTO ERRADO ${nome} ${tipo} ${n}`, [`${novo?.de} -> ${novo?.para}, era ${era instanceof Date ? era.toISOString().slice(0, 10) : era}`]); }
      } else if (ok) mostrar(`SEM CONSERTO ${nome} ${tipo} ${n}`, [String(t[linha][j]) + " era " + era]);
      if (ok) a.achados++;
      else mostrar(`NÃO ACHOU ${nome} ${tipo} ${n}`, [JSON.stringify(t[linha]), ...resumo(tabela, pistas).map(p => p.tipo + p.linhas)]);
      const sobrando = pistas.filter(p => !p.marcas.some(m => m.l === pos) && !p.apagar?.includes(pos));
      if (sobrando.length) { a.outras++; mostrar(`SOBROU ${nome} ${tipo} ${n}`, resumo(tabela, sobrando).map(p => `${p.tipo} ${JSON.stringify(p.prova)}`)); }
    }
  }
  return { certas, acusadas, achou };
}

if (process.argv[1]?.endsWith("medir.mjs")) {
  const visto = {};
  const r = await medir(Number(process.argv[2]) || 20, (titulo, linhas) => {
    const tipo = titulo.replace(/ \d+$/, "");
    if ((visto[tipo] = (visto[tipo] || 0) + 1) <= 2 && process.argv[4]) console.log(titulo + "\n   " + linhas.slice(0, 5).join("\n   "));
  }, process.argv[3]);
  console.log(`\nPlanilhas certas: ${r.certas}. Acusadas sem motivo: ${r.acusadas}.\n`);
  for (const [nome, a] of Object.entries(r.achou)) console.log(`${nome.padEnd(34)} achou ${a.achados} de ${a.feitos}, conserto certo ${a.certos}, errado ${a.errados}${a.outras ? `, acusou outra coisa em ${a.outras}` : ""}`);
}
