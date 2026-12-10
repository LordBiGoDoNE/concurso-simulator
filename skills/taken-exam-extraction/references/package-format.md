# Formato `taken-exam-package/v1`

Corpo aceito por `POST /api/v1/me/taken-exams` (área **Minhas provas**, conta logada).
O JSON Schema está em `taken-exam-package.v1.schema.json`; este texto traz também as regras
que o schema não expressa. O servidor e `scripts/taken_exam_package.py` aplicam as mesmas
regras.

## Estrutura

```json
{
  "format": "taken-exam-package/v1",
  "exam": {
    "key": "prefeitura-x-2026-auxiliar",
    "title": "Prova objetiva",
    "contest": "Concurso Prefeitura X 01/2026",
    "board": "Banca Y",
    "year": 2026,
    "role": "Auxiliar Administrativo",
    "appliedOn": "2026-11-29",
    "canonicalRoleId": "assistente-administrativo",
    "answerKeySource": "OFFICIAL_PRELIMINARY",
    "answerKeyNote": "Gabarito preliminar publicado em 30/11."
  },
  "disciplines": [
    { "key": "portugues", "name": "Língua Portuguesa", "canonicalDisciplineId": "portugues" }
  ],
  "subjects": [
    { "key": "crase", "disciplineKey": "portugues", "name": "Crase", "canonicalTopicId": "P10" }
  ],
  "questions": [
    {
      "number": 1,
      "subjectKey": "crase",
      "theme": "Crase antes de palavra feminina",
      "page": 2,
      "sourcePages": [2, 3],
      "statement": "…",
      "alternatives": [
        { "letter": "A", "text": "…" },
        { "letter": "B", "text": "…" }
      ],
      "answer": { "letter": "A" },
      "marked": ["B"],
      "declaredOutcome": "WRONG",
      "resolution": "Resolução gerada por IA: …"
    }
  ],
  "images": [
    { "page": 2, "sha256": "<64 hexadecimais>", "mediaType": "image/jpeg", "base64": "<Base64>" }
  ]
}
```

## Campos

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `format` | sim | exatamente `taken-exam-package/v1` |
| `exam.key` | sim | `^[a-z0-9][a-z0-9-]{0,63}$`; identifica a prova na conta |
| `exam.title`, `contest`, `board`, `role` | sim | texto de 1 a 200 caracteres |
| `exam.year` | sim | inteiro de 1900 a 2100 |
| `exam.appliedOn` | não | data `AAAA-MM-DD` existente no calendário, de `0001-01-01` a `9999-12-31` (`2026-02-30` e `0000-01-01` são recusados) |
| `exam.canonicalRoleId` | não | cargo de `catalog.md`; usado no simulado de reforço |
| `exam.answerKeySource` | sim | `OFFICIAL_FINAL`, `OFFICIAL_PRELIMINARY` ou `UNOFFICIAL` |
| `exam.answerKeyNote` | não | 1 a 2.000 caracteres |
| `disciplines[]` | sim | 1 a 20; `key` única, `name` 1–200, `canonicalDisciplineId` opcional |
| `subjects[]` | sim | 1 a 200; `key` única, `disciplineKey` declarada, `name` 1–200, `canonicalTopicId` opcional |
| `questions[]` | sim | 1 a 200 |
| `questions[].number` | sim | 1 a 999, sem repetição |
| `questions[].subjectKey` | sim | assunto declarado |
| `questions[].theme` | não | 1 a 200 caracteres |
| `questions[].page` | não | inteiro de 1 a 9.999; página onde a questão começa |
| `questions[].sourcePages` | não | 1 a 10 páginas em ordem crescente, sem repetição, a primeira igual a `page` (exige `page`); padrão: `[page]` |
| `questions[].statement` | sim | texto de 1 a 20.000 |
| `questions[].alternatives[]` | sim | 2 a 10; `letter` `^[A-Z]$` única; `text` de 1 a 10.000 |
| `questions[].answer` | sim | `{"letter": "X"}` (letra das alternativas) ou `{"voided": true}` |
| `questions[].marked` | sim | 0 a n letras das alternativas, sem repetição |
| `questions[].declaredOutcome` | não | se presente, igual ao resultado calculado |
| `questions[].resolution` | não | texto de 1 a 20.000 |
| `images[]` | sim | 0 a 120 fotos de página `{ "page", "sha256", "mediaType", "base64" }` |
| `images[].page` | sim | 1 a 9.999, única no pacote, página de alguma questão (`page`/`sourcePages`) |

**Textos da questão:** enunciado, alternativas e resolução são texto puro e não vazio. Não
há imagens dentro do texto: figura, gráfico ou tabela desenhada aparece na foto da página,
e o texto traz uma descrição curta entre colchetes.

**Fotos das páginas:** cada item de `images` é a foto original de uma página da prova,
fonte da verdade da transcrição. A questão se liga às fotos das suas páginas (`sourcePages`,
ou `[page]`) que existirem no pacote; o app as mostra com o rótulo "Página N" e a descrição
"Foto da página N da prova". A foto é opcional: a questão sem nenhuma foto aparece com o
aviso "Sem foto da página de origem: confira a transcrição com a prova". Foto de página sem
nenhuma questão é recusada, porque ficaria guardada sem que o app pudesse mostrá-la.

## Resultado calculado

| Gabarito | Marcação | Resultado |
| --- | --- | --- |
| `{"voided": true}` | qualquer | `VOIDED_BY_BOARD` (fora do percentual e do caderno) |
| letra | nenhuma | `BLANK` |
| letra | duas ou mais | `ANNULLED_MULTIPLE_MARK` |
| letra | uma, igual | `CORRECT` |
| letra | uma, diferente | `WRONG` |

`WRONG`, `BLANK` e `ANNULLED_MULTIPLE_MARK` entram no caderno de erros.

## Regras gerais

- **JSON:** UTF-8 sem BOM; sem campos extras nem duplicados; sem `null` (omita o campo
  opcional); profundidade até 32; arquivo até 12 MiB.
- **Textos:** sem HTML ou outra marcação. Sem caracteres de controle: U+0000–U+001F e
  U+007F–U+009F (C0, DEL e C1) são recusados, exceto `\n` (U+000A) e `\t` (U+0009); logo
  `\r` é recusado, inclusive em quebras `\r\n` (use só `\n`). Limites contados em unidades
  UTF-16 (um emoji fora do plano básico conta 2). Campo de texto opcional, se presente,
  não pode ser vazio: omita-o.
- **Texto vazio:** texto só com espaços conta como vazio. Espaço é qualquer caractere de
  `str.isspace()` do Python, inclusive os sem quebra: U+0009–U+000D, U+001C–U+0020,
  U+0085, U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F e U+3000. Esses
  caracteres continuam permitidos dentro de um texto com outro conteúdo.
- **Catálogo:** toda disciplina tem assunto e todo assunto tem questão. Se o assunto tem
  `canonicalTopicId`, a disciplina dona precisa ter o `canonicalDisciplineId` desse tópico.
- **Fotos:** só PNG e JPEG (conferidos pelos primeiros bytes); até 1 MiB cada e 8 MiB no
  total; Base64 canônico (sem quebras de linha, com `=` de preenchimento); `sha256` é o
  SHA-256 dos bytes; a mesma foto (mesmo `sha256`) não pode valer para duas páginas.
- **Cota:** até 30 provas por conta.

## Importação e respostas do app

- **Mesmo pacote de novo** (mesmo digest): responde 200 com `replayed: true`, sem duplicar.
- **Mesma `exam.key` com conteúdo diferente:** 409 `EXAM_ALREADY_IMPORTED`. Para corrigir,
  exclua a prova no app e importe de novo.
- **Assunto ou disciplina com a mesma chave e outro nome ou vínculo** numa prova anterior:
  409 `CATALOG_CONFLICT` com as chaves. Use os mesmos valores ou outra chave.
- **Pacote fora das regras:** 400 `INVALID_PACKAGE` com o motivo.

## Digest

O digest é o SHA-256 do **JSON canônico** do pacote validado: chaves ordenadas por código,
sem espaços, UTF-8 sem escapar caracteres não ASCII, e cada foto representada só por
`mediaType`, `page` e `sha256`. Os vetores de referência estão em
`taken-exam-digest-vectors.json`. Os casos de borda que o script e o app precisam aceitar
ou recusar igualmente estão em `taken-exam-parity-cases.json`.

**Escape de strings no JSON canônico.** Como o pacote validado não tem outros caracteres
de controle, só quatro caracteres são escapados:

| Caractere | Escrito como |
| --- | --- |
| `"` | `\"` |
| `\` | `\\` |
| quebra de linha (U+000A) | `\n` |
| tabulação (U+0009) | `\t` |

Todo o resto sai literal, em UTF-8: acentos, emoji (sem pares `\uXXXX`), U+2028 e U+2029,
e `/` (nunca `\/`). Inteiros saem sem zeros à esquerda nem expoente. O vetor
`minimo-com-escapes` cobre aspas, barra invertida, `\n`, `\t`, acentos, emoji, U+2028 e `/`.
