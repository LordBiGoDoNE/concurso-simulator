# Revisão — lesson-overview (#298)

Regras: `~/.claude/rules/revisao-e-integracao.md`. A épica `epic/lesson-overview` foi criada de `main` d90c62f em 2026-12-09. Os artefatos da spec estão em e51120f e d8f5afa.

## Cadeia

Os grupos 2, 3 e 4 dependem só do grupo 1. Eles partem da branch do grupo 1 e abrem PR para ela.

| Grupo | PR | Base | Head |
| --- | --- | --- | --- |
| 1. Formato, validação e exibição, com piloto A07 | #299 | `epic/lesson-overview` (d8f5afa) | `task/lesson-overview/format` (3e5f877) |
| 2. Resumos de Administrativo (A01–A06, A08) | #300 | `task/lesson-overview/format` | `task/lesson-overview/administrativo` (b028060) |
| 3. Resumos das disciplinas comuns (P, I e M) | #301 | `task/lesson-overview/format` | `task/lesson-overview/comuns` (41e96e1) |
| 4. Resumos de Escolar (S01–S11) | #302 | `task/lesson-overview/format` | `task/lesson-overview/escolar` (ver "Head revisado") |

**Ordem de integração:**
1. merge do #299 na épica;
2. retarget do #300, #301 e #302 para a épica, um por vez, conferindo que o diff mostra só o próprio grupo;
3. merges nessa ordem, com merge commit.

## Revisões por grupo

Todas foram feitas pelo `group-reviewer` (Sonnet), em contexto novo, só sobre o diff do grupo. Os achados no escopo foram corrigidos pelo `finding-fixer`.

| Grupo | Achados bloqueador/alto/médio | Triagem |
| --- | --- | --- |
| 1 | **Médio:** a guarda numérica comparava trechos de texto, então "5" passava se a aula tivesse "15". | **Corrigido** em 4d44185: compara termos inteiros, com teste sintético. |
| 2 | **Médio:** títulos de A03 (s3, s10) e A04 (s4) reescritos. Amostra de fidelidade (A03 e A05) sem achado. | **Corrigido** em 4ff3d45. A regra de títulos virou teste em 37ec42a. |
| 3 | **Médio:** títulos reescritos em I09, M01, M04, M07 e P02. **Médio:** frase sem apoio na pegadinha da P04. Amostra: P04, I05 e M03. | **Corrigidos** em 770ec11. |
| 4 | Sem bloqueador, alto ou médio. Amostra: S01, S04, S07 e S11. **Baixo:** títulos de S07/S08 com outro separador. **Baixo:** em S05 s5, "(art. 2º, § 2º)" não repete o nome da norma. | Títulos **corrigidos** em 3eed46e. S05 **registrado**: o item anterior é da Resolução Conarq 40/2014. |

**Achado do CI local no grupo 1, corrigido em 00e4ab0:**
- `NativeLesson.test.tsx` e `LessonLibrary.test.tsx` contavam todo `fetch`, então falhavam quando a aula do teste tinha resumo (M04 e S02).
- Agora contam as leituras de `lesson-documents/` e exigem que toda chamada seja a arquivo estático, sem método, isto é, sem API.

**Fidelidade (D6):**
- Cada um dos 51 resumos foi conferido seção por seção contra a aula por um segundo agente (somente leitura).
- O `finding-fixer` corrigiu 26 achados: 1 na A07, 8 em A, 5 em P/I/M e 12 em S. A lista está nos PRs.

## Revisão final

- **Revisor:** `spec-reviewer`, Claude Opus 5.5, esforço medium, contexto novo, somente leitura.
- **Diffs:**
  - d90c62f..d8f5afa (épica × main, só artefatos);
  - d8f5afa..9dab645 (grupo 1);
  - 9dab645..ce6dcda, 9dab645..79d46b3 e 9dab645..f5bbcae (grupos 2–4).
- **Cobertura:**
  - exibição: fora do `article`, sumário e acompanhamento da rolagem, foco e rota, recolhimento, nada gravado;
  - carregamento: estático, `AbortController`, falha silenciosa;
  - validação: parser, tamanho, digest contra o manifesto nos 51, títulos;
  - "não muda": `lesson-documents/`, `scripts/`, `parseNativeLesson`;
  - testes alterados;
  - integração entre os grupos;
  - fidelidade por amostra: A02, S09, S06, P07, M09, I02 e A08.
- **Limitações:** o revisor não rodou testes. A fidelidade foi conferida por amostra.

### Achados e triagem

| # | Severidade | Achado | Triagem |
| --- | --- | --- | --- |
| A1 | alto | O e2e de nova tentativa da P01 (`native-lessons.spec.ts`) contava também o `fetch` do resumo quando a P01 tem visão geral. | **Corrigido** em bc222e8: a rota passou a `**/lesson-documents/P01.json*`. `--repeat-each=5`: 30/30 no estado integrado. Reverificado. |
| M1 | médio | A guarda numérica não confere o par referência + número ("art. 37" passa se "37" existir na aula), e o doc prometia mais. | Doc e D2 **corrigidos** em bc222e8: "termos numéricos", com o limite registrado. Conferir o par fica na issue **#304**. |
| M2 | médio | Nada automatizado garante que as 51 aulas tenham visão geral. | Issue **#303**: o teste só faz sentido no estado integrado. Conferido manualmente na tarefa 5.1 (51/51). |
| M3 | médio | Cobertura irregular de "Pegadinhas", "Exemplos resolvidos" e "Resumo de prova". | **Interpretação registrada** em `docs/lesson-overview.md` (bc222e8) e no D1 (3e5f877): são seções de apoio e podem ser incorporadas aos pontos das seções de conteúdo, preservando as pegadinhas citadas pela aula (D6). **Levada ao usuário no pacote.** |
| B1 | baixo | A tarefa 1.5 e o D7 dizem que `native-lessons.spec.ts` mede `.lesson-column`, mas o arquivo não mudou. Por isso a checagem de 360 px das 51 aulas pode rodar antes da visão geral carregar. | **Registrado.** Sem efeito na geometria: o `article` ocupa a coluna inteira. Na tarefa 5.1, a ausência de rolagem horizontal foi conferida com a visão geral carregada nas 6 aulas, a 360 px, nos dois temas. |
| B2 | baixo | A08 s3: faltava "com as ressalvas da lei" nas vedações do art. 22 da LRF. | **Corrigido** em c4e93fc. |
| B3 | baixo | `hasLessonSummary` era exportado sem uso. | **Removido** em bc222e8. |
| B4 | baixo | M09: a fórmula da distância perdia os subscritos. | **Corrigido** em 1c40425. |

### Reverificação do delta (uma rodada)

- **Revisor:** `spec-reviewer`, Claude Opus 5.5, somente leitura.
- **Deltas:** 9dab645..bc222e8, ce6dcda..0a2cf2b, 79d46b3..d28356e e f5bbcae..7e3c2da.
- **Origens:** os achados da revisão final e o achado do teste do usuário (largura do leitor, abaixo).
- **Resultado:**
  - A1, B2, B3 e B4 resolvidos.
  - M1 e M2 com triagem adequada.
  - M3 com redação coerente, mas o D1 não acompanhava (N3).
  - Largura do leitor resolvida, com a ressalva do N1.
  - Sem bloqueador.

| # | Severidade | Achado novo no delta | Triagem |
| --- | --- | --- | --- |
| N1 | médio | `main.lesson-reading { max-width: none }` liberava o `main` inteiro. As alternativas da prática na própria aula ficavam com linhas muito longas em 1667 e 2560 px. | **Corrigido** pelo `finding-fixer` em 1e20139: com o leitor largo, o texto do painel de prática fica em 44rem, a medida do artigo. Medido na alternativa: 1804 → 704 px em 2560 e 911 → 704 px em 1667. Até 1100 px, nada muda. A regressão está em `lesson-reader-width.spec.ts`, em 1100, 1667 e 2560 px. |
| N2 | baixo | O e2e de largura media linhas sem esperar `document.fonts.ready`. | **Corrigido** em 1e20139: `openReader` espera `document.fonts.ready`. `--repeat-each=3` deu 27/27, em duas execuções. |
| N3 | baixo | O D1 do design não acompanhava a lista de seções de apoio do doc (M3). | **Corrigido** em 3e5f877: o D1 ganhou o item, marcado como interpretação a confirmar pelo usuário. |

Pela regra de parada, as correções do N1–N3 não passam por nova reverificação: o N1 é médio e os outros são baixos.

## Teste do usuário

Teste feito no app local em 2026-12-09, durante o desenvolvimento, com as imagens atualizadas por lote.

**Achados do usuário:**

1. "Muito colado": os trechos da visão geral apareciam em caixas, com o texto encostado na borda. A regra global `section` de `style.css` se aplicava aos trechos.
   - **Corrigido** em 9dab645, com regressão de geometria em `lesson-overview.spec.ts`.
   - Coberto pela revisão final.
2. Tela 16:9 com zoom de 120% (cerca de 1667 px): o leitor ficava preso em 1120 px. O usuário pediu larguras proporcionais à tela, sem pixel fixo.
   - **Corrigido** em 7ea60d8:
     - acima de 1100 px, o `main` da aula usa a largura da tela;
     - sumário lateral em `clamp(16.25rem, 22%, 24rem)`;
     - linha de leitura limitada em `rem`;
     - e2e `lesson-reader-width.spec.ts` em 1366, 1667, 2560, 1100 e 360 px.
   - O usuário escolheu manter o comprimento de linha atual, sem fonte maior.
   - Coberto pela reverificação.

**Rodada final do teste do usuário (2026-12-09):** feita pelo roteiro `roteiro-teste.md`, no app local com as imagens de 3e0fbfb. Entre 3e0fbfb e o head revisado, só mudam `roteiro-teste.md` e `tasks.md`.
- No começo, o app não abria porque o Docker Desktop tinha parado. O Docker foi reiniciado e o app subiu de novo, com os dados preservados. Não era defeito da spec.
- Resultado: "Testei, aprovo". Sem achados, sem rodada de correção e sem reverificação.
- A aprovação do pacote inclui a interpretação do M3/D1, apresentada no pacote e no roteiro: Pegadinhas, Exemplos resolvidos e Resumo de prova contam como seções de apoio.

## Verificação

- **Testes no estado integrado dos 4 grupos:**
  - estado integrado: `local/lesson-overview-preview`, com árvore igual à do head revisado mais os merges;
  - `npm test`: 678/678;
  - lint, typecheck e format OK;
  - `npm run test:e2e`: 88 passaram, 1 ignorado como antes;
  - `native-lessons --repeat-each=5`: 30/30 (A1);
  - `compile_native_lessons.py --check`: `verified`, 51 aulas, sem mudança.
- **Ponta a ponta (tarefa 5.1)** na aplicação empacotada local (`scripts/local_app.py`, imagens de 3e0fbfb, http://127.0.0.1:8088, dados preservados):
  - **51/51 aulas** mostram a visão geral, entre 6 e 15 min, sem rolagem horizontal e sem erro de página;
  - A07, A03, P04, I05, M03 e S01 foram testadas a 1440 e 360 px nos dois temas e a 1667 px;
  - nessas aulas, "Ler a seção completa" leva à seção certa, com foco no destino e rota preservada; o recolher funciona e nada é gravado em `localStorage`/`sessionStorage`;
  - o leitor ocupa 1339 px a 1667 px de janela.
- **CI local (`act`)**, em clones com `core.autocrlf=false`:
  - `openspec` passou nos 4 heads finais.
  - `frontend`: lint, typecheck, format, `npm test` e build passaram nos 4 heads.
  - Na primeira execução do format, o `npm test` teve um teste sem relação com a spec (`SubjectReviewContext`) estourando o tempo de 5 s. Na segunda execução, passou.
  - `test:e2e` dentro do contêiner teve de 3 a 6 falhas por execução, diferentes a cada vez. Todas foram por espera no primeiro carregamento do servidor de desenvolvimento. É a mesma limitação registrada na spec `lesson-reading-outline`. Fora do contêiner, e no CI remoto, a suíte passa.
  - Na primeira tentativa do `frontend`, o `format:check` falhou porque os clones convertiam as linhas para CRLF. Era um defeito do ambiente, corrigido na configuração dos clones.
  - Não rodados com `act`, por não haver mudança nessas áreas: `backend`, `identity-browser`, `practice-admin-browser`, `local-delivery`, `study-material` e `scripts-tests`.
- **CI remoto** nos heads finais: todos os checks verdes nos 4 PRs.
  - No #299, o `backend` do evento `pull_request` falhou ao baixar `palantir-java-format` do Maven Central, uma falha de rede. O mesmo job passou no evento `push` do mesmo commit, e foi executado de novo.

## Head revisado

- **Heads dos grupos:**
  - format 3e5f877321dfc15ce6dc24158291b5c62434be70;
  - administrativo b0280604eb2aa6702bb5da8d0a1d5727ec0728ed;
  - comuns 41e96e1586ada469542f21d3a519d18a01435363;
  - escolar a7721538eb4ac32f2a7683b6d0873c6e6f3c00e2.
- **Head revisado (topo na ordem de integração):** `a7721538eb4ac32f2a7683b6d0873c6e6f3c00e2`.
- **Árvore do estado integrado dos 4 heads, sem este `review.md`:** `3f4363d87452637d65ea0548db13a5a9b6483150`.
- **Depois disso, só este `review.md` muda.** A árvore final esperada da épica é a do estado integrado com este arquivo, conferida antes do merge em `main`.
