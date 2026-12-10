# Tasks

Issue: [#308](https://github.com/LordBiGoDoNE/concurso-simulator/issues/308).
Épica: `epic/exam-diagnosis`. Spec formalizada em 2026-12-09.

- **Autorização:** implementação autorizada pelo usuário em 2026-12-09 (confirmação
  única de início, execução contínua dos 11 grupos).
- **Teste local pelo usuário:** sim (resposta de 2026-12-09). O pacote final traz o
  sistema rodando e o roteiro de teste.
- **Merges:** dependem da aprovação do pacote final.
- **Marcação:** `[x]` indica tarefa implementada e verificada na branch do grupo;
  não indica integração à épica nem aprovação.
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

- [x] 1.1 VOs (D3, D5): `ExamMetadata`, `AnswerKeySource`, `Letter`, `AnswerKey`,
  `MarkedAnswer`, `ExamText`/`ImageRef`, `PackageDigest`. (Na rodada do teste do
  usuário, `ImageRef` deu lugar às fotos das páginas: ver 12.)
- [x] 1.2 `QuestionOutcome.of`, com teste de todas as combinações.
- [x] 1.3 Agregado `TakenExam` e `ExamQuestion`, com suas invariantes.
- [x] 1.4 `ExamDiscipline`/`ExamSubject` e o Domain Service `CatalogMerge` (D4).
- [x] 1.5 `Retry` e `NotebookStatus` (D5).
- [x] 1.6 `ExamDiagnosis` (D6), por prova e consolidado.
- [x] 1.7 ArchUnit: `examDiagnosisCoreConsumesOnlyQuestionCatalog` e
  `noModuleDependsOnExamDiagnosis`.

## 2. Política do plano `exam-study-plan/v1`, depende de 1

- [x] 2.1 `StudyPlanPolicy` (D7): prioridade racional, classes, calendário,
  distribuição, sessões e preenchimento dos dias.
- [x] 2.2 Testes:
  - saídas de referência;
  - determinismo;
  - limite diário;
  - dias finais para N = 1, 2, 3, 13, 14 e 180;
  - assunto sem canônico;
  - desempates, mínimo e teto;
  - caso Limeira (7 dias, 6 h).

## 3. Migração V18 e persistência, depende de 1

- [x] 3.1 `V18__exam_diagnosis.sql` (D8): tabelas, constraints, índices, triggers de
  imutabilidade, retry e conta ativa.
- [x] 3.2 `JpaTakenExamStore` e `JpaExamQuestionStore`: gravação, leitura,
  paginação, imagens, retries, evidência por assunto, exclusão com limpeza do
  catálogo.
- [x] 3.3 `JpaAdministrativeAccounts.hasHistory` passa a considerar `ed_exam`, com
  teste do vínculo.
- [x] 3.4 `scripts/local_app_data.py` e `scripts/vps_production_data.py` no schema 18,
  com testes.
- [x] 3.5 Testes em PostgreSQL isolado:
  - constraints;
  - FK canônica divergente;
  - triggers;
  - cascata;
  - compatibilidade com dados da V17.

## 4. Pacote `taken-exam-package/v1` e roteiro de extração

- [x] 4.1 Skill `skills/taken-exam-extraction/` (D11), no padrão Agent Skills:
  - `SKILL.md`: fluxo de extração, marcações, gabarito, classificação, imagens,
    privacidade e checklist de conferência;
  - `README.md`: uso no Claude Code/Claude.ai, OpenCode, Codex e como GPT
    personalizado;
  - `references/`: formato do pacote, JSON Schema, catálogo canônico, regras de
    extração e vetores de digest.
- [x] 4.2 `scripts/taken_exam_package.py` da skill (`build`, `validate`, só biblioteca
  padrão) e testes em `scripts/tests/` com fixture sintética.
- [x] 4.3 Exemplos sintéticos da skill: `exam.json`, o pacote pronto e um pacote
  inválido de referência.
- [x] 4.4 Teste que gera o `catalog.md` a partir dos enums e falha se divergir.
- [x] 4.5 `scripts/build_skill_bundle.py` (zip determinístico) e o zip em
  `frontend/public/downloads/`, com teste de que o zip corresponde à pasta.
- [x] 4.6 `.gitignore` com `/provas-privadas/`.

## 5. Leitor do pacote e importação, depende de 3 e 4

- [x] 5.1 `TakenExamPackageValidator`, que implementa a porta: JSON estrito, limites,
  Base64 canônico, sha256, magic bytes, recusa de marcação.
- [x] 5.2 Digest canônico conferido contra os vetores do grupo 4; o exemplo da skill
  é aceito e o pacote inválido de referência é recusado pelo validador Java.
- [x] 5.3 `TakenExamUseCases.importExam`:
  - replay;
  - `EXAM_ALREADY_IMPORTED`;
  - `CATALOG_CONFLICT`;
  - cota;
  - recuperação **somente** das duas constraints únicas depois do rollback.
- [x] 5.4 Testes puros e em PostgreSQL, inclusive a corrida pelo mesmo digest.

## 6. HTTP das provas, depende de 5

- [x] 6.1 `ExamDiagnosisRoutes` (`ACCOUNT_PRINCIPAL`, SESSION) e `ApiRoute.delete`.
- [x] 6.2 `TakenExamController`: POST, lista, GET por ID e DELETE.
- [x] 6.3 Peças da web:
  - `ExamContracts` e mapeadores;
  - body advice;
  - filtro de limites (413/415/429);
  - `ExamFailureAdvice`.
- [x] 6.4 Contratos e regressões estruturais:
  - `backend/openapi.yaml`, com teste de equivalência entre o componente
    `TakenExamPackage` e o JSON Schema da skill;
  - `route-matrix.tsv`, com justificativa;
  - ArchUnit dos records web.
- [x] 6.5 `nginx.conf` local e da VPS: `client_max_body_size 13m` só na rota, com
  testes de `scripts/test_vps_production_edge.py`.
- [x] 6.6 Testes HTTP reais:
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

- [x] 7.1 `ExamNotebookUseCases` e `StudyPlanUseCase` (relógio injetado, fuso
  America/Sao_Paulo).
- [x] 7.2 Controllers de questões, imagens, retries, diagnóstico consolidado e plano.
- [x] 7.3 Atualizar `openapi.yaml` e a matriz de rotas.
- [x] 7.4 Testes HTTP:
  - gabarito ausente em pendente;
  - replay e conflito de `operationId`;
  - imagem de outro dono 404;
  - filtros;
  - `NO_EXAM_DATA`;
  - entradas do plano inválidas.

## 8. Frontend: área Minhas provas, importação e diagnóstico, depende de 6

- [x] 8.1 `exam-diagnosis-api.ts` com validadores e testes.
- [x] 8.2 Área `#/provas` em `study-navigation.ts` e `App.tsx`, com convite para
  visitante e limpeza ao trocar de identidade.
- [x] 8.3 `ExamWorkspace`, `ExamImport` (FileReader, limite, resumo, confirmação),
  `TakenExamList` e `ExamDiagnosisView` (selo do gabarito, exclusão com confirmação).
  A tela de importação traz o link para baixar a skill e um resumo de uso.
- [x] 8.4 Testes Vitest.

## 9. Frontend: Questões de provas e Refazer erradas, depende de 8 e 7

- [x] 9.1 `ExamQuestionList` com filtros, `ExamQuestionCard` e `ExamImage` (Blob URL
  revogada).
- [x] 9.2 `ExamRetry`: pendentes em sequência, `operationId` estável, gabarito só
  depois de responder.
- [x] 9.3 Testes Vitest.

## 10. Frontend: plano de ação e simulado de reforço, depende de 9

- [x] 10.1 `StudyPlanView` com os links condicionais de aula, prática e simulado.
- [x] 10.2 Preenchimento do simulado com vários assuntos em `AttemptComposer.tsx` e
  `AttemptWorkspace.tsx`, com testes.
- [x] 10.3 Playwright `e2e/exam-diagnosis.real.spec.ts`, com fixture do backend,
  config própria e passo no CI.
  - Fluxo: importar → diagnóstico → refazer → resolver → plano → prática.
  - Segunda conta não vê a prova.
  - Tela de 360 px.

## 11. Documentação e verificação final, depende de 10

- [x] 11.1 `docs/exam-diagnosis.md`: uso, privacidade, retenção e backups; e o README.
- [x] 11.2 Teste de ponta a ponta na aplicação empacotada local:
  - converter a prova de Limeira em `provas-privadas/`, fora do Git;
  - importar;
  - conferir 24 acertos, 13 erradas, 3 anuladas por dupla marcação (2 com a letra
    certa entre as marcadas) e os 12 assuntos do diagnóstico original entre os 14
    prioritários (os 2 a mais vêm das duplas marcações);
  - refazer;
  - conferir o plano.
- [ ] 11.3 Revisão final, `review.md`, roteiro de teste do usuário (se houver) e o
  pacote para aprovação, conforme as regras globais.

## 12. Rodada do teste do usuário: fotos das páginas (decisão de 2026-12-10), depende de 11

Achado do teste do usuário: as imagens do pacote eram recortes de figuras; passam a ser
as fotos originais das páginas da prova, fonte da verdade de cada questão (D3). Sem
migração nova: reaproveita `ed_image` e `ed_question_image` da V18.

- [x] 12.1 Formato (D3): `images[{page, sha256, mediaType, base64}]`, uma foto por
  página, opcional; `sourcePages` para a questão em várias páginas; enunciado,
  alternativas e resolução em texto simples; recusa de foto órfã, página repetida e
  mesma foto em duas páginas; digest com `page`. JSON Schema, vetores, casos de
  paridade e exemplos sintéticos (fotos PNG geradas, sem foto real).
- [x] 12.2 Skill: `SKILL.md`, referências, `build`/`validate` com orientação de
  compressão e o resumo das questões sem foto; zip regenerado.
- [x] 12.3 Backend: domínio (`ExamText` só texto, `SourcePhoto`, `PagePhoto`,
  `sourcePages`), validador, persistência (payload e ligações), DTOs e `openapi.yaml`,
  com testes (pacote com fotos, sem foto, várias páginas, recusas, outro dono 404).
- [x] 12.4 Frontend: foto com rótulo "Página N", texto alternativo, ampliação e Blob
  URL revogada; aviso de sem fonte; em Refazer erradas, foto só depois da resposta;
  Vitest e Playwright (`exam-workspace.spec.ts` em 360/1.440 px e
  `exam-diagnosis.real.spec.ts`).
- [x] 12.5 Spec, proposta, design e `docs/exam-diagnosis.md` atualizados.
