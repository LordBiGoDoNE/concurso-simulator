# Minhas provas: diagnóstico de provas realizadas

Spec `exam-diagnosis` (#308). A área **Minhas provas** (`#/provas`) recebe provas de
concurso que a pessoa **já fez**, com as marcações dela e o gabarito, e mostra:

- o resultado de cada questão e o diagnóstico por disciplina e por assunto;
- a seção **Questões de provas**, que cresce a cada prova importada;
- o caderno de erros e o modo **Refazer erradas**;
- um **plano de ação** até a próxima prova, com links para aula, prática e simulado de
  reforço do app.

Decisões completas em `openspec/changes/exam-diagnosis/design.md` (D1–D12) e requisitos
em `openspec/changes/exam-diagnosis/specs/` (`taken-exam-import`, `exam-notebook`,
`exam-study-plan`). Depois do arquivamento, os requisitos ficam em `openspec/specs/`.

## Quem pode usar

- Exige **conta conectada**: login Google ou acesso administrativo (ADM). Todas as rotas
  usam `ACCOUNT_PRINCIPAL` na cadeia `SESSION`, com CSRF em POST e DELETE (D2).
- **Visitante** vê só o convite para entrar; aulas, práticas e simulados continuam
  disponíveis para ele. A API responde 401 a visitante, sessão expirada e conta inativa;
  ADM com troca de senha pendente recebe 403 `PASSWORD_CHANGE_REQUIRED`.
- Na VPS, o uso real depende do login Google funcionando (smoke da #221). Localmente, o
  teste usa o login do ADM.
- A área é montada por identidade e não grava nada em `localStorage`/`sessionStorage`.
  Ao trocar de conta, sair ou receber 401/403/404, a tela descarta os dados privados.

## Fluxo de uso

1. **Baixar a skill.** Em **Minhas provas → Provas**, o link "Baixar a skill de extração
   (.zip)" baixa `taken-exam-extraction.zip` (`frontend/public/downloads/`). A mesma
   skill está em [`skills/taken-exam-extraction/`](../skills/taken-exam-extraction/README.md)
   no repositório. O download é público: a skill só tem exemplos sintéticos.
2. **Extrair fora do app.** O app não faz OCR nem chama LLM. A pessoa instala a skill no
   próprio assistente (Claude Code, Claude.ai, OpenCode, Codex ou como instruções de um GPT
   personalizado; ver o README da skill) e entrega o PDF ou as fotos da prova, as
   marcações e, se houver, o gabarito oficial. A skill transcreve, classifica e escreve um
   `exam.json` numa pasta privada, com as fotos originais das páginas que têm questão
   (opcionais; reduzidas a até 1 MiB cada, sem editar o conteúdo nem escrever o gabarito
   nelas).
3. **Gerar e validar o pacote.** Com Python 3.10+ (só biblioteca padrão):

   ```sh
   python -I skills/taken-exam-extraction/scripts/taken_exam_package.py build provas-privadas/minha-prova --out provas-privadas/minha-prova/pacote.json
   python -I skills/taken-exam-extraction/scripts/taken_exam_package.py validate provas-privadas/minha-prova/pacote.json
   ```

   O script aplica as mesmas regras do servidor e mostra o resumo (questões, resultado e
   digest). A pessoa confere a checklist da skill: número de questões, marcações,
   gabarito e assuntos.
4. **Importar.** Em **Provas**, escolher o arquivo `.json` (até 12 MiB). O app lê o
   arquivo no navegador, mostra um resumo (concurso, cargo, questões, fotos das páginas) e só envia
   depois de "Confirmar importação". O envio é JSON (`POST /api/v1/me/taken-exams`), sem
   upload multipart.
5. **Diagnóstico.** "Ver diagnóstico" mostra acertos, erros, brancos, duplas marcações e
   anuladas pela banca, a porcentagem, os totais por disciplina e por assunto, os assuntos
   prioritários e o selo da origem do gabarito. Acima da lista de provas, o **diagnóstico
   consolidado** soma todas as provas da conta, com os mesmos totais e assuntos
   prioritários, as pendentes e resolvidas do caderno por assunto e o aviso quando alguma
   prova tem gabarito preliminar ou não oficial.
6. **Questões de provas.** Todas as questões importadas, com filtros por prova,
   disciplina, assunto, resultado e situação no caderno. Cada questão mostra a foto da
   página de origem ("Página N", com botão para ampliar), também na pendente: é a fonte
   da verdade para conferir a transcrição. Sem foto, aparece "Sem foto da página de
   origem: confira a transcrição com a prova."
7. **Refazer erradas.** Percorre as questões pendentes do caderno; antes da resposta só o
   texto. O gabarito, a resolução e a foto da página só aparecem depois da resposta,
   corrigida no servidor.
8. **Plano.** A pessoa informa a data da próxima prova e o tempo de estudo por dia; o app
   monta o cronograma até a véspera.
9. **Estudar pelos links do plano.** Cada atividade de assunto com vínculo canônico leva à
   aula (quando existe), à prática do assunto ou ao composer de **Simulados** com o
   simulado de reforço preenchido (cargo e assuntos), para conferir e iniciar.

Para corrigir uma prova (por exemplo, quando sai o gabarito oficial), exclua-a e importe
de novo; as novas tentativas da prova excluída se perdem. Não há edição de questões
importadas.

## Pacote `taken-exam-package/v1`

O contrato completo, campo a campo, está em
[`skills/taken-exam-extraction/references/package-format.md`](../skills/taken-exam-extraction/references/package-format.md),
com o JSON Schema `taken-exam-package.v1.schema.json` ao lado. Resumo (D3):

- **Conteúdo:** metadados da prova (chave, título, concurso, banca, ano, cargo, data,
  cargo canônico opcional, origem do gabarito), disciplinas e assuntos declarados pela
  prova, questões (enunciado e alternativas em texto simples, gabarito ou anulação pela
  banca, marcações, tema, página, páginas de origem `sourcePages` para a questão em várias
  páginas, resolução opcional) e, opcionalmente, as fotos originais das páginas
  (`images[{page, sha256, mediaType, base64}]`, PNG/JPEG, uma por página). Não há recorte
  de figura: figuras e tabelas são descritas no texto e conferidas na foto.
- **Fotos das páginas:** a página de cada foto precisa ser página de alguma questão; foto
  de página sem questão, duas fotos da mesma página e a mesma foto em duas páginas são
  recusadas (`INVALID_IMAGE`). O texto alternativo é "Foto da página N da prova".
- **Origem do gabarito:** `OFFICIAL_FINAL`, `OFFICIAL_PRELIMINARY` ou `UNOFFICIAL`. Com
  `UNOFFICIAL`, o app mostra "Gabarito não oficial: confira com o gabarito da banca".
- **Limites:** corpo até 12 MiB; 1 a 20 disciplinas, 1 a 200 assuntos e 1 a 200
  questões; 2 a 10 alternativas; até 120 fotos, 1 MiB cada e 8 MiB no total; textos sem HTML/marcação e sem caracteres de controle (exceto `\n` e `\t`).
- **JSON estrito:** UTF-8 sem BOM, sem campos extras, duplicados ou `null`, profundidade
  até 32. Recusa com 400 `INVALID_PACKAGE{reason}` genérico, sem trecho do pacote.
- **Idempotência:** o digest é o SHA-256 do JSON canônico. O mesmo pacote de novo
  responde 200 com `replayed: true`; a mesma `exam.key` com conteúdo diferente responde
  409 `EXAM_ALREADY_IMPORTED`.
- **Conferência:** `declaredOutcome`, quando presente, precisa coincidir com o resultado
  calculado (`OUTCOME_MISMATCH`).
- **Sincronia:** testes comparam o JSON Schema da skill com o componente
  `TakenExamPackage` do `backend/openapi.yaml`, o `catalog.md` com os enums canônicos, os
  exemplos válido/inválido nos validadores Java e Python, os vetores de digest e casos de
  paridade, e o zip com a pasta da skill (D11).

## Catálogo, caderno e plano

- **Catálogo próprio (D4):** disciplinas e assuntos são da conta (`ed_discipline`,
  `ed_subject`). Cada um pode apontar para o catálogo canônico do app (por exemplo
  `portugues`, `P10`, `M07`), o que liga aula, prática e simulado de reforço. Assuntos
  sem vínculo continuam válidos, sem esses links. A mesma chave com nome ou vínculo
  diferente de uma prova anterior responde 409 `CATALOG_CONFLICT`. O catálogo global
  (`qb_*`) não muda.
- **Resultado (D5):** calculado pelo servidor a partir do gabarito e das marcações:
  `CORRECT`, `WRONG`, `BLANK`, `ANNULLED_MULTIPLE_MARK` (duas ou mais letras) ou
  `VOIDED_BY_BOARD`. A anulada pela banca fica fora da porcentagem e do caderno. Na
  dupla marcação, a questão e o diagnóstico informam se a letra certa estava entre as
  marcadas (`markedIncludesKey` e `annulledIncludingKey`), sem revelar a letra.
- **Caderno de erros (D5):** `WRONG`, `BLANK` e `ANNULLED_MULTIPLE_MARK` ficam
  **pendentes** até a primeira nova tentativa correta. Enquanto pendente, a API omite
  gabarito e resolução. Nova tentativa é idempotente por `operationId`; ela não muda o
  resultado original da prova.
- **Diagnóstico (D6):** por prova e consolidado (`GET /api/v1/me/exam-diagnosis`), com a
  ordenação de prioridade do painel por assunto. A UI não afirma domínio do assunto nem
  previsão de aprovação.
- **Plano `exam-study-plan/v1` (D7):** determinístico, calculado a cada consulta e não
  salvo. Data da prova de 1 a 180 dias depois de hoje (fuso `America/Sao_Paulo`) e de 30
  a 720 minutos por dia, em múltiplos de 15. A prioridade combina erros, pendências,
  frequência e presença do assunto nas provas; assuntos com erro são FOCO e os demais,
  MANUTENÇÃO. O cronograma reserva simulado de reforço, correção e revisão leve nos dias
  finais conforme o prazo. Assunto sem vínculo canônico recebe só caderno e estudo
  livre, nunca aula, prática ou simulado. Sem provas importadas, a API responde 409
  `NO_EXAM_DATA`.

## Privacidade

As provas da banca são guardadas **apenas** para a conta que as importou, para estudo
próprio (D1).

- Questões, fotos das páginas, marcações e tentativas são privadas por conta. Recurso de outra
  conta responde 404, igual a inexistente. Todas as respostas têm `Cache-Control:
  no-store`.
- O conteúdo importado nunca entra no acervo (`qb_*`), na API pública, nos simulados ou
  práticas de outras pessoas, no site estático, no GitHub Pages nem em logs. A regra
  ArchUnit `noModuleDependsOnExamDiagnosis` impede outros módulos de ler o módulo
  `examdiagnosis`.
- **Dados reais fora do Git:** o repositório só versiona exemplos sintéticos (os da
  skill). Fotos, PDFs, `exam.json` e pacotes reais ficam em `provas-privadas/` na raiz
  do repositório, ignorada pelo `.gitignore`, ou em outra pasta fora do Git. Não
  publique provas nem pacotes em repositórios, issues, PRs ou previews.
- A skill não chama a API e não pede credenciais; a importação é sempre feita pela
  pessoa, na própria conta.

## Retenção, exclusão e backups

- **Retenção:** a prova fica no banco enquanto o dono não a excluir. Não há expiração
  automática nem exclusão de conta nesta change.
- **Exclusão definitiva:** "Excluir prova" pede confirmação e chama
  `DELETE /api/v1/me/taken-exams/{id}`. Apaga em cascata a prova, as questões, as
  fotos das páginas e as novas tentativas dela, além das disciplinas e assuntos que nenhuma outra
  prova da conta usa. Não pode ser desfeita no app; para ter a prova de volta, é preciso
  importar o pacote de novo. Outras provas e contas não são afetadas.
- **Backups:** o dump do PostgreSQL inclui as tabelas `ed_*` (schema 18) com o texto das
  questões e as fotos das páginas. A exclusão **não** apaga backups já feitos: as cópias continuam
  com a prova até serem removidas.
  - Local: `python scripts/local_app.py backup` grava em `infra/local-app/.local/backups/`
    ([procedimento](../infra/local-app/README.md)).
  - VPS: `python3 scripts/vps_production.py backup` grava em
    `~/.local/share/concurso-simulator/backups/`, e a troca de release faz um backup
    automático antes ([operação](../infra/vps-production/README.md)). Cópias levadas
    para fora da VPS seguem a mesma regra.
  - As ferramentas não fazem rotação automática: os dumps ficam até o operador
    removê-los. Restaurar um backup anterior à exclusão traz a prova de volta.
  - Backups são privados e nunca vão para Git, CI ou issues.

## Limites operacionais

| Limite | Valor | Resposta |
| --- | --- | --- |
| Corpo da importação | 12 MiB (também sem `Content-Length`) | 413 `REQUEST_TOO_LARGE` |
| Tipo do corpo | `application/json; charset=utf-8`, sem `Content-Encoding` comprimido | 415 |
| Provas por conta | 30 | 409 `EXAM_QUOTA_EXCEEDED` |
| Importações simultâneas | 2 por instância da API | 429 `IMPORT_BUSY` |
| Página de questões | `size` de 1 a 50 (padrão 20) | 400 `INVALID_REQUEST` |

- Os limites da importação ficam no filtro `TakenExamImportLimits`, depois da segurança
  (401/403 vêm antes de 413).
- O nginx local (`infra/local-app/nginx.conf`) e o da VPS
  (`infra/vps-production/nginx.conf`) aceitam `client_max_body_size 13m` **só** em
  `location = /api/v1/me/taken-exams`; o restante de `/api` continua com 1 MiB. Os
  testes de `scripts/test_vps_production_edge.py` conferem isso.

## API

| Rota | Uso |
| --- | --- |
| `POST /api/v1/me/taken-exams` | importar o pacote |
| `GET /api/v1/me/taken-exams` | listar as provas da conta |
| `GET /api/v1/me/taken-exams/{id}` | diagnóstico de uma prova |
| `DELETE /api/v1/me/taken-exams/{id}` | exclusão definitiva |
| `GET /api/v1/me/exam-questions` | Questões de provas, com filtros e paginação |
| `GET /api/v1/me/exam-questions/{questionId}` | uma questão |
| `GET /api/v1/me/exam-questions/{questionId}/images/{sha256}` | foto da página em JSON com Base64 |
| `POST /api/v1/me/exam-questions/{questionId}/retries` | nova tentativa (Refazer erradas) |
| `GET /api/v1/me/exam-diagnosis` | diagnóstico consolidado e progresso do caderno |
| `GET /api/v1/me/exam-study-plan?examDate&minutesPerDay` | plano de ação |

Contrato em `backend/openapi.yaml`; códigos e DTOs em D9 do design.

## Testes e como rodar

- **Backend:** `./gradlew test` em `backend/` (Docker para o PostgreSQL isolado). Suítes do
  módulo em `backend/src/test/java/br/com/concursosimulator/examdiagnosis/`: domínio,
  `StudyPlanPolicyTests`, persistência em PostgreSQL, importação, validador, contrato do
  pacote e HTTP real (cadeia de segurança, limites, `no-store`, outro dono).
- **Skill e scripts:** `python -I -m unittest discover -s scripts/tests` (inclui
  `test_taken_exam_package.py` e `test_build_skill_bundle.py`). Depois de mudar a skill
  ou os enums do catálogo, regenere catálogo e zip com
  `python -I scripts/build_skill_bundle.py`; `--check` só confere.
- **Frontend:** `npm test` em `frontend/` (Vitest dos componentes `Exam*` e
  `StudyPlanView`, da leitura do pacote em `exam-package.ts` e dos clientes da API
  `exam-*-api`).
- **Borda nginx:** `python3 -m unittest discover -s scripts -p 'test_vps_*.py'` (inclui
  `test_vps_production_edge.py`, que confere o `13m` só na rota de importação).
- **Navegador real:** `npm run test:exam-diagnosis` em `frontend/` (Docker, JDK 25 e
  Chromium; portas 5384, 19184 e 19185 livres). Sobe a fixture Gradle
  `examDiagnosisBrowserFixture` (`ExamDiagnosisBrowserFixture`, só em `src/test`):
  PostgreSQL efêmero, API real sem Google, duas contas novas por cenário e acervo
  sintético. O teste `e2e/exam-diagnosis.real.spec.ts` importa o pacote de exemplo da
  skill e percorre diagnóstico → Refazer erradas → plano → prática e simulado de
  reforço, confere que a segunda conta não vê a prova, em 360 px e 1440 px.
- **CI:** o job `exam-diagnosis-browser` de `.github/workflows/application.yml` roda o
  mesmo comando; os demais jobs cobrem Gradle, Vitest e `scripts/tests`.

## Fora de escopo

- OCR ou LLM dentro do app, upload multipart e imagens SVG.
- Edição de questões importadas e revelação do gabarito de pendente sem responder.
- Compartilhar ou publicar provas importadas, ou usá-las no acervo, em simulados ou no
  Pages.
- Novos concursos ou cargos no catálogo global e mudanças nos enums/tabelas do
  `questionbank`.
- Alimentar o painel por assunto (`subject-review/v1`) com as provas importadas.
- Persistir o plano, marcar progresso dos dias e lembretes.
- Pontuação negativa (estilo Cebraspe), exclusão de conta e mescla de visitante com
  conta.
- Smoke do login Google real na VPS (#221) e o deploy, que tem confirmação própria.
