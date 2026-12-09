# Design

## Contexto

- **Aulas:** as 51 aulas são documentos `native-lesson` em
  `frontend/src/lesson-documents/<ID>.json`, carregados por `loadNativeLesson`
  (`frontend/src/native-lesson.ts`) com o padrão de `import.meta.glob` com `?url`
  e `fetch`.
- **Manifesto:** `frontend/src/lesson-documents/manifest.json` guarda o sha256 de
  cada documento.
- **Sumário:** `lessonOutline()` (`frontend/src/lesson-outline.ts`) deriva uma
  entrada por seção, com um ID estável: o `id` do bloco ou `leitura-<ID>-<n>`.
- **Navegação:** `goToLessonAnchor` (`frontend/src/LessonOutlineNav.tsx`) leva a uma
  âncora com foco, sem mudar a rota.

## D1. Formato `lesson-summary/v1`

Um arquivo JSON por aula em `frontend/src/lesson-summaries/<ID>.json`, só texto:

```json
{
  "format": "lesson-summary/v1",
  "topicId": "A07",
  "lessonDigest": "<sha256 do documento da aula, igual ao manifesto>",
  "sections": [
    { "sectionId": "lesson-A07-s9", "title": "9. LGPD: alcance e conceitos do art. 5º",
      "paragraphs": ["…"], "points": ["…"] }
  ]
}
```

- **Texto puro:** sem HTML nem marcação, para não abrir um segundo caminho de conteúdo
  rico. Ênfase só pela estrutura (parágrafos e pontos).
- **`sectionId`:** precisa ser um ID de seção de `lessonOutline()` da mesma aula.
  As seções aparecem na ordem do sumário, sem repetir.
- **Seções puladas:** as de apoio podem ficar de fora (objetivos, mapa do conteúdo,
  referências, checklist).
- **Pegadinhas, exemplos e resumo de prova:** "Pegadinhas e erros frequentes",
  "Exemplos resolvidos" e "Resumo de prova" também são seções de apoio. O resumo pode
  cobri-las num trecho próprio ou incorporar o conteúdo delas aos pontos das seções de
  conteúdo correspondentes. O que precisa ficar são as pegadinhas citadas pela aula
  (D6), não necessariamente num trecho separado. Interpretação a confirmar pelo usuário
  no pacote final.
- **`title`:** é o título que a visão geral mostra. Pode encurtar o título da seção.

## D2. Validação (`parseLessonSummary`)

Função pura que recebe o JSON e o documento da aula. Devolve o resumo tipado ou
rejeita com motivo.

- **Formato e identidade:** `format` e `topicId` corretos.
- **Seções:** cada `sectionId` pertence ao sumário, em ordem crescente e sem repetir.
  `title` e cada parágrafo e ponto são strings não vazias. Há pelo menos uma seção.
- **Tempo:** palavras contadas por espaços; tempo = palavras / 200, arredondado para
  cima.

Regras que dependem do acervo, verificadas no Vitest sobre os 51 arquivos e não em
tempo de execução:

- `lessonDigest` igual ao valor do manifesto para a aula;
- tamanho entre 15% e 35% das palavras do texto da aula e no máximo 3.000 palavras;
- **guarda de fidelidade:** todo termo numérico do resumo existe como termo inteiro no
  texto normalizado da aula. Contam números com ou sem separador de milhar ou decimal,
  com barra e ordinais como "5º" e "1ª". Em "art. 5º", "Lei 9.784/1999" e "§ 2º", a
  guarda confere só o termo numérico ("5º", "9.784/1999", "2º"), isoladamente; o par
  com a palavra (artigo, lei, parágrafo, prazo) não é verificado automaticamente.

A guarda não prova fidelidade semântica nem o par entre referência e número. O
complemento é a conferência por um segundo agente e pelo revisor (D6).

## D3. Carregamento

`loadLessonSummary(topicId, signal)` segue `loadNativeLesson`: usa
`import.meta.glob('./lesson-summaries/[A-Z][0-9][0-9].json', { query: '?url' })`,
`fetch` com `credentials: 'omit'` e validação.

- **Carregamento independente:** a aula renderiza sem esperar o resumo.
- **Falha silenciosa:** se o resumo não existir ou falhar na rede ou na validação, a
  visão geral simplesmente não aparece. Não há mensagem de erro, porque a aula
  completa continua disponível.
- **Troca de aula:** o carregamento é cancelado com `AbortController`.

## D4. Exibição (`LessonOverview`)

- **Posição:** no topo da coluna da aula, antes do `<article>` e fora dele. Assim o
  sumário derivado, a contagem de `h2` do texto e o acompanhamento da rolagem não
  mudam.
- **Layout:** em tela larga, a coluna da aula passa a ser um invólucro
  `.lesson-column` (visão geral + `article`), ao lado do sumário lateral. Até
  1100 px, a largura toda.
- **Estrutura:** `section` rotulada por `h2` "Visão geral da aula". Em cada trecho:
  - `h3` com o título;
  - parágrafos e lista de pontos;
  - botão "Ler a seção completa", que chama `goToLessonAnchor(sectionId)`.
- **Cabeçalho:**
  - "Cerca de N min de leitura";
  - botão "Ir para a aula completa", que leva ao início do `article` com foco;
  - botão de recolher e expandir com `aria-expanded` e `aria-controls`.
  O bloco abre expandido e nada é gravado.
- **Estilos:** tokens dos dois temas em `lessons.css`, contraste de pelo menos 4,5 e
  nenhuma rolagem horizontal a partir de 360 px.

## D5. Sumário lateral

Sem mudança no sumário. Enquanto a visão geral está na tela, a posição de leitura
fica na primeira seção, pela regra "antes do primeiro bloco" do D3 da spec anterior.

## D6. Produção do conteúdo

- **Redação:** por subagentes, em lotes de 3 a 5 aulas, a partir do documento da
  aula.
  - Instrução fixa: resumir somente o que está na aula, um trecho por seção, na
    ordem.
  - Preservar exatamente artigos, prazos, números, exceções e as pegadinhas citadas
    pela própria aula.
  - Orçamento: o menor valor entre 3.000 palavras e 30% das palavras da aula.
- **Conferência:** um segundo agente compara resumo e aula e aponta qualquer
  afirmação sem apoio no texto. O `finding-fixer` corrige.
- **Revisão:** o `group-reviewer` de cada grupo de conteúdo confere uma amostra de
  fidelidade, além da guarda automática do D2.
- **Ordem:** A01–A08, depois P, I e M, depois S01–S11. Os resumos ficam disponíveis no
  app local por lote, para o estudo do usuário antes da prova. A habilitação local
  não é aceite final.

## D7. Testes de geometria

`native-lessons.spec.ts` passa a medir a coluna `.lesson-column`. A aula fica ao lado
do sumário em tela larga e com a largura toda em tela estreita, sem rolagem
horizontal nas 51 aulas.

## Riscos

- **Resumo impreciso:** mitigado pela guarda de números e referências, pela
  conferência por um segundo agente, pela revisão por amostra e pelo teste do
  usuário. Na dúvida, o resumo omite em vez de afirmar.
- **Aula alterada depois:** o `lessonDigest` faz o teste falhar e obriga a revisão do
  resumo.
- **Prazo até domingo:** as aulas do cargo da prova vêm primeiro, e a habilitação
  local por lote permite estudar antes do merge.
