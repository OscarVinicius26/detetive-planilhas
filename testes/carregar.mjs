// Carrega o código da página no Node, do mesmo jeito que o navegador faz.
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
for (const f of ["ler", "entender", "pistas", "consertar", "lembrar", "somar", "comparar", "gravar", "exemplo"])
  runInThisContext(readFileSync(new URL(`../js/${f}.js`, import.meta.url), "utf8"), { filename: `js/${f}.js` });
const pegar = nome => runInThisContext(nome);
export const lerArquivo = pegar("lerArquivo"), montarTabela = pegar("montarTabela"), investigar = pegar("investigar");
export const planilhaLimpa = pegar("planilhaLimpa"), juntarDecisoes = pegar("juntarDecisoes"), listaDeMudancas = pegar("listaDeMudancas"), valorEscrito = pegar("valorEscrito"), trocasDoValor = pegar("trocasDoValor"), mudarFormula = pegar("mudarFormula"), arquivoDeExemplo = pegar("arquivoDeExemplo"), criarXlsx = pegar("criarXlsx");
export const planilhaDeExemplo = pegar("planilhaDeExemplo"), lerNumero = pegar("lerNumero"), lerData = pegar("lerData"), dataEscrita = pegar("dataEscrita"), parecidos = pegar("parecidos"), chave = pegar("chave");

export const examinar = async (nome, bytes) => {
  const { abas } = await lerArquivo(nome, bytes);
  const tabela = montarTabela(abas[0]);
  return { tabela, pistas: investigar(tabela) };
};
export const resumo = (tabela, pistas) => pistas.map(p => ({
  tipo: p.tipo, nivel: p.nivel, linhas: [...new Set(p.marcas.map(m => tabela.linhas[m.l].n))].sort((a, b) => a - b),
  trocas: p.trocas.map(t => `${t.de}>${t.para}`), apagar: (p.apagar || []).map(l => tabela.linhas[l].n), prova: p.prova, conserto: p.conserto,
}));

// Aceita todos os consertos sugeridos em todas as abas e devolve o arquivo limpo.
export const consertarTudo = async (nome, bytes, escolher = () => true) => {
  const planilha = await lerArquivo(nome, bytes);
  const mudancas = planilha.abas.map(aba => {
    const tabela = montarTabela(aba), pistas = investigar(tabela);
    return { aba, tabela, pistas, ...juntarDecisoes(pistas.filter(p => p.conserto && escolher(p)).map(p => ({ pista: p, trocas: p.trocas }))) };
  });
  const mexidas = mudancas.filter(m => m.novos.size || m.apagadas.size);
  return { planilha, mudancas, mexidas, limpa: mexidas.length ? await planilhaLimpa(planilha, mexidas) : null };
};

export const aprender = pegar("aprender"), juntarLembrancas = pegar("juntarLembrancas"), linhasProntas = pegar("linhasProntas"), colunasDeSoma = pegar("colunasDeSoma"), colunasDeGrupo = pegar("colunasDeGrupo"), colunaDaSoma = pegar("colunaDaSoma"), somarPor = pegar("somarPor"), somarNoTempo = pegar("somarNoTempo"), comparar = pegar("comparar"), totaisLadoALado = pegar("totaisLadoALado"), colunasIguais = pegar("colunasIguais"), nomesCurtos = pegar("nomesCurtos");
// Abre uma planilha e decide cada pista com a função dada: "consertada", "mantida" ou "aberta".
export const trabalhar = async (nome, bytes, decidir = p => p.conserto ? "consertada" : "aberta", lembrancas) => {
  const { abas } = await lerArquivo(nome, bytes), aba = abas.reduce((m, a) => a.linhas.length > m.linhas.length ? a : m);
  const tabela = montarTabela(aba), pistas = investigar(tabela, lembrancas), estado = pistas.map(decidir);
  const decidido = juntarDecisoes(pistas.filter((_, n) => estado[n] === "consertada").map(p => ({ pista: p, trocas: p.trocas })));
  return { aba, tabela, pistas, estado, decidido, linhas: linhasProntas(tabela, decidido) };
};
