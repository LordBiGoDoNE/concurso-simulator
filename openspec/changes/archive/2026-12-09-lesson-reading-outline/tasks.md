# Tasks

Issue: [#292](https://github.com/LordBiGoDoNE/concurso-simulator/issues/292).
Épica: `epic/lesson-reading-outline`. Spec formalizada em 2026-12-09.
Implementação autorizada em 2026-12-09 (grupos 1–4); teste local pelo usuário:
sim. Merges dependem da aprovação do pacote final.

Cada grupo é um PR em rascunho, encadeado sobre o anterior: o grupo 2 usa o sumário
e as âncoras do grupo 1, e o grupo 3 reaproveita o componente e a posição atual do
grupo 2. Em cada grupo: testes do projeto (Vitest, lint, typecheck, Playwright
afetado), CI local via `act` e revisão por grupo antes de abrir o PR.

## 1. Sumário derivado e âncoras do leitor

- [x] 1.1 Criar `lessonOutline(document)` (D1) num módulo próprio do frontend:
  entradas por bloco de primeiro nível com o texto do `h2`, subentradas pelos `h3`.
- [x] 1.2 Atribuir no `NativeLesson.tsx` as âncoras do leitor (D2): reaproveitar o
  `id` existente do bloco ou usar `leitura-<ID>-<i>` / `leitura-<ID>-<i>-<j>`,
  sem mudar o documento nem o validador.
- [x] 1.3 Testes Vitest: as 51 aulas geram uma entrada por bloco e subentradas na
  ordem dos `h3`; âncoras únicas na página e sem colisão com IDs `lesson-<ID>-`;
  JSON das aulas inalterados (verificação de reprodutibilidade do compilador passa).

## 2. Sumário lateral e acompanhamento da rolagem — depende de 1

- [x] 2.1 Função pura de posição atual (D3): seção e subtítulo a partir das posições
  e da linha de leitura, incluindo início e fim da página; testes Vitest.
- [x] 2.2 Componente do sumário com `nav` rotulado, `aria-current="location"`,
  expansão só da seção atual e ida ao destino com foco, sem mudar a rota (D6).
- [x] 2.3 Ouvinte de rolagem passivo com `requestAnimationFrame`, `resize` e
  recálculo ao carregar; remoção ao desmontar e ao trocar de aula.
- [x] 2.4 Layout em duas colunas acima de 1100 px com sumário `sticky` e rolagem
  própria que mantém a entrada atual visível sem mover a página (D4); estilos com os
  tokens dos dois temas em `lessons.css`.
- [x] 2.5 Playwright em 1440 px com a A07: rolar para baixo e para cima e conferir a
  seção e o subtítulo marcados, fim da página, ida por clique com foco e rota
  preservada, temas claro e escuro.
- [x] 2.6 Ajustar a verificação de geometria de `native-lessons.spec.ts` ao layout com
  sumário (D7), mantendo a cobertura das 51 aulas sem rolagem horizontal.

## 3. Sumário em telas estreitas e documentação — depende de 2

- [x] 3.1 Botão "Sumário da aula" com a seção atual e painel sobreposto até 1100 px
  (D5): `aria-expanded`/`aria-controls`, Esc com retorno do foco, clique fora e
  fechamento ao escolher destino; `scroll-margin-top` nos alvos.
- [x] 3.2 Playwright em 360 e 390 px: posição no botão e no painel, teclado, nenhuma
  rolagem horizontal nas 51 aulas.
- [x] 3.3 Confirmar que nada é gravado (sem `localStorage`, `sessionStorage` nem
  requisição à API ao rolar ou navegar pelo sumário) e que a aula reaberta começa no
  início.
- [x] 3.4 Documentar o sumário do leitor em `docs/` (comportamento, linha de leitura,
  limites e o que ficou fora do escopo).

## 4. Verificação final

- [x] 4.1 Teste de ponta a ponta local com a cadeia completa (aulas longas de
  Administrativo e Escolar, celular e computador, temas claro e escuro).
- [x] 4.2 Revisão final, `review.md` e pacote para aprovação, conforme as regras
  globais de revisão e integração.

Encerramento (2026-12-09): teste do usuário ok e pacote aprovado pelo usuário.
Integração na épica: #293 (`7a46e3f`), #294 (`b947034`, base trocada para a épica) e
#295 (`24ee045`, base trocada para a épica). `[SPEC]` #296 → `main` (`c4db2f4`), com
todos os checks verdes. Baixos B1, B2 e B4 da revisão final registrados no `review.md`.
