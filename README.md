# Detetive de Planilhas

Acha erros em planilhas de Excel e CSV, mostra a prova e conserta só o que você confirmar.

![Planilha com os erros circulados e a lista de pistas](telas/pistas.png)

- **O que ele acha:** contas que não batem (quantidade × preço, desconto, soma dos meses), linhas repetidas, datas que não existem, nomes escritos de jeitos diferentes, CPF e CNPJ inválidos, campos vazios e outros.
- **Quem decide é você:** quando não há certeza do valor correto, ele só aponta.
- **Desfazer e conferir:** o resultado lista tudo o que mudou, com o antes e o agora.
- **Mês seguinte:** compara duas planilhas e lembra os nomes que você já consertou.

![Totais por cidade e por dia, com a marca de como estavam antes dos consertos](telas/graficos.png)

A planilha é lida no próprio navegador e não sai do computador. Funciona sem internet, com planilhas de até 300 mil linhas. Não usa inteligência artificial para analisar os dados.

## Como usar

Baixe o projeto e abra `index.html`. Não precisa instalar nada. O botão **Testar com um exemplo** abre uma planilha inventada.

Testes, com o [Node](https://nodejs.org): `node --test testes/*.test.mjs`

`node testes/medir.mjs` cria planilhas certas, põe um erro em cada uma e mostra quantos o programa achou e quantos consertos estariam errados.

As letras Courier Prime, Familjen Grotesk e Kalam são gratuitas, com a licença na pasta `letras`.

## O que ainda falta

- O arquivo consertado ainda não foi conferido dentro do próprio Excel.
- Não abre o formato antigo `.xls`, só `.xlsx`, `.xlsm` e `.csv`.
- Sempre guarde o arquivo original: a planilha consertada é baixada como um arquivo novo.
