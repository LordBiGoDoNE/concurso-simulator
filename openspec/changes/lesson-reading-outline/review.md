# Revisão — lesson-reading-outline (#292)

Regras: `~/.claude/rules/revisao-e-integracao.md`. Épica `epic/lesson-reading-outline`
criada de `main` feb4690 em 2026-12-09; artefatos da spec em 3308f07.

## Cadeia

| Grupo | PR | Base | Head |
| --- | --- | --- | --- |
| 1. Sumário derivado e âncoras | #293 | `epic/lesson-reading-outline` (3308f07) | `task/lesson-reading-outline/outline` (38c7e04) |
| 2. Sumário lateral e rolagem | #294 | `task/lesson-reading-outline/outline` | `task/lesson-reading-outline/sidebar` (d204448) |
| 3. Telas estreitas e documentação | #295 | `task/lesson-reading-outline/sidebar` | `task/lesson-reading-outline/mobile` (ver "Head revisado") |

## Revisões por grupo

Todas feitas pelo `group-reviewer` (Sonnet), em contexto novo, só sobre o diff do grupo.

| Grupo | Diff | Achados B/A/M | Observações (baixo/informativo) |
| --- | --- | --- | --- |
| 1 | `3308f07..38c7e04` | nenhum | — |
| 2 | `38c7e04..d204448` | nenhum | Posição recalculada só em `scroll`/`resize`: mudança de altura sem rolagem (ex.: abrir o painel de prática) só aparece na próxima rolagem. Coluna de 260 px, e o design diz "cerca de 280 px". Sem ação. |
| 3 | `d204448..df13241` | nenhum | O `sticky` do botão dentro do grid só foi verificado em Chromium, o único navegador do Playwright do projeto. O painel aberto não fecha quando o foco sai por Tab, o que o D5 não exige. Sem ação. |

Antes do commit do grupo 3, o e2e achou um defeito, corrigido no próprio grupo: a margem
de 84 px perdia para a regra de 24 px declarada depois no arquivo, e o título de destino
ficava sob o botão.

## Revisão final

- **Revisor:** `spec-reviewer`, Claude Opus 5.5, esforço medium, contexto novo, somente leitura.
- **Diffs:** `feb4690..3308f07` (épica × main, só artefatos) e `3308f07..4ae3644` (topo × épica, 15 arquivos, +975/−40).
- **Cobertura:**
  - requisitos e cenários da spec;
  - derivação do sumário e âncoras (sem colisão com o prefixo `lesson-<ID>-` reservado pelo validador);
  - posição de leitura, listeners e limpeza;
  - acessibilidade (`nav`, `aria-current`, `aria-expanded`/`aria-controls`, Esc e foco);
  - layout em 360, 390, 1100/1101 e 1440 px;
  - ausência de persistência;
  - regressões no leitor (Mapa do conteúdo, animações, "Nesta Disciplina");
  - docs e tasks.
- **Limitações:** o revisor não executou testes nem o app. Geometria e contraste foram avaliados pelo código e pelos testes.

### Achados e triagem

| # | Severidade | Achado | Triagem |
| --- | --- | --- | --- |
| M1 | médio | A spec vigente `new-student-experience` ("Índice acima da leitura", "Aula nativa no layout da aplicação") diz que a aula usa a largura do leitor, e o delta não a alterava, embora D7 preveja a coluna ao lado do sumário acima de 1100 px. | **Corrigido** pelo `finding-fixer` em 0366008: delta `specs/new-student-experience/spec.md` (MODIFIED dos dois requisitos, com o texto vigente completo e só a largura alterada) e `proposal.md`. `openspec validate --all` deu 34/34. Médio, sem nova revisão. |
| B1 | baixo | Hipótese: escolher a penúltima seção perto do fim pode deixar o destaque na última, pela regra de fim de página da spec. | Registrado. Passo 1.10 do roteiro de teste do usuário. |
| B2 | baixo | O e2e não prova que a página não se move quando o sumário se reposiciona sozinho. Está atendido por construção: só `box.scrollTop` é ajustado. | Registrado, sem ação. |
| B3 | baixo | `docs/lesson-reading-outline.md` atribuía a cobertura de tela estreita ao arquivo errado. | **Corrigido** em 0366008. |
| B4 | baixo | Opcional, fora da spec: fechar o painel quando o foco sai dele por Tab. | Registrado, sem ação. |

Nenhum bloqueador ou alto, portanto sem rodada de reverificação.

## Verificação

- **Testes locais no topo do código (df13241):**
  - `npm test`: 396/396;
  - lint, typecheck, format e build OK;
  - `npm run test:e2e`: 73 passaram, 1 ignorado como antes;
  - `compile_native_lessons.py --check`: `verified`, 51 aulas.
- **CI local (`act`), em clones sem conversão CRLF:**
  - `openspec` passou em todos os grupos.
  - `frontend`: lint, typecheck, format, `npm test` e build passaram em todos os grupos.
  - `test:e2e` dentro do contêiner teve de 2 a 3 falhas por execução, diferentes a cada vez. Exemplos: `lesson-animations`, `new-student`, `focus-review`, e uma vez `lesson-outline` "nada gravado". Todas foram por espera de 5 s no primeiro carregamento do servidor de desenvolvimento no contêiner. Fora do contêiner a suíte passa inteira.
  - Registrado como limitação do ambiente `act`.
  - Não rodados com `act`, sem mudança nessas áreas: `backend`, `identity-browser`, `practice-admin-browser`, `local-delivery`, `study-material`, `scripts-tests`.
- **CI remoto:** ver o pacote. Na primeira execução do #295, o `local-delivery` falhou na construção das imagens empacotadas (passo 1/9, sem diagnóstico de código Python). O diff não toca `infra/`, `scripts/`, `backend/` nem `.github/`, e a mesma construção passou localmente em 4ae3644. O job foi executado de novo.
- **Ponta a ponta (tarefa 4.1)** na aplicação empacotada local (`scripts/local_app.py`, imagens de 4ae3644, http://127.0.0.1:8088, dados preservados):
  - aulas A07, A03 e S01, nos temas claro e escuro;
  - 1440 px: o sumário acompanha a rolagem e marca a última seção no fim da página, sem rolagem horizontal e com a rota preservada;
  - 360 px: o botão fixo muda com a rolagem, o painel abre com a entrada atual visível e escolher um destino fecha o painel, sem rolagem horizontal e sem nada gravado em `localStorage`/`sessionStorage`;
  - resultado: 12/12. Também conferido por capturas de tela.

## Teste do usuário

Feito pelo usuário em 2026-12-09 na aplicação local (imagens de 4ae3644; os commits
seguintes até o head revisado só mudam documentação), seguindo `roteiro-teste.md`,
inclusive o passo 1.10 (B1). Resultado: "Testei, está ok". Sem achados, portanto sem
rodada de correção nem reverificação.

## Head revisado

- Código revisado: 4ae3644. Correção dos médios e baixos: 0366008. Roteiro e tarefa 4.1: 79ce1e2.
- **Head revisado:** `79ce1e26f7c74a920f2c33790710453ef14c18bc`, tree `73dbfea696bad390bd6191b8edfeeac5c69445aa`.
- Depois dele, só este `review.md` muda.
