// Cria planilhas inventadas de vários tipos, todas certas, e sabe estragá-las de propósito.
// O sorteio usa semente: o mesmo número cria sempre a mesma planilha.

export function sorteador(semente) {
  let s = semente * 7919 + 17;
  const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const ate = n => Math.floor(r() * n);
  return { r, ate, um: v => v[ate(v.length)], entre: (a, b) => a + ate(b - a + 1), embaralhar: v => v.map(x => [r(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]) };
}

const NOMES = "Ana Renato Renata Paulo Paula Mário Maria Márcio Márcia João Joana Carlos Carla Luís Luísa Bruno Bruna Fernando Fernanda Antônio Rita Tereza Pedro Lucas Lúcia Davi Sara Caio Igor Iara".split(" ");
const SOBRENOMES = "Silva Souza Lima Rocha Castro Moura Freire Reis Teles Paiva Mendes Lopes Prado Barros Nunes Farias Gomes Pinto Araújo Alves Dias Campos".split(" ");
const CIDADES = ["Fortaleza", "Caucaia", "Maracanaú", "Eusébio", "Aquiraz", "Sobral", "Juazeiro do Norte", "Crato", "São Paulo", "Santos"];
const pessoas = (s, n) => { const v = new Set(); while (v.size < n) v.add(`${s.um(NOMES)} ${s.um(SOBRENOMES)}${s.r() < 0.3 ? " " + s.um(SOBRENOMES) : ""}`); return [...v]; };
const dia = (a, m, d) => new Date(Date.UTC(a, m, d));
const centavos = v => Math.round(v * 100) / 100;
const semAcento = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function cpf(s) {
  const n = Array.from({ length: 9 }, () => s.ate(10));
  for (const t of [10, 11]) { const r = n.reduce((x, d, i) => x + d * (t - i), 0) % 11; n.push(r < 2 ? 0 : 11 - r); }
  return n.join("").replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

export const TIPOS = {
  vendas(s, n = s.entre(40, 160)) {
    const produtos = s.embaralhar([["Camisa P", 39.9], ["Camisa M", 39.9], ["Camisa G", 42.9], ["Papel A4", 29.9], ["Papel A3", 48.5], ["Caneta azul", 2.5], ["Caneta preta", 2.5], ["Tênis 38", 189.9], ["Tênis 39", 189.9], ["Boné", 35], ["Meia", 12.9], ["Meias kit", 32]]).slice(0, s.entre(6, 12));
    const clientes = pessoas(s, s.entre(10, 25)).map(c => [c, s.um(CIDADES)]);
    let d = 0;
    return [["Pedido", "Data", "Cliente", "Cidade", "Produto", "Qtd", "Preço", "Total"], ...Array.from({ length: n }, (_, i) => {
      d += s.r() < 0.4 ? 1 : 0;
      const [c, cid] = s.um(clientes), [p, v] = s.um(produtos), q = s.entre(1, 9);
      return [1000 + i, dia(2026, 2, 1 + d), c, cid, p, q, v, centavos(q * v)];
    })];
  },
  funcionarios(s, n = s.entre(30, 90)) {
    const cargos = [["Vendedor", 1850], ["Vendedora", 1850], ["Caixa", 1700], ["Gerente", 4200], ["Estoquista", 1650], ["Motorista", 2300]];
    return [["Matrícula", "Nome", "CPF", "E-mail", "Telefone", "Admissão", "Cargo", "Salário"], ...pessoas(s, n).map((nome, i) => {
      const [cargo, salario] = s.um(cargos);
      return [200 + i, nome, cpf(s), `${semAcento(nome).toLowerCase().replace(/ /g, ".")}@${s.um(["gmail.com", "hotmail.com", "empresa.com.br", "yahoo.com.br", "outlook.com"])}`, `(85) 9${s.entre(1000, 9999)}-${s.entre(1000, 9999)}`, dia(s.entre(2004, 2026), s.ate(12), s.entre(1, 28)), cargo, salario];
    })];
  },
  estoque(s, n = s.entre(25, 80)) {
    const coisas = ["Parafuso", "Porca", "Arruela", "Prego", "Broca", "Lixa", "Fita", "Cabo", "Tomada", "Lâmpada"], medidas = ["3mm", "4mm", "5mm", "6mm", "8mm", "10mm", "12mm", "15mm"];
    const itens = s.embaralhar(coisas.flatMap(c => medidas.map(m => `${c} ${m}`))).slice(0, n);
    return [["Código", "Item", "Prateleira", "Entrada", "Saída", "Saldo", "Custo", "Valor em estoque"], ...itens.map((item, i) => {
      const e = s.entre(20, 400), sai = s.entre(1, 19), custo = centavos(0.2 + s.r() * 30);
      return [`IT-${String(i + 1).padStart(4, "0")}`, item, `${s.um(["A", "B", "C"])}${s.entre(1, 9)}`, e, sai, e - sai, custo, centavos((e - sai) * custo)];
    })];
  },
  consultas(s, n = s.entre(40, 140)) {
    const medicos = pessoas(s, 6).map(m => [`Dr(a). ${m}`, s.um(["Clínica geral", "Pediatria", "Ortopedia", "Cardiologia"])]), pacientes = pessoas(s, 60);
    let d = 0;
    return [["Data", "Hora", "Paciente", "Idade", "Médico", "Especialidade", "Situação", "Observação"], ...Array.from({ length: n }, () => {
      d += s.r() < 0.3 ? 1 : 0;
      const [m, e] = s.um(medicos);
      return [dia(2026, 7, 3 + d), { hora: s.entre(16, 34) / 48 }, s.um(pacientes), s.entre(1, 89), m, e, s.um(["Realizada", "Realizada", "Realizada", "Cancelada", "Faltou"]), s.r() < 0.2 ? s.um(["Retorno em 30 dias", "Trazer exames", "Alergia a dipirona"]) : null];
    })];
  },
  notas(s, n = s.entre(25, 60)) {
    const alunos = pessoas(s, n).sort();
    return [["Aluno", "Turma", "Trabalho", "Prova", "Soma", "Faltas", "Resultado"], ...alunos.map(a => {
      const t = s.entre(0, 8) / 2, p = s.entre(2, 12) / 2;
      return [a, s.um(["1º A", "1º B", "2º A"]), t, p, t + p, s.ate(12), t + p >= 6 ? "Aprovado" : "Reprovado"];
    })];
  },
  extrato(s, n = s.entre(40, 120)) {
    let saldo = 5000, d = 0;
    return [["Data", "Histórico", "Entrada", "Saída", "Saldo"], ...Array.from({ length: n }, () => {
      d += s.r() < 0.5 ? 1 : 0;
      const entra = s.r() < 0.4, v = centavos(10 + s.r() * 900);
      saldo = centavos(saldo + (entra ? v : -v));
      return [dia(2026, 0, 2 + d), s.um(entra ? ["Pix recebido", "Depósito", "Venda no cartão"] : ["Conta de luz", "Conta de água", "Fornecedor", "Aluguel", "Pix enviado", "Tarifa"]), entra ? v : null, entra ? null : v, saldo];
    })];
  },
};

// ---------- estragar ----------

const br = v => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const data = (d, f) => { const [a, m, x] = d.toISOString().slice(0, 10).split("-"); return f.replace("a", a).replace("m", m).replace("d", x); };
const col = (t, nome) => t[0].indexOf(nome);
const colunaDe = (t, serve) => t[0].map((_, j) => j).filter(j => t.slice(1).filter(l => serve(l[j])).length > (t.length - 1) * 0.7);

// Cada estrago muda uma linha e devolve a coluna mexida, ou null se não serve para esta planilha.
export const ESTRAGOS = {
  "total errado"(t, l, s) {
    const j = [col(t, "Total"), col(t, "Valor em estoque"), col(t, "Soma")].find(x => x >= 0);
    if (j === undefined) return null;
    t[l][j] = centavos(t[l][j] + s.um([1, 9, 10, -9, 27])); return j;
  },
  "preço com vírgula fora do lugar"(t, l) {
    const j = col(t, "Preço"), z = col(t, "Total");
    if (j < 0 || t.slice(1).filter(x => x[4] === t[l][4]).length < 5) return null;
    t[l][j] = centavos(t[l][j] * 10); t[l][z] = centavos(t[l][z] * 10); return j;
  },
  "número como texto"(t, l, s) {
    const j = s.um(colunaDe(t, v => typeof v === "number" && !Number.isInteger(v)));
    if (j === undefined || typeof t[l][j] !== "number") return null;
    t[l][j] = s.um([v => v.toFixed(2), v => br(v), v => "R$ " + br(v), v => br(v) + " un"])(t[l][j]); return j;
  },
  "data em outro formato"(t, l, s) {
    const j = s.um(colunaDe(t, v => v instanceof Date));
    if (j === undefined) return null;
    t[l][j] = data(t[l][j], s.um(["a-m-d", "d.m.a", "d-m-a"])); return j;
  },
  "data que não existe"(t, l, s) {
    const j = s.um(colunaDe(t, v => v instanceof Date));
    if (j === undefined) return null;
    // um dedo errado no dia: 21/04 vira 31/04, 30/04 vira 31/04, 10/02 vira 30/02
    let novo, ultimo;
    for (let vez = 0; ; vez++) {
      const d = t[l][j].getUTCDate();
      ultimo = new Date(Date.UTC(t[l][j].getUTCFullYear(), t[l][j].getUTCMonth() + 1, 0)).getUTCDate();
      novo = d === ultimo ? d + 1 : 30 + d % 10;
      if (novo > ultimo && novo <= 31) break;
      if (vez > 90) return null;
      for (const linha of t.slice(1)) linha[j]?.setUTCDate(linha[j].getUTCDate() + 1); // empurra a coluna toda até cair num dia que serve
    }
    t[l][j] = data(t[l][j], `${novo}/m/a`); return j;
  },
  "data mal digitada"(t, l, s) {
    const j = s.um(colunaDe(t, v => v instanceof Date));
    if (j === undefined) return null;
    const certa = data(t[l][j], "d/m/a");
    t[l][j] = s.um([
      v => v.replace("/", ""), v => v.slice(0, 5) + v.slice(6), v => v.replace("/", "//"), v => v.replace(/\//g, ""), v => v.replace("/20", "/02"), v => v.slice(0, -1),
      v => v.replace("0", "O"), v => v + v.at(-1), v => v.slice(0, 6) + "0" + v.slice(6), v => v.replace("/", ";"), v => "7" + v.slice(1),
    ])(certa);
    return j;
  },
  "número mal digitado"(t, l, s) {
    const j = s.um(colunaDe(t, v => typeof v === "number" && !Number.isInteger(v)));
    if (j === undefined || typeof t[l][j] !== "number") return null;
    const v = br(t[l][j]);
    t[l][j] = s.um([v.replace(",", ",,"), v.replace(",", " ,"), v.replace(/0/, "O"), v.replace(/\./g, "").replace(/(\d)(\d,)/, "$1.$2"), v.replace(",", "."), v + ",", "R$" + v + "."]); return j;
  },
  "texto no lugar do total"(t, l) {
    const j = [col(t, "Total"), col(t, "Valor em estoque"), col(t, "Soma")].find(x => x >= 0);
    if (j === undefined) return null;
    t[l][j] = "conferir"; return j;
  },
  "ano errado"(t, l) {
    const j = colunaDe(t, v => v instanceof Date)[0];
    if (j === undefined || t[0][j] === "Admissão") return null;
    t[l][j] = new Date(Date.UTC(2062, t[l][j].getUTCMonth(), t[l][j].getUTCDate())); return j;
  },
  "nome em maiúsculas ou sem acento"(t, l, s) {
    const j = [col(t, "Cidade"), col(t, "Especialidade"), col(t, "Cargo"), col(t, "Histórico")].find(x => x >= 0);
    if (j === undefined || t.slice(1).filter(x => x[j] === t[l][j]).length < 4) return null;
    const antes = t[l][j], novo = s.um([v => v.toUpperCase(), v => v.toLowerCase(), semAcento])(antes);
    if (novo === antes) return null;
    t[l][j] = novo; return j;
  },
  "letra trocada no nome"(t, l, s) {
    const j = [col(t, "Cidade"), col(t, "Especialidade"), col(t, "Cargo"), col(t, "Histórico")].find(x => x >= 0);
    if (j === undefined || t[l][j].length < 6 || t.slice(1).filter(x => x[j] === t[l][j]).length < 6) return null;
    const v = [...t[l][j]], i = s.entre(2, v.length - 3);
    if (v[i] === v[i + 1] || v[i] === " " || v[i + 1] === " ") return null;
    [v[i], v[i + 1]] = [v[i + 1], v[i]]; t[l][j] = v.join(""); return j;
  },
  "linha repetida"(t, l) { t.splice(l + 1, 0, [...t[l]]); return -1; },
  "célula vazia"(t, l, s) {
    const j = s.um(t[0].map((_, k) => k).filter(k => t.slice(1).every(x => x[k] !== null && x[k] !== undefined)));
    if (j === undefined) return null;
    t[l][j] = null; return j;
  },
  "CPF com número trocado"(t, l, s) {
    const j = col(t, "CPF");
    if (j < 0) return null;
    const v = [...t[l][j]], i = s.um([0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13]);
    v[i] = (+v[i] + s.entre(1, 9)) % 10; t[l][j] = v.join(""); return j;
  },
  "e-mail errado"(t, l, s) {
    const j = col(t, "E-mail");
    if (j < 0) return null;
    t[l][j] = s.um([v => v.replace("@", ""), v => v.replace("@gmail", "@gmial").replace("@hotmail", "@hotmal").replace("@outlook", "@outlok").replace("@yahoo", "@yaho").replace("@empresa", "@@empresa"), v => v.replace(/\.com.*/, ".con"), v => v.replace("@", " @")])(t[l][j]); return j;
  },
};
