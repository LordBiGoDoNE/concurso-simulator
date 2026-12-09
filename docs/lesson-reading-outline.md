# Sumário de leitura das aulas

Spec `lesson-reading-outline` (issue #292). O leitor das aulas nativas mostra um
sumário da aula que acompanha a rolagem, para o estudante saber em que ponto de uma
aula longa está e ir a qualquer seção em um clique.

## O que o estudante vê

- **Telas acima de 1100 px:** o sumário fica fixo ao lado da aula (`.lesson-outline`,
  `position: sticky`), com rolagem própria. Lista todas as seções; só a seção atual
  mostra seus subtítulos.
- **Telas até 1100 px:** no lugar do sumário lateral, um botão fixo no topo da área da
  aula mostra "Sumário da aula" e o título da seção atual. Ele abre o mesmo sumário
  num painel sobreposto, que fecha com Esc (o foco volta ao botão), com clique fora
  ou ao escolher um destino.
- A seção e o subtítulo atuais têm `aria-current="location"`.
- Escolher uma entrada leva ao destino e move o foco para ele, sem mudar a rota
  (`#/aulas/<ID>`) nem o histórico, como os links do "Mapa do conteúdo" do texto.

## De onde vem o sumário

`frontend/src/lesson-outline.ts` deriva o sumário do documento nativo já validado:

- uma entrada por bloco de primeiro nível, com o texto do seu `h2` (as 51 aulas têm
  exatamente um `h2` por bloco);
- subentradas com os `h3` do bloco, na ordem do texto; `h4` não entra.

Nada é gravado no JSON das aulas. Quando o bloco já tem ID (por exemplo,
`lesson-A07-s9`), o sumário o usa. Senão, o leitor atribui na renderização
`leitura-<ID>-<n>` ao bloco e `leitura-<ID>-<n>-<m>` ao subtítulo. Os IDs do
conteúdo sempre começam por `lesson-<ID>-` (regra do validador), então não colidem.
Compilador, validador e documentos não mudam; `compile_native_lessons.py --check`
continua igual.

## Como a posição é calculada

`frontend/src/reading-position.ts` (funções puras) e `useReadingPosition` em
`frontend/src/LessonOutlineNav.tsx`:

- **Linha de leitura:** a 30% da altura da janela. É a faixa onde o olho costuma
  estar ao rolar; marcar só no topo atrasaria a troca de seção.
- **Seção atual:** o último bloco cujo topo já passou da linha. Antes do primeiro
  bloco, a primeira entrada; com a página no fim, o último bloco, mesmo que seu
  título não chegue à linha.
- **Subtítulo atual:** o último `h3` da seção atual cujo topo passou da linha.
- **Quando recalcula:** na rolagem (ouvinte passivo, um cálculo por quadro com
  `requestAnimationFrame`), no redimensionamento e ao carregar a aula. O ouvinte sai
  ao desmontar ou trocar de aula; o sumário recomeça na primeira seção.
- **Sumário longo:** se a entrada atual sai da área visível do sumário lateral, ele
  ajusta o próprio `scrollTop`, sem mover a página.

## Limites e fora do escopo

- Nada de progresso pessoal: não há marcação de lido nem posição guardada em
  `localStorage`, `sessionStorage` ou no servidor. A aula reaberta começa no início.
- Pontos-chave por seção ("Em 30 segundos") e agrupamento das seções em partes
  exigem trabalho editorial nas 51 aulas e ficam para outra spec.
- O "Mapa do conteúdo" do texto e o índice "Nesta Disciplina" continuam.
- O site estático (`stable`, `/material/`) não tem o sumário.

## Testes

- `lesson-outline.test.ts`: sumário das 51 aulas e unicidade das âncoras.
- `reading-position.test.ts`: escolha da seção e do subtítulo, início e fim.
- `LessonOutlineNav.test.tsx`: marcação pela rolagem, ida com foco, troca de aula e
  ausência de gravação.
- `e2e/lesson-outline.spec.ts`: A07 com rolagem real nos dois temas em tela larga
  (1440 px), sem rolagem horizontal, e nada de leitura gravado ao reabrir a aula.
- `e2e/lesson-outline-mobile.spec.ts`: tela estreita (360 px no tema claro, 390 px
  no escuro) com o botão "Sumário da aula", o painel, Esc, clique fora e ida ao
  destino, sem rolagem horizontal; limite entre botão e coluna em 1100/1101 px.
- `e2e/native-lessons.spec.ts`: geometria do leitor com o sumário nas 51 aulas.
