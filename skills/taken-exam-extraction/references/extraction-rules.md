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

## Imagens

- Inclua imagem quando a questão depende dela (figura, gráfico, tirinha, tabela desenhada,
  mapa). Tabela que é só texto pode ser transcrita como texto.
- Recorte só a área da figura. Sem recorte possível, use a página inteira.
- PNG para desenhos e gráficos; JPEG para fotos. Até 1 MiB cada (reduza para ~1200 px de
  largura se passar) e 8 MiB no total.
- `description`: descreva o que a imagem mostra e os dados necessários para resolver, como
  se a pessoa não pudesse vê-la.
- Imagem de alternativa vai no bloco da alternativa; de resolução, no bloco da resolução.

## Privacidade e direito autoral

- A prova é material da banca: o pacote é para estudo próprio da pessoa e não deve ser
  publicado, compartilhado ou enviado a repositórios.
- Trabalhe numa pasta privada (no concurso-simulator, `provas-privadas/`, ignorada pelo
  Git).
- Nunca peça ou use login, senha, cookie ou token do app. Quem importa é a pessoa.
