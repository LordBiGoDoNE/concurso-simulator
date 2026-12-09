# Tasks

Issue: [#308](https://github.com/LordBiGoDoNE/concurso-simulator/issues/308).
Épica: `epic/exam-diagnosis`. Spec formalizada em 2026-12-09.

- **Autorização:** implementação **não autorizada**. Aguarda a confirmação explícita
  de início da spec.
- **Teste local pelo usuário:** a definir na confirmação de início.
- **Merges:** dependem da aprovação do pacote final.
- **Deploy na VPS:** confirmação própria do usuário no momento da release. O uso real
  também depende do login Google na VPS (#221).

## Encadeamento

- Grupos 1 e 4 são independentes e abrem PR em rascunho para a épica.
- Os grupos 2 e 3 partem da branch do grupo 1.
- O grupo 5 parte do grupo 3, depois de receber por merge a branch do grupo 4.
- O grupo 6 parte do 5.
- O grupo 7 parte do 6, depois de receber por merge a branch do grupo 2.
- O grupo 8 parte do 6, e o 9 parte do 8 depois de receber por merge a branch do 7.
- O grupo 10 parte do 9, e o 11 parte do 10.

## Em cada grupo

- testes do projeto (Gradle, Vitest, lint, typecheck, `scripts/tests` e o Playwright
  afetado);
- CI local via `act`;
- revisão por grupo (`group-reviewer`) e correção pelo `finding-fixer` antes do PR;
- checklist de `docs/architecture/http-endpoint-review.md` nos grupos com endpoint.

## 1. Domínio: provas, resultado, catálogo e caderno

- [ ] 1.1 VOs (D3, D5): `ExamMetadata`, `AnswerKeySource`, `Letter`, `AnswerKey`,
  `MarkedAnswer`, `ExamText`/`ImageRef`, `PackageDigest`.
- [ ] 1.2 `QuestionOutcome.of`, com teste de todas as combinações.
- [ ] 1.3 Agregado `TakenExam` e `ExamQuestion`, com suas invariantes.
- [ ] 1.4 `ExamDiscipline`/`ExamSubject` e o Domain Service `CatalogMerge` (D4).
- [ ] 1.5 `Retry` e `NotebookStatus` (D5).
- [ ] 1.6 `ExamDiagnosis` (D6), por prova e consolidado.
- [ ] 1.7 ArchUnit: `examDiagnosisCoreConsumesOnlyQuestionCatalog` e
  `noModuleDependsOnExamDiagnosis`.

## 2. Política do plano `exam-study-plan/v1`, depende de 1

- [ ] 2.1 `StudyPlanPolicy` (D7): prioridade racional, classes, calendário,
  distribuição, sessões e preenchimento dos dias.
- [ ] 2.2 Testes:
  - saídas de referência;
  - determinismo;
  - limite diário;
  - dias finais para N = 1, 2, 3, 13, 14 e 180;
  - assunto sem canônico;
  - desempates, mínimo e teto;
  - caso Limeira (7 dias, 6 h).

## 3. Migração V18 e persistência, depende de 1

- [ ] 3.1 `V18__exam_diagnosis.sql` (D8): tabelas, constraints, índices, triggers de
  imutabilidade, retry e conta ativa.
- [ ] 3.2 `JpaTakenExamStore` e `JpaExamQuestionStore`: gravação, leitura,
  paginação, imagens, retries, evidência por assunto, exclusão com limpeza do
  catálogo.
- [ ] 3.3 `JpaAdministrativeAccounts.hasHistory` passa a considerar `ed_exam`, com
  teste do vínculo.
- [ ] 3.4 `scripts/local_app_data.py` e `scripts/vps_production_data.py` no schema 18,
  com testes.
- [ ] 3.5 Testes em PostgreSQL isolado:
  - constraints;
  - FK canônica divergente;
  - triggers;
  - cascata;
  - compatibilidade com dados da V17.

## 4. Pacote `taken-exam-package/v1` e roteiro de extração

- [ ] 4.1 `scripts/taken_exam_package.py` (`build`, `validate`) e testes com fixture
  sintética (D11).
- [ ] 4.2 `docs/examples/taken-exam-package.json` (sintético) e
  `docs/examples/taken-exam-digest-vectors.json`.
- [ ] 4.3 `docs/taken-exam-extraction.md`: roteiro e prompt para o Claude Code,
  checklist de conferência.
- [ ] 4.4 `.gitignore` com `/provas-privadas/`.

## 5. Leitor do pacote e importação, depende de 3 e 4

- [ ] 5.1 `TakenExamPackageValidator`, que implementa a porta: JSON estrito, limites,
  Base64 canônico, sha256, magic bytes, recusa de marcação.
- [ ] 5.2 Digest canônico conferido contra os vetores do grupo 4.
- [ ] 5.3 `TakenExamUseCases.importExam`:
  - replay;
  - `EXAM_ALREADY_IMPORTED`;
  - `CATALOG_CONFLICT`;
  - cota;
  - recuperação **somente** das duas constraints únicas depois do rollback.
- [ ] 5.4 Testes puros e em PostgreSQL, inclusive a corrida pelo mesmo digest.

## 6. HTTP das provas, depende de 5

- [ ] 6.1 `ExamDiagnosisRoutes` (`ACCOUNT_PRINCIPAL`, SESSION) e `ApiRoute.delete`.
- [ ] 6.2 `TakenExamController`: POST, lista, GET por ID e DELETE.
- [ ] 6.3 Peças da web:
  - `ExamContracts` e mapeadores;
  - body advice;
  - filtro de limites (413/415/429);
  - `ExamFailureAdvice`.
- [ ] 6.4 Contratos e regressões estruturais:
  - `backend/openapi.yaml`;
  - `route-matrix.tsv`, com justificativa;
  - ArchUnit dos records web.
- [ ] 6.5 `nginx.conf` local e da VPS: `client_max_body_size 13m` só na rota, com
  testes de `scripts/test_vps_production_edge.py`.
- [ ] 6.6 Testes HTTP reais:
  - visitante;
  - sessão expirada;
  - conta inativa;
  - CSRF;
  - troca de senha pendente;
  - outro dono;
  - limites;
  - schema;
  - `no-store`;
  - acervo inalterado.

## 7. HTTP das questões, caderno, diagnóstico e plano, depende de 6 e 2

- [ ] 7.1 `ExamNotebookUseCases` e `StudyPlanUseCase` (relógio injetado, fuso
  America/Sao_Paulo).
- [ ] 7.2 Controllers de questões, imagens, retries, diagnóstico consolidado e plano.
- [ ] 7.3 Atualizar `openapi.yaml` e a matriz de rotas.
- [ ] 7.4 Testes HTTP:
  - gabarito ausente em pendente;
  - replay e conflito de `operationId`;
  - imagem de outro dono 404;
  - filtros;
  - `NO_EXAM_DATA`;
  - entradas do plano inválidas.

## 8. Frontend: área Minhas provas, importação e diagnóstico, depende de 6

- [ ] 8.1 `exam-diagnosis-api.ts` com validadores e testes.
- [ ] 8.2 Área `#/provas` em `study-navigation.ts` e `App.tsx`, com convite para
  visitante e limpeza ao trocar de identidade.
- [ ] 8.3 `ExamWorkspace`, `ExamImport` (FileReader, limite, resumo, confirmação),
  `TakenExamList` e `ExamDiagnosisView` (selo do gabarito, exclusão com confirmação).
- [ ] 8.4 Testes Vitest.

## 9. Frontend: Questões de provas e Refazer erradas, depende de 8 e 7

- [ ] 9.1 `ExamQuestionList` com filtros, `ExamQuestionCard` e `ExamImage` (Blob URL
  revogada).
- [ ] 9.2 `ExamRetry`: pendentes em sequência, `operationId` estável, gabarito só
  depois de responder.
- [ ] 9.3 Testes Vitest.

## 10. Frontend: plano de ação e simulado de reforço, depende de 9

- [ ] 10.1 `StudyPlanView` com os links condicionais de aula, prática e simulado.
- [ ] 10.2 Preenchimento do simulado com vários assuntos em `AttemptComposer.tsx` e
  `AttemptWorkspace.tsx`, com testes.
- [ ] 10.3 Playwright `e2e/exam-diagnosis.real.spec.ts`, com fixture do backend,
  config própria e passo no CI.
  - Fluxo: importar → diagnóstico → refazer → resolver → plano → prática.
  - Segunda conta não vê a prova.
  - Tela de 360 px.

## 11. Documentação e verificação final, depende de 10

- [ ] 11.1 `docs/exam-diagnosis.md`: uso, privacidade, retenção e backups; e o README.
- [ ] 11.2 Teste de ponta a ponta na aplicação empacotada local:
  - converter a prova de Limeira em `provas-privadas/`, fora do Git;
  - importar;
  - conferir 24 acertos, 2 duplas marcações e os 12 assuntos prioritários;
  - refazer;
  - conferir o plano.
- [ ] 11.3 Revisão final, `review.md`, roteiro de teste do usuário (se houver) e o
  pacote para aprovação, conforme as regras globais.
