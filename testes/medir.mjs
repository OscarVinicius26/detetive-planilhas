// Mede quanto o programa acerta: node testes/medir.mjs [quantas planilhas de cada tipo]
import { examinar, resumo } from "./carregar.mjs";
import { fazerXlsx } from "./fazer-xlsx.mjs";
import { TIPOS, ESTRAGOS, sorteador } from "./planilhas.mjs";

export async function medir(vezes, mostrar = () => {}) {
  let certas = 0, acusadas = 0;
  const achou = {};
  for (const [tipo, criar] of Object.entries(TIPOS)) for (let n = 1; n <= vezes; n++) {
    const limpa = await examinar("a.xlsx", fazerXlsx({ Dados: criar(sorteador(n)) }));
    certas++;
    if (limpa.pistas.length) { acusadas++; mostrar(`ACUSOU ERRADO ${tipo} ${n}`, resumo(limpa.tabela, limpa.pistas).map(p => `${p.tipo} ${JSON.stringify(p.prova)}`)); }
    for (const [nome, estragar] of Object.entries(ESTRAGOS)) {
      const s = sorteador(n), t = criar(s), linha = s.entre(2, t.length - 2), original = [...t[linha]], j = estragar(t, linha, s);
      if (j === null) continue;
      const { tabela, pistas } = await examinar("a.xlsx", fazerXlsx({ Dados: t }));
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
    if ((visto[tipo] = (visto[tipo] || 0) + 1) <= 2 && process.argv[3]) console.log(titulo + "\n   " + linhas.slice(0, 5).join("\n   "));
  });
  console.log(`\nPlanilhas certas: ${r.certas}. Acusadas sem motivo: ${r.acusadas}.\n`);
  for (const [nome, a] of Object.entries(r.achou)) console.log(`${nome.padEnd(34)} achou ${a.achados} de ${a.feitos}, conserto certo ${a.certos}, errado ${a.errados}${a.outras ? `, acusou outra coisa em ${a.outras}` : ""}`);
}
