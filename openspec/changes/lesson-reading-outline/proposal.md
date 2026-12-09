# Proposal

Issue: [#292](https://github.com/LordBiGoDoNE/concurso-simulator/issues/292).
Épica: `epic/lesson-reading-outline`, criada da `main` `feb4690` em 2026-12-09.

## Why

O usuário relatou em 2026-12-09 que o material de estudo ficou muito extenso, o
que era esperado depois do aprofundamento das aulas (`lesson-depth-alignment`),
e que se perde nas aulas longas, como as de Assistente Administrativo. Exemplo:
A07 (Ética e Sigilo Profissional) tem 14 seções numeradas, 29 subtítulos e cerca
de 9.400 palavras, perto de 55 minutos de leitura numa página só.

Cada aula já traz um "Mapa do conteúdo" com links, mas ele fica abaixo dos
objetivos e do esquema, aponta só para as seções numeradas e some da tela assim
que a leitura começa. No meio da aula, o estudante não sabe em que seção está nem
quanto falta.

O usuário avaliou dois protótipos com aulas reais (P04 e A07) e escolheu, em
2026-12-09: manter a aula inteira numa página, com um sumário lateral fixo que
marca automaticamente a seção e o subtítulo em que ele está conforme rola a
página, e não só quando clica.

## What Changes

- **Sumário lateral da aula** no leitor, montado a partir dos títulos que as 51
  aulas já têm: uma entrada por seção (título `h2` de cada bloco do documento) e,
  sob a seção atual, os subtítulos (`h3`) dela.
- **Posição acompanha a rolagem:** o sumário destaca a seção e o subtítulo que
  estão na linha de leitura, atualiza ao rolar em qualquer sentido e mantém o item
  atual visível dentro do próprio sumário, sem mover a página.
- **Ir para um ponto:** escolher uma entrada leva à seção ou ao subtítulo e move o
  foco para ele, sem mudar a rota da aula, como o índice local já faz.
- **Telas estreitas:** o sumário vira um botão "Sumário da aula" que mostra a seção
  atual e abre a mesma lista, com a posição marcada; fecha com Esc, clique fora ou
  ao escolher um destino.
- O conteúdo das aulas, os documentos nativos, o compilador e o validador não mudam.
  O "Mapa do conteúdo" do texto e o índice "Nesta Disciplina" continuam.

## Fora do escopo

Decisões do usuário em 2026-12-09:

- **Progresso de leitura** (marcar tópicos como concluídos): fica fora. O sumário só
  indica a posição atual; nada é guardado no navegador nem no servidor. O requisito
  vigente de não inventar progresso pessoal segue valendo.
- **Pontos-chave por seção ("Em 30 segundos") e agrupamento das seções em partes:**
  exigem trabalho editorial nas 51 aulas e ficam para uma spec separada.
- Modo de leitura "uma seção por vez", que apareceu no primeiro protótipo e foi
  descartado pelo usuário.
- Site estático (`stable`, `/material/`), backend, API e banco de questões.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `study-experience`: novos requisitos de sumário lateral da aula, acompanhamento
  da posição de leitura e sumário em telas estreitas; conteúdo das aulas e
  ausência de progresso pessoal preservados.
- `new-student-experience`: os requisitos "Índice acima da leitura" e "Aula nativa
  no layout da aplicação" passam a prever que, em telas acima de 1100 px, a aula
  ocupa a coluna ao lado do sumário da aula, e que, até 1100 px, usa a largura toda
  do leitor.

## Impact

- Frontend: `frontend/src/NativeLesson.tsx`, `frontend/src/LessonLibrary.tsx`, um
  módulo novo para derivar o sumário do documento validado, um componente do
  sumário e `frontend/src/styles/lessons.css`; testes Vitest e Playwright.
- Documentação do leitor em `docs/` (navegação do estudo).
- Sem migração, sem mudança de contrato OpenAPI, sem mudança nos JSON das aulas.
