# Tasks

Issue: [#298](https://github.com/LordBiGoDoNE/concurso-simulator/issues/298).
Épica: `epic/lesson-overview`. Spec formalizada em 2026-12-09.

- **Autorização:** implementação autorizada em 2026-12-09 (grupos 1–5), pela aprovação do plano.
- **Teste local pelo usuário:** sim.
- **Merges:** dependem da aprovação do pacote final.
- **Deploy na VPS:** confirmação própria do usuário no momento da release.

Encadeamento:

- O grupo 1 é um PR em rascunho para a épica.
- Os grupos 2, 3 e 4 dependem só do formato e da validação do grupo 1. Cada um parte da branch do grupo 1 e abre PR em rascunho para ela.

Em cada grupo:

- testes do projeto (Vitest, lint, typecheck, Playwright afetado);
- CI local via `act`;
- revisão por grupo antes de abrir o PR.

Nos grupos de conteúdo, há também a conferência de fidelidade (D6).

## 1. Formato, validação e exibição, com piloto A07

- [x] 1.1 Criar `lesson-summary.ts` (D1–D3): tipos, `parseLessonSummary`, contagem de palavras, tempo estimado e `loadLessonSummary`.
- [x] 1.2 Criar a verificação do acervo no Vitest para todos os arquivos de `lesson-summaries/`:
  - `lessonDigest` igual ao manifesto;
  - seções válidas e em ordem;
  - tamanho entre 15% e 35%, com no máximo 3.000 palavras;
  - guarda de números e referências.
  Incluir também os casos de rejeição do parser.
- [x] 1.3 Criar o componente `LessonOverview` e a coluna da aula em `NativeLesson.tsx` (D4):
  - "Ler a seção completa" e "Ir para a aula completa" com foco;
  - recolher e expandir com `aria-expanded`;
  - aula sem resumo continua normal;
  - estilos dos dois temas em `lessons.css`.
- [x] 1.4 Escrever o resumo piloto da A07 e conferir a fidelidade (D6).
- [x] 1.5 Playwright:
  - A07 a 1440 px e a 360 px, nos dois temas;
  - tempo exibido de no máximo 15 min;
  - ida à seção com foco e rota preservada;
  - pular e recolher;
  - sem rolagem horizontal;
  - nada gravado;
  - aula sem resumo.
  Ajustar a geometria de `native-lessons.spec.ts` (D7).
- [x] 1.6 Documentar em `docs/lesson-overview.md` o formato, as regras de tamanho e fidelidade e como revisar um resumo quando a aula muda.

## 2. Resumos de Administrativo (A01–A06, A08), depende de 1

- [x] 2.1 Escrever os resumos de A01–A06 e A08 (D6) e conferir a fidelidade de cada um.
- [x] 2.2 Passar a verificação do acervo e habilitar os resumos no app local.

## 3. Resumos das disciplinas comuns (P01–P10, I01–I10, M01–M12), depende de 1

- [ ] 3.1 Escrever os 32 resumos (D6) e conferir a fidelidade de cada um.
- [ ] 3.2 Passar a verificação do acervo e habilitar os resumos no app local.

## 4. Resumos de Escolar (S01–S11), depende de 1

- [ ] 4.1 Escrever os 11 resumos (D6) e conferir a fidelidade de cada um.
- [ ] 4.2 Passar a verificação do acervo e habilitar os resumos no app local.

## 5. Verificação final

- [ ] 5.1 Teste de ponta a ponta na aplicação empacotada local, com:
  - aulas A07, A03, P04, I05, M03 e S01;
  - 1440 px e 360 px, nos dois temas;
  - verificação de que todas as 51 aulas têm visão geral.
- [ ] 5.2 Fazer a revisão final, o `review.md`, o roteiro de teste do usuário e o pacote para aprovação, conforme as regras globais.
