// Grava a planilha de exemplo como arquivo: node testes/gravar-exemplo.mjs
import { writeFileSync } from "node:fs";
import { arquivoDeExemplo } from "./carregar.mjs";
writeFileSync(new URL("../exemplos/vendas-novembro.xlsx", import.meta.url), await arquivoDeExemplo());
