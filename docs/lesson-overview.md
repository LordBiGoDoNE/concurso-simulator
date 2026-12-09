# Visão geral da aula

Spec `lesson-overview` (#298). No início de cada aula, antes do texto completo, há uma
visão geral com o essencial da aula para revisar. O tempo de leitura dela nunca passa
de 15 minutos e é proporcional ao tamanho da aula.

## Como aparece para o estudante

- O bloco "Visão geral da aula" fica no topo da coluna da aula. Ele mostra "Cerca de N
  min de leitura", calculado a 200 palavras por minuto.
- Há um trecho para cada seção de conteúdo, na ordem da aula. O trecho tem título,
  parágrafos curtos e pontos do que cai em prova.
- "Ler a seção completa" leva à seção com o foco nela, sem mudar a rota. A
  navegação é a mesma do sumário lateral (`goToLessonAnchor`).
- "Ir para a aula completa" leva ao início do texto da aula.
- "Recolher visão geral" esconde os trechos. Ao reabrir a aula, o bloco volta
  expandido. Nada é gravado no navegador nem no servidor.
- O bloco fica fora do `<article>` da aula. Assim, o sumário lateral, a posição de
  leitura e a contagem de títulos do texto não mudam.
- Se o resumo de uma aula não existir, falhar ao carregar ou for inválido, a aula
  abre normalmente, sem o bloco e sem mensagem de erro.

## Onde ficam os resumos

Os resumos ficam em `frontend/src/lesson-summaries/<ID>.json`, um por aula, no formato
`lesson-summary/v1`, só em texto puro:

```json
{
  "format": "lesson-summary/v1",
  "topicId": "A07",
  "lessonDigest": "<sha256 do documento, igual a frontend/src/lesson-documents/manifest.json>",
  "sections": [
    {
      "sectionId": "lesson-A07-s9",
      "title": "9. LGPD: …",
      "paragraphs": ["…"],
      "points": ["…"]
    }
  ]
}
```

- `sectionId` é o ID que o sumário da aula dá à seção (`lessonOutline`). Pode ser o
  `id` do bloco no documento ou `leitura-<ID>-<n>`. As seções aparecem na ordem do
  sumário, sem repetir.
- As seções de apoio podem ficar de fora: objetivos, mapa do conteúdo, checklist e
  referências.
- "Pegadinhas e erros frequentes", "Exemplos resolvidos" e "Resumo de prova" também
  são seções de apoio. O resumo pode cobri-las num trecho próprio ou incorporar o
  conteúdo delas aos pontos das seções de conteúdo correspondentes. O que precisa ficar
  são as pegadinhas citadas pela aula (D6), não necessariamente num trecho separado.
- Os documentos nativos das aulas, o compilador e o validador não mudam por causa dos
  resumos.

Código: `frontend/src/lesson-summary.ts` (formato, validação e carregamento) e
`frontend/src/LessonOverview.tsx` (exibição).

## Regras verificadas automaticamente

`frontend/src/lesson-summary.test.ts` confere todos os arquivos de
`lesson-summaries/`:

- **Formato:** o arquivo é válido e todas as seções pertencem ao sumário da aula,
  em ordem.
- **Versão da aula:** `lessonDigest` é igual ao hash da aula no manifesto.
- **Tamanho:** entre 15% e 35% das palavras da aula e no máximo 3.000 palavras
  (15 minutos).
- **Fidelidade (termos numéricos):** cada termo numérico do resumo (número, ordinal,
  número com separador ou barra) aparece no texto da aula como termo inteiro, na mesma
  forma. São termos como `5º`, `9.784/1999` e `10`. A comparação é por termo, não por
  trecho: `5` não passa só porque a aula tem `15` ou `2025`, e `5` não equivale a `5º`.
  Cada termo é conferido isoladamente (`missingNumericTerms`): o par entre a palavra e
  o número ("art. 37", "Lei 9.784/1999", "§ 2º", "30 dias") não é verificado. "art. 37"
  passa se `37` existir em qualquer ponto da aula. Esse par fica coberto pela
  conferência de fidelidade contra a aula (D6).
- **Título:** o `title` de cada trecho é o título da seção no sumário da aula ou uma
  redução dele (`titleMatchesOutline`). A redução usa só palavras desse título, na
  mesma ordem, sem pontuação que ele não tenha e com a mesma pontuação final.
  "Exemplos resolvidos" passa por "Exemplos resolvidos passo a passo". Não passam:
  palavra nova ou trocada, "Art. 205: direito" por "Art. 205 - direito", nem a perda
  do "?" final. Esta regra fica só no teste do acervo: em execução, um título fora
  dela não esconde a visão geral do estudante.

A guarda de fidelidade não prova que o sentido está certo. Por isso cada resumo
também passa por uma conferência humana ou de um segundo revisor contra a aula.

## Quando uma aula muda

Se o documento de uma aula mudar (nova compilação, correção de conteúdo), o hash muda
e o teste de versão da aula falha. Nesse caso:

1. Compare o texto novo com o resumo e ajuste os trechos afetados.
2. Atualize `lessonDigest` com o novo valor do manifesto.
3. Se uma seção mudar de ID, ajuste o `sectionId`.
4. Rode `npm test` no `frontend/`.

## Testes

- `lesson-summary.test.ts`: validação do formato, casos de rejeição e verificação do
  acervo.
- `LessonOverview.test.tsx`: ordem dos trechos, ida à seção e à aula com foco,
  recolher sem gravar e aula sem resumo.
- `e2e/lesson-overview.spec.ts`:
  - A07 a 1440 px e a 360 px, nos dois temas;
  - tempo de no máximo 15 minutos e contraste;
  - ida à seção com rota preservada, pular e recolher;
  - nada gravado;
  - sem rolagem horizontal;
  - aula sem resumo.
