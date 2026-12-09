# Proposal

Issue: [#298](https://github.com/LordBiGoDoNE/concurso-simulator/issues/298).
Épica: `epic/lesson-overview`, criada da `main` `d90c62f` em 2026-12-09.

## Why

O sumário lateral (`lesson-reading-outline`, entregue em 2026-12-09) ajuda a se
localizar, mas não reduz o tempo de leitura. As aulas levam de cerca de 20 a 52
minutos: mediana de 6.355 palavras, e a A07 tem 10.389. O usuário tem prova de
Assistente Administrativo no domingo, 2026-12-13, e pediu em 2026-12-09 "no início
de cada aula um resumo de no máximo 15 minutos", para ter uma visão geral antes de
ler a aula inteira.

O que as aulas já trazem não atende:

- **"Resumo de prova":** existe em 42 aulas, tem mediana de 242 palavras (cerca de
  1 minuto) e fica no fim.
- **"Checklist de domínio":** lista o que conferir, mas não explica o conteúdo.
- **"Mapa do conteúdo":** só aponta as seções.

## What Changes

- **Visão geral no início de cada uma das 51 aulas:** antes do texto completo, um
  bloco "Visão geral da aula" com o tempo estimado de leitura. O tamanho é
  proporcional à aula, entre 15% e 35% das palavras dela, e nunca passa de 15
  minutos (3.000 palavras a 200 palavras por minuto).
- **Um trecho por seção**, na ordem da aula, com os pontos que caem em prova. Cada
  trecho tem "Ler a seção completa", que leva à seção usando as âncoras do sumário,
  com foco no destino e sem mudar a rota. Um botão "Ir para a aula completa" pula a
  visão geral.
- **Recolhível:** o bloco abre expandido e não grava preferência nem progresso.
- **Fiel à aula:** o resumo sai só do texto da própria aula.
  - Números, artigos, leis, prazos e percentuais do resumo precisam existir na aula,
    e a verificação automática confere isso.
  - Cada resumo registra o hash do documento da aula que resumiu. Se a aula mudar,
    a verificação falha até o resumo ser revisto.
- **Conteúdo à parte:** os resumos ficam em arquivos próprios
  (`frontend/src/lesson-summaries/`). Os documentos nativos das aulas, o compilador
  e o validador não mudam. Se o resumo não existir ou for inválido, a aula abre
  normalmente, sem ele.
- **Prioridade de produção** pedida pelo usuário: primeiro as aulas do Assistente
  Administrativo (A01–A08), depois as disciplinas comuns (P, I e M) e por fim as de
  Escolar (S01–S11).
- Substitui o item "Pontos-chave por seção ('Em 30 segundos')", que a spec
  `lesson-reading-outline` tinha deixado fora do escopo.

## Fora do escopo

- Agrupar as seções em partes.
- Progresso de leitura ou marcação de lido: nada é gravado.
- Resumos no site estático (`stable`, `/material/`), backend, API e banco de questões.
- Gerar ou reescrever resumos automaticamente em tempo de execução. Os resumos são
  conteúdo versionado e revisado.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `study-experience`: novos requisitos "Visão geral no início da aula", "Visão geral
  fiel à aula" e "Aula sem visão geral disponível".

## Impact

- **Frontend:**
  - `frontend/src/lesson-summary.ts`: formato, carregamento e validação;
  - `frontend/src/LessonOverview.tsx`;
  - `frontend/src/NativeLesson.tsx`: coluna da aula com a visão geral;
  - `frontend/src/styles/lessons.css`;
  - 51 arquivos `frontend/src/lesson-summaries/<ID>.json`;
  - testes Vitest e Playwright.
- **Documentação:** `docs/lesson-overview.md`.
- Sem migração, API, backend nem mudança no site estático.
- **Deploy:** não é coberto pela aprovação do pacote. Exige confirmação própria do
  usuário no momento da release na VPS.
