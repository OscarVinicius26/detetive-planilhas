// Planilhas mais parecidas com as do dia a dia: desconto, um mês em cada coluna, subtotais, formato americano, códigos e textos no meio dos números.
import { cpf, ESTRAGOS, TIPOS } from "./planilhas.mjs";

const NOMES = "Ana Renato Paulo Paula Mário Maria Márcia João Joana Carlos Luísa Bruno Fernanda Antônio Rita Pedro Lucas Lúcia Davi Sara".split(" "), SOBRENOMES = "Silva Souza Lima Rocha Castro Moura Freire Reis Teles Paiva Mendes Lopes Prado Barros Nunes".split(" ");
const pessoas = (s, n) => { const v = new Set(); while (v.size < n) v.add(`${s.um(NOMES)} ${s.um(SOBRENOMES)} ${s.um(SOBRENOMES)}`); return [...v]; };
const dia = (a, m, d) => new Date(Date.UTC(a, m, d)), centavos = v => Math.round((v + 1e-9) * 100) / 100, dois = n => String(n).padStart(2, "0");
const vezes = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const MESES = "Jan Fev Mar Abr Mai Jun Jul Ago Set Out Nov Dez".split(" ");

function cnpj(s) {
  const n = [...vezes(8, () => s.ate(10)), 0, 0, 0, 1];
  for (const p of [[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]]) { const r = n.reduce((x, d, i) => x + d * p[i], 0) % 11; n.push(r < 2 ? 0 : 11 - r); }
  return n.join("").replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
}

export const DIFICEIS = {
  "farmácia"(s, n = s.entre(50, 140)) {
    const itens = [["Dipirona 500 mg", "CX", 8.9], ["Dipirona 1 g", "CX", 14.5], ["Soro fisiológico 500 ml", "UN", 6.75], ["Soro fisiológico 250 ml", "UN", 5.2], ["Luva P", "CX", 32], ["Luva M", "CX", 32], ["Seringa 5 ml", "UN", 0.45], ["Seringa 10 ml", "UN", 0.62], ["Gaze", "PCT", 3.8]];
    let d = 0;
    return [["Entrada", "Item", "Unidade", "Lote", "Validade", "Qtd", "Valor unitário", "Desconto", "Total"], ...vezes(n, () => {
      const [i, u, v] = s.um(itens), q = s.entre(2, 300), desconto = s.um([0, 0, 0.05, 0.1]);
      d += s.r() < 0.5 ? 1 : 0;
      return [dia(2026, 5, 1 + d), i, u, `L${s.entre(10000, 99999)}`, dia(s.entre(2027, 2029), s.ate(12), 28), q, v, desconto, centavos(q * v * (1 - desconto))];
    })];
  },
  "gastos por mês"(s) {
    const setores = s.embaralhar(["Recepção", "Enfermagem", "Farmácia", "Limpeza", "Manutenção", "Cozinha", "Lavanderia", "Laboratório", "Raio-X", "Compras", "Financeiro", "Pessoal", "Informática", "Portaria", "Transporte", "Diretoria"]).slice(0, s.entre(10, 16));
    return [["Setor", ...MESES, "Total"], ...setores.map(x => { const base = s.entre(5, 80) * 100, v = vezes(12, () => centavos(base * (0.8 + s.r() * 0.4))); return [x, ...v, centavos(v.reduce((a, b) => a + b))]; })];
  },
  "contas com subtotal"(s) {
    const t = [["Vencimento", "Fornecedor", "Documento", "Valor", "Juros", "Total"]];
    let geral = 0;
    for (const mes of [6, 7, 8]) {
      let soma = 0;
      for (let i = s.entre(8, 20), d = 1; i; i--, d = Math.min(28, d + s.ate(3))) {
        const v = centavos(80 + s.r() * 2000), j = s.r() < 0.4 ? centavos(v * 0.02) : 0;
        t.push([dia(2026, mes, d), s.um(["Água", "Energia", "Internet", "Gráfica Sol", "Limpa Bem", "Gás"]), `NF ${s.entre(1000, 9999)}`, v, j, centavos(v + j)]);
        soma = centavos(soma + v + j);
      }
      t.push([null, "Subtotal", null, null, null, soma], []);
      geral = centavos(geral + soma);
    }
    return [...t, [null, "Total geral", null, null, null, geral]];
  },
  "computadores"(s, n = s.entre(40, 120)) {
    return [["Patrimônio", "Computador", "Setor", "IP", "Memória", "Windows", "Compra", "Garantia (meses)", "Usuário"], ...vezes(n, i => [
      `0${10250 + i}`, `PC-${s.um(["REC", "ENF", "FAR", "ADM"])}-${dois(i + 1)}`, s.um(["Recepção", "Enfermagem", "Farmácia", "Administração"]), `192.168.${s.um([0, 1])}.${10 + i}`, s.um(["4 GB", "8 GB", "8 GB", "16 GB"]),
      s.um(["10.0.19045", "10.0.22631", "10.0.26100"]), dia(s.entre(2018, 2025), s.ate(12), s.entre(1, 28)), s.um([12, 24, 36]), `${s.um(NOMES)}.${s.um(SOBRENOMES)}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
    ])];
  },
  "exames"(s, n = s.entre(50, 130)) {
    const p = pessoas(s, 40).map(x => [x, cpf(s), dia(s.entre(1940, 2015), s.ate(12), s.entre(1, 28))]);
    let d = 0;
    return [["Coleta", "Paciente", "CPF", "Nascimento", "Exame", "Resultado", "Unidade", "Referência"], ...vezes(n, () => {
      const [e, a, b, u, r] = s.um([["Glicose", 65, 140, "mg/dL", "70 a 99"], ["Creatinina", 0.5, 1.6, "mg/dL", "0,6 a 1,3"], ["TSH", 0.3, 6, "mUI/L", "0,4 a 4,5"], ["Hemoglobina", 10, 18, "g/dL", "12 a 17"]]);
      d += s.r() < 0.4 ? 1 : 0;
      return [dia(2026, 8, 1 + d), ...s.um(p), e, centavos(a + s.r() * (b - a)), u, r];
    })];
  },
  "fornecedores"(s, n = s.entre(25, 70)) {
    return [["Razão social", "CNPJ", "CEP", "UF", "Telefone", "Contato", "Prazo (dias)", "Limite"], ...pessoas(s, n).map(p => [
      `${p.split(" ").slice(1).join(" e ")} ${s.um(["Ltda", "ME", "S.A."])} ${p[0]}`, cnpj(s), `60${s.entre(100, 999)}-${s.entre(100, 999)}`, s.um(["CE", "CE", "CE", "SP", "PE"]), `(${s.um([85, 88, 11])}) 3${s.entre(100, 999)}-${s.entre(1000, 9999)}`, p.split(" ")[0], s.um([15, 30, 45]), s.um([5000, 10000, 20000, 50000]),
    ])];
  },
  "escala"(s) {
    const t = [["Data", "Turno", "Setor", "Plantonista", "Entrada", "Saída", "Horas"]], gente = pessoas(s, 14);
    for (let d = 1; d <= s.entre(12, 28); d++) for (const [turno, a, b, h] of [["Manhã", 7, 13, 6], ["Tarde", 13, 19, 6], ["Noite", 19, 7, 12]]) for (const setor of ["UTI", "Emergência"]) t.push([dia(2026, 9, d), turno, setor, s.um(gente), { hora: a / 24 }, { hora: b / 24 }, h]);
    return t;
  },
  "pesquisa"(s, n = s.entre(40, 120)) {
    return [["Resposta", "Enviada em", "Idade", "Cidade", "Nota do atendimento", "Nota da limpeza", "Média", "Voltaria?", "Comentário"], ...vezes(n, i => {
      const a = s.entre(1, 10), b = s.entre(1, 10);
      return [i + 1, dia(2026, s.entre(3, 5), s.entre(1, 28)), s.entre(16, 88), s.um(["Fortaleza", "Fortaleza", "Fortaleza", "Caucaia", "Pacatuba", "Horizonte", "Itaitinga"]), a, b, (a + b) / 2, s.um(["Sim", "Sim", "Não", "Talvez"]), s.r() < 0.4 ? s.um(["Esperei 40 minutos", "ótimo", "Ótimo atendimento!", "faltou papel no banheiro", "bom", "Muito bom, nota 10"]) : null];
    })];
  },
};

// ---------- a mesma planilha gravada como CSV, do jeito brasileiro ou do americano ----------

const escrita = { br: v => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), us: v => v.toFixed(2) };
export function emCsv(t, jeito) {
  const inteira = t[0].map((_, k) => t.slice(1).every(l => typeof l[k] !== "number" || Number.isInteger(l[k])));
  const celula = (v, k) => {
    if (v === null || v === undefined) return "";
    if (v instanceof Date) { const [a, m, d] = v.toISOString().slice(0, 10).split("-"); return jeito === "us" ? `${m}/${d}/${a}` : `${d}/${m}/${a}`; }
    if (typeof v === "object") { const m = Math.round(v.hora * 1440); return `${dois(Math.floor(m / 60))}:${dois(m % 60)}`; }
    return typeof v === "number" ? inteira[k] ? String(v) : escrita[jeito](v) : (jeito === "us" ? /[,"\n]/ : /[;"\n]/).test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return new TextEncoder().encode(t.map(l => Array.from({ length: t[0].length }, (_, k) => celula(l[k], k)).join(jeito === "us" ? "," : ";")).join("\r\n"));
}

// ---------- estragos que só fazem sentido nestas ----------

const coluna = (t, ...nomes) => nomes.map(n => t[0].indexOf(n)).find(k => k >= 0);
export const ESTRAGOS_DIFICEIS = {
  ...ESTRAGOS,
  "número com um zero a mais"(t, l, s) {
    const k = coluna(t, "Total") === undefined ? undefined : s.um(t[0].map((_, i) => i).filter(i => i < t[0].length - 1 && typeof t[l][i] === "number" && t[l][i] > 1 && t[0][i] !== "Pedido"));
    if (k === undefined) return null;
    t[l][k] = centavos(t[l][k] * 10); return k;
  },
  "CNPJ com número trocado"(t, l, s) {
    const k = coluna(t, "CNPJ");
    if (k === undefined) return null;
    const v = [...t[l][k]], i = s.um([0, 1, 3, 4, 5, 7, 8, 9]);
    v[i] = (+v[i] + s.entre(1, 9)) % 10; t[l][k] = v.join(""); return k;
  },
  "código repetido"(t, l) {
    const k = coluna(t, "Patrimônio", "Resposta", "Matrícula", "Pedido", "Código");
    if (k === undefined || l < 2) return null;
    t[l][k] = t[l - 1][k]; return k;
  },
};

export const TODOS = { ...TIPOS, ...DIFICEIS };
