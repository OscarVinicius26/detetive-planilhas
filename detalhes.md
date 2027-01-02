# Detetive de Planilhas: detalhes

[Voltar](README.md)

- **O que ele acha:** contas que não batem (quantidade × preço, desconto, soma dos meses), linhas repetidas, datas que não existem, nomes escritos de jeitos diferentes, CPF e CNPJ inválidos, campos vazios e outros.
- **Quem decide é você:** quando não há certeza do valor correto, ele só aponta. Dá para desfazer.
- **Mês seguinte:** compara duas planilhas e lembra os nomes que você já consertou.
- **Gráficos:** a marca vermelha é o valor de antes dos consertos.

A planilha é lida no próprio navegador. Funciona sem internet, com planilhas de até 300 mil linhas. Não usa inteligência artificial para analisar os dados.

## Como usar

Use o [site](https://oscarvinicius26.github.io/detetive-planilhas/), ou baixe o projeto e abra `index.html`. Não precisa instalar nada. O botão **Testar com um exemplo** abre uma planilha inventada.

## Testes

Com o [Node](https://nodejs.org): `node --test testes/*.test.mjs`

`node testes/medir.mjs` cria planilhas certas, põe um erro em cada uma e mostra quantos o programa achou e quantos consertos estariam errados.

## O que ainda falta

- O arquivo consertado ainda não foi conferido dentro do próprio Excel.
- Não abre o formato antigo `.xls`, só `.xlsx`, `.xlsm` e `.csv`.
- Sempre guarde o arquivo original: a planilha consertada é baixada como um arquivo novo.

As letras Courier Prime, Familjen Grotesk e Kalam são gratuitas, com a licença na pasta `letras`.
