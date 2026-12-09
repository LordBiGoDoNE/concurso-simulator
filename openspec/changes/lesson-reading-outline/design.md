# Design

## Context

- As 51 aulas são documentos nativos inertes (`frontend/src/lesson-documents/*.json`,
  formato `native-lesson/v1`) gerados por `scripts/compile_native_lessons.py`. O
  frontend valida cada documento em `frontend/src/native-lesson.ts` e o renderiza
  com `createElement` em `NativeLesson.tsx`. O leitor fica em `LessonLibrary.tsx`:
  índice "Nesta Disciplina", título, `.reader-layout` com a aula e paginação.
- Estrutura conferida em 2026-12-09 nas 51 aulas: todo bloco de primeiro nível do
  documento tem exatamente um `h2`; há até 10 `h3` por bloco e 14 `h4` no total.
  As seções numeradas têm IDs (`lesson-<ID>-s<n>`); os demais blocos e os `h3`
  não têm.
- O validador exige que todo `id` do documento comece por `lesson-<ID>-`.
- Links internos do documento (`href="#..."`) já viram botões que levam ao destino
  e movem o foco sem mudar a rota (`native-anchor`); o teste "índice local mantém a
  rota" protege isso.
- O shell não tem cabeçalho fixo no leitor. Breakpoints usados hoje: 1100, 750,
  700, 650, 540 e 480 px.
- Protótipos aprovados pelo usuário em 2026-12-09 (fora do repositório): A07 com aula
  inteira, sumário lateral fixo e marcação automática da seção e do subtítulo.

## Goals / Non-Goals

Goals:

- Saber, a qualquer momento da rolagem, em que seção e subtítulo da aula se está, e
  ir a qualquer ponto dela em um clique, no computador e no celular.
- Funcionar nas 51 aulas sem editar conteúdo, documentos, compilador ou validador.

Non-Goals:

- Progresso de leitura, marcação de concluído ou qualquer dado guardado.
- Pontos-chave por seção, partes, resumo novo ou outro texto editorial.
- Paginação da aula por seção; mudanças no site estático, backend ou API.

## Decisions

### D1 — Sumário derivado do documento validado

Uma função pura `lessonOutline(document)` percorre os filhos de primeiro nível do
documento já validado. Cada nó elemento vira uma entrada com o texto do seu `h2`;
os `h3` descendentes viram subentradas, na ordem do documento. `h4` não entra
(é raro e alongaria o sumário). Nós de texto e blocos sem `h2` são ignorados.

A função não altera o documento. Um teste percorre as 51 aulas e confere: uma
entrada por bloco, títulos não vazios, subentradas na ordem dos `h3`.

Alternativa descartada: gerar o sumário no compilador e guardá-lo no JSON. Mudaria
os 51 documentos, o validador e a verificação de reprodutibilidade, sem ganho:
os títulos já estão no documento.

### D2 — Âncoras do leitor fora do espaço de IDs do documento

Para cada entrada, o leitor usa o `id` que o bloco já tem; quando não tem, atribui
ao elemento renderizado `leitura-<ID>-<i>` (bloco) e `leitura-<ID>-<i>-<j>`
(subtítulo `h3`). Os IDs do documento sempre começam por `lesson-<ID>-` (regra do
validador), então não há colisão. A atribuição acontece só na renderização: o
documento e sua validação ficam iguais.

### D3 — Linha de leitura e posição atual

- Linha de leitura: a 30% da altura da janela a partir do topo. Com rolagem por
  roda ou teclado, o título que está "sendo lido" costuma estar nessa faixa; marcar
  só no topo atrasaria a troca de seção.
- Seção atual: o último bloco cujo topo já passou da linha. Antes do primeiro
  bloco, a primeira entrada. Com a página no fim, o último bloco.
- Subtítulo atual: o último `h3` do bloco atual cujo topo já passou da linha;
  nenhum se o bloco ainda não chegou ao primeiro `h3`.
- Cálculo com `getBoundingClientRect` num ouvinte de `scroll` passivo, agrupado por
  `requestAnimationFrame`, e também em `resize` e quando a aula termina de carregar.
  O ouvinte é removido ao desmontar ou trocar de aula. A lógica de escolha fica numa
  função pura (posições → índices) testada sem navegador.
- A entrada atual recebe `aria-current="location"`; a mudança não é anunciada a
  leitores de tela a cada rolagem (evita ruído), mas o estado fica disponível no
  próprio link.

Alternativa descartada: `IntersectionObserver` por bloco. Exige combinar várias
interseções para decidir o atual e falha em blocos mais altos que a janela, comuns
nas aulas longas; a varredura por linha de leitura é direta e determinística.

### D4 — Sumário lateral fixo em telas largas

A partir de 1101 px, `.reader-layout` passa a ter duas colunas: sumário (cerca de
280 px) e aula. O sumário usa `position: sticky`, altura máxima da janela e rolagem
própria. Mostra todas as seções; só a seção atual expande seus subtítulos. Quando a
entrada atual sai da área visível do sumário, o sumário rola a si mesmo (ajuste de
`scrollTop`), sem `scrollIntoView`, para não mover a página.

### D5 — Botão "Sumário da aula" em telas estreitas

Até 1100 px o sumário lateral não aparece. No lugar, um botão fixo no topo da área
da aula mostra "Sumário da aula" e o título da seção atual, e abre o mesmo conteúdo
num painel sobreposto (`aria-expanded`, `aria-controls`). Fecha com Esc (foco volta
ao botão), clique fora ou escolha de destino. Largura mínima atendida: 360 px, sem
rolagem horizontal da página.

### D6 — Ir para uma entrada

Escolher uma entrada leva ao bloco ou subtítulo e move o foco para ele
(`tabIndex=-1`), como o `native-anchor` faz hoje, sem mudar a rota nem o histórico.
Com `prefers-reduced-motion: reduce`, o salto é imediato; sem essa preferência,
pode ser suave. Os alvos recebem `scroll-margin-top` para não ficarem sob o botão
fixo do D5.

### D7 — O que fica como está

O "Mapa do conteúdo" do texto, o índice "Nesta Disciplina", a paginação entre aulas,
o painel de prática da aula, os temas claro/escuro e as animações não mudam. O
teste de layout que hoje exige a aula com a largura de `.reader-layout` passa a
exigir a aula ao lado do sumário em telas largas e com a largura total em telas
estreitas.

## Risks / Trade-offs

- **Aulas com muitos subtítulos:** o sumário pode ficar longo. Mitigação: só a seção
  atual expande; rolagem própria do sumário.
- **Custo de rolagem:** até cerca de 40 elementos medidos por quadro; desprezível,
  agrupado por `requestAnimationFrame`.
- **Títulos longos** (por exemplo, nomes de leis): quebram linha no sumário; nenhum
  corte de texto que esconda o título.
- **Rótulo "Você está em" fora do escopo:** o protótipo mostrava a posição também no
  cabeçalho; aqui a posição fica no sumário (telas largas) e no botão (estreitas).

## Migration Plan

Sem migração de dados. Entrega só de frontend; reverter é voltar o leitor.

## Open Questions

Nenhuma.
