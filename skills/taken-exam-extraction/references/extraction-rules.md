# Regras de extração

## Transcrição

- Copie o texto **como impresso**, inclusive erros da banca. Não corrija, não resuma, não
  reescreva.
- Sem HTML, Markdown, LaTeX ou tags. Fórmulas em texto simples (`x² + 3x = 10`,
  `3/4`, `R$ 1.250,00`).
- Parágrafos separados por `\n`. Não use `\r`.
- Texto de apoio usado por várias questões: repita-o no enunciado de cada questão, para
  que ela faça sentido sozinha no caderno de erros.
- Trecho ilegível: pergunte à pessoa. Se ela não souber, escreva `[ilegível]` no ponto
  exato e avise na conferência.
- Não inclua cabeçalho, rodapé, número de página, nome do candidato, CPF ou inscrição.

## Marcações

- Uma letra marcada: `"marked": ["C"]`.
- Nada marcado: `"marked": []`.
- Duas ou mais letras (dupla marcação, rasura que deixou duas): todas as letras, ex.
  `["B", "D"]`. O app trata como anulada pela dupla marcação.
- Marcação ambígua (rasura, borracha, seta, círculo fraco, marca fora da bolha):
  **pergunte à pessoa**. Não decida sozinho.
- Se a pessoa informar as marcações por texto ("1-A, 2-C…"), use exatamente o informado.

## Gabarito

- Gabarito oficial definitivo: `OFFICIAL_FINAL`. Preliminar: `OFFICIAL_PRELIMINARY`.
- Questão anulada pela banca: `"answer": {"voided": true}`.
- Sem gabarito oficial: resolva com cuidado, use `UNOFFICIAL` e descreva em
  `answerKeyNote` como o gabarito foi obtido. O app mostra o selo "gabarito não oficial".
- Divergência entre o gabarito oficial e a sua resolução: use o oficial e comente na
  `resolution`.

## Classificação

- Chaves de disciplina e assunto: minúsculas, números e hífen, até 64 (`concordancia`,
  `porcentagem-juros`). Mantenha as mesmas chaves e nomes entre provas da mesma pessoa:
  chave repetida com outro nome é recusada (`CATALOG_CONFLICT`).
- Vínculo canônico: só quando o assunto corresponde de fato ao de `catalog.md`. Na dúvida,
  sem vínculo.
- `theme`: o tema específico da questão, em poucas palavras (opcional).

## Fotos das páginas

- As imagens do pacote são as **fotos originais das páginas** da prova que a pessoa
  enviou: a página inteira, como ela está, com as marcações da pessoa. É a fonte da verdade
  que o app mostra junto da transcrição. Não recorte figuras: elas aparecem na foto.
- Uma foto por página (`page` único). Inclua só páginas com questão; capa, instruções e
  folha de respostas sem questão ficam de fora (foto sem questão é recusada).
- `page` da questão: a página onde ela começa. Questão que continua em outras páginas:
  `sourcePages` com todas, em ordem crescente, começando em `page` (até 10).
- A foto é opcional. Sem a foto, a questão aparece com o aviso "Sem foto da página de
  origem: confira a transcrição com a prova".
- Não edite o conteúdo: sem apagar, retocar, desenhar ou escrever o gabarito. Girar para a
  posição de leitura e reduzir o tamanho são permitidos.
- PNG ou JPEG, até 1 MiB por foto, 8 MiB no total e 120 fotos. Para reduzir: lado maior
  com cerca de 1600 px e JPEG com qualidade 75–85; confira se o texto e as marcações
  continuam legíveis. PDF: converta a página em imagem (`pdftoppm -r 150 -jpeg`).
- Figura, gráfico, tirinha ou tabela desenhada: o texto da questão traz uma descrição curta
  entre colchetes, com os dados necessários para resolver (`[Figura: …]`). Tabela que é só
  texto pode ser transcrita como texto.

## Privacidade e direito autoral

- A prova é material da banca: o pacote é para estudo próprio da pessoa e não deve ser
  publicado, compartilhado ou enviado a repositórios.
- Trabalhe numa pasta privada (no concurso-simulator, `provas-privadas/`, ignorada pelo
  Git).
- Nunca peça ou use login, senha, cookie ou token do app. Quem importa é a pessoa.
