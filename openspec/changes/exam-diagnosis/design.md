# Design

## Contexto

O que o app já tem e que esta change usa:

- **Catálogo:** fixo no código e no banco. Os enums `Discipline`, `Topic` (51 assuntos)
  e `TargetRole` ficam em `questionbank.domain`, e as tabelas `qb_discipline`,
  `qb_topic` e `qb_role` vêm da V4. Tudo está preso a `limeira-01-2026`
  (`docs/question-bank-catalog.md`).
- **Importação administrativa (`AdministrativePackageReader`,
  `ImportRequestBodyAdvice`):** é o modelo para JSON estrito, Base64 canônico, SHA-256
  e limites. Os blobs dela (`qb_import_blob`) são globais e imutáveis, por isso **não**
  servem para dados privados que podem ser excluídos.
- **Desempenho por assunto (`subjectreview/domain/ReviewSummary`):** define a
  ordenação de prioridade (proporção de erros desc, quantidade desc, ID asc).
- **Identidade:** `UserPrincipal(UUID)`. As rotas são declaradas por funcionalidade
  em `*Routes` (`ApiRoute.Access`). O visitante não tem `app_user`.
- **Imagens:** o app não exibe imagens de questão hoje; `AttemptText.tsx` mostra só a
  descrição. Nas provas importadas, as imagens são as **fotos originais das páginas** da
  prova (decisão do usuário de 2026-12-10, no teste do usuário; ver D3), não recortes de
  figuras.
- **Limites de corpo:** o nginx local e o da VPS aceitam 1 MiB em `/api`.

## D1. Privacidade e direito autoral

As provas reais da banca são guardadas **apenas** para o dono, que as importou para
estudo próprio.

- O texto da questão nunca vai para o acervo (`qb_*`), para outra conta, para a API
  pública, para o Pages nem para logs.
- **Proteção estrutural:** a regra ArchUnit `noModuleDependsOnExamDiagnosis` impede
  que outro módulo leia o novo módulo. O núcleo do módulo só pode depender de
  `java..`, do próprio módulo e de `questionbank.domain` (os enums do catálogo, só
  leitura).
- **Respostas HTTP:** `no-store` em todas. Recurso de outro dono responde 404,
  indistinguível de inexistente.
- **Dados reais fora do Git:** o repositório só versiona exemplos sintéticos. A pasta
  local `provas-privadas/` fica no `.gitignore`.
- **Retenção:** a exclusão apaga do banco. Backups locais e da VPS já feitos mantêm
  cópias até o operador apagá-los (as ferramentas não fazem rotação automática), e
  isso fica documentado em `docs/exam-diagnosis.md`.

## D2. Identidade: somente conta

Todas as rotas usam `ACCOUNT_PRINCIPAL` na cadeia `SESSION`, com CSRF em POST e
DELETE.

- **Visitante e sessão expirada:** recebem 401 antes do controller. Conta inativa
  também recebe 401, pelo `ActiveAccountFilter`. ADM com troca de senha pendente
  recebe 403 `PASSWORD_CHANGE_REQUIRED`.
- **Conta inativa na transação:** um trigger próprio, `ed_active_account_guard()`,
  recusa gravação por conta inativa durante a transação. A função da V13 não muda.
- **Vínculo Google do ADM:** `JpaAdministrativeAccounts.hasHistory` passa a
  considerar `ed_exam`. Assim, o vínculo Google do ADM com provas importadas retorna
  `LOCAL_ACCOUNT_HAS_HISTORY`, em vez de deixar as provas num UUID inativo.
- **Na VPS:** o uso real depende do login Google funcionando (smoke da #221), que fica
  fora desta change. Localmente, o teste usa o login do ADM.

## D3. Formato `taken-exam-package/v1`

```json
{ "format": "taken-exam-package/v1",
  "exam": { "key": "limeira-01-2026-secretario-de-escola", "title": "…", "contest": "…",
            "board": "…", "year": 2026, "role": "Secretário de Escola",
            "appliedOn": "2026-11-29", "canonicalRoleId": "secretario-de-escola",
            "answerKeySource": "UNOFFICIAL", "answerKeyNote": "…" },
  "disciplines": [{ "key": "portugues", "name": "Língua Portuguesa",
                    "canonicalDisciplineId": "portugues" }],
  "subjects": [{ "key": "concordancia", "disciplineKey": "portugues",
                 "name": "Concordância", "canonicalTopicId": "P07" }],
  "questions": [{ "number": 1, "subjectKey": "concordancia", "theme": "…", "page": 2,
     "sourcePages": [2, 3],
     "statement": "…",
     "alternatives": [{ "letter": "A", "text": "…" }],
     "answer": { "letter": "C" },
     "marked": ["B"], "declaredOutcome": "WRONG",
     "resolution": "…" }],
  "images": [{ "page": 2, "sha256": "…", "mediaType": "image/jpeg", "base64": "…" },
             { "page": 3, "sha256": "…", "mediaType": "image/jpeg", "base64": "…" }] }
```

**Fotos das páginas (decisão do usuário de 2026-12-10, teste do usuário):** as imagens do
pacote são as fotos originais das páginas da prova, a fonte da verdade de cada questão; não
há recorte de figura nem referência de imagem dentro do enunciado, das alternativas ou da
resolução, que são texto simples. Figura, tabela ou gráfico necessário à questão é descrito
no próprio texto (ex.: `[Figura: …]`) e conferido na foto.

- **Opcional:** pacote sem fotos continua válido; a questão sem nenhuma foto das suas páginas
  mostra o aviso "Sem foto da página de origem: confira a transcrição com a prova." (D10).
- **Uma foto por página:** `images[].page` é único e precisa ser página de ao menos uma
  questão. Foto **órfã** (de página sem questão, como capa ou folha de respostas) é
  recusada: seria gravada e contaria na cota de 8 MiB, mas nunca apareceria.
- **Questão em várias páginas:** `sourcePages` lista as páginas da questão, em ordem
  estritamente crescente, começando em `page`, de 1 a 10 páginas; exige `page`. Sem
  `sourcePages`, as páginas da questão são `[page]` (ou nenhuma, sem `page`). A questão se
  liga às fotos das páginas dela que vieram no pacote; uma página sem foto é avisada.
- **Mesma foto em duas páginas** (mesmo SHA-256) é recusada: cada página tem a sua foto.
- **Descrição derivada:** não há `description` no pacote; o texto alternativo é
  "Foto da página N da prova", gerado no servidor.

**Campos**

- **`answer`:** `{ "letter": "X" }` ou `{ "voided": true }`, para questão anulada
  pela banca.
- **`marked`:** lista de 0 a n letras. Dupla marcação são duas letras.
- **`declaredOutcome`:** opcional. Se presente, precisa coincidir com o resultado
  calculado (D5). Serve como conferência da extração.
- **Opcionais:** `canonicalRoleId`, `canonicalDisciplineId`, `canonicalTopicId`,
  `appliedOn`, `answerKeyNote`, `theme`, `page`, `sourcePages` e `resolution`.

**Validações** (servidor; o script espelha as mesmas)

- **JSON:**
  - UTF-8 estrito, sem campos extras ou duplicados;
  - profundidade até 32;
  - corpo até 12 MiB;
  - `format` exato.
- **Catálogo:**
  - de 1 a 20 disciplinas e de 1 a 200 assuntos;
  - chaves `^[a-z0-9][a-z0-9-]{0,63}$`, únicas, todas usadas;
  - os canônicos precisam existir (`Discipline`, `Topic`, `TargetRole`);
  - o tópico canônico precisa pertencer à disciplina canônica da disciplina dona.
- **Prova:**
  - `year` inteiro de 1900 a 2100;
  - `appliedOn`, quando presente, no formato `AAAA-MM-DD` e data existente no calendário,
    de `0001-01-01` a `9999-12-31` (ex.: `2026-02-30` e `0000-01-01` são recusados, como em
    `date.fromisoformat`);
  - `answerKeyNote`, quando presente, de 1 a 2.000 caracteres.
- **Questões:**
  - de 1 a 200, com `number` entre 1 e 999, sem repetição;
  - `page`, quando presente, inteiro de 1 a 9.999;
  - `sourcePages`, quando presente, de 1 a 10 inteiros de 1 a 9.999, estritamente
    crescentes, o primeiro igual a `page` (que passa a ser obrigatório);
  - `theme`, quando presente, de 1 a 200 caracteres;
  - de 2 a 10 alternativas, com letras `^[A-Z]$` únicas;
  - gabarito e marcações entre as letras das alternativas.
- **Textos:**
  - enunciado e resolução até 20.000 caracteres;
  - alternativa até 10.000 caracteres;
  - nomes e títulos até 200 caracteres;
  - limites contados em unidades UTF-16 (`String.length()` em Java);
  - texto opcional, quando presente, segue as regras do obrigatório (não vazio);
  - sem marcação (`QuestionTextSafety.looksLikeMarkup`);
  - sem caracteres de controle: U+0000–U+001F e U+007F–U+009F (C0, DEL e C1, os mesmos
    de `Character.isISOControl`), exceto `\n` (U+000A) e `\t` (U+0009); logo `\r` é
    recusado, inclusive em `\r\n`;
  - enunciado, alternativa e resolução são texto simples e não vazio (sem imagens);
  - texto "vazio" inclui texto só de espaços, no conjunto de `str.isspace()` do Python
    (U+0009–U+000D, U+001C–U+0020, U+0085, U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029,
    U+202F, U+205F, U+3000), mais amplo que `String.isBlank()`.
- **Fotos das páginas (`images`):**
  - até 120 por pacote, 1 MiB cada e 8 MiB no total;
  - campos exatos `page`, `sha256`, `mediaType`, `base64`;
  - somente PNG/JPEG, conferidos por magic bytes;
  - Base64 canônico, ou seja, decodificar e recodificar dá o mesmo texto;
  - o SHA-256 confere;
  - `page` de 1 a 9.999, única no pacote e página (`page`/`sourcePages`) de alguma questão;
  - SHA-256 único: a mesma foto não vale para duas páginas.
- **Cota:** até 30 provas por conta (409 `EXAM_QUOTA_EXCEEDED`).

**Motivo da recusa** (`INVALID_PACKAGE{reason}`, genérico, sem trecho do pacote):
`TOO_LARGE`, `MALFORMED_JSON` (UTF-8, BOM, duplicado, profundidade, sintaxe),
`UNEXPECTED_STRUCTURE` (campo extra, ausente, nulo ou de tipo errado; `format`),
`INVALID_CONTENT` (limites, chaves, catálogo, letras, datas, textos), `MARKUP`,
`INVALID_IMAGE` (Base64, mídia, SHA-256, página repetida ou sem questão, mesma foto em
duas páginas, totais) e `OUTCOME_MISMATCH`.
A profundidade conta como o script: o escalar mais interno também é um nível.

**Digest:** SHA-256 do JSON canônico do pacote validado.

- Chaves ordenadas, sem espaços, UTF-8.
- Cada foto é representada só por `page`, `sha256` e `mediaType` (sem o Base64).
- Vetores compartilhados entre Java e Python ficam em
  `skills/taken-exam-extraction/references/taken-exam-digest-vectors.json` (D11).
- Casos de borda de aceitação/recusa compartilhados entre Java e Python ficam em
  `skills/taken-exam-extraction/references/taken-exam-parity-cases.json`.

## D4. Catálogo próprio das provas

O catálogo fica em `ed_discipline` e `ed_subject`, por conta.

- **`CatalogMerge`** (Domain Service) compara o catálogo atual do dono com o
  declarado:
  - chave existente com nome, disciplina e canônicos idênticos é reaproveitada;
  - qualquer diferença gera 409 `CATALOG_CONFLICT` com até 20 chaves;
  - as chaves novas são criadas.
- **Integridade no banco:** FKs garantem que o tópico canônico existe em `qb_topic`
  com a disciplina canônica da disciplina dona. Os enums e as tabelas `qb_*` não
  mudam.
- **Exclusão:** ao excluir uma prova, as entradas do catálogo que nenhuma outra prova
  usa também são removidas.

## D5. Resultado da questão e caderno de erros

`QuestionOutcome.of(answerKey, marked)` é calculado no domínio:

| Gabarito | Marcação | Resultado |
| --- | --- | --- |
| anulada | qualquer | `VOIDED_BY_BOARD` |
| letra | nenhuma | `BLANK` |
| letra | duas ou mais | `ANNULLED_MULTIPLE_MARK` (`markedIncludesKey` informado) |
| letra | uma, igual | `CORRECT` |
| letra | uma, diferente | `WRONG` |

- **Banco:** um CHECK em `ed_question` repete essa tabela.
- **Caderno:** entram `WRONG`, `BLANK` e `ANNULLED_MULTIPLE_MARK`. `VOIDED_BY_BOARD`
  fica fora do caderno e do denominador da porcentagem.
- **`Retry`:** só inserção, criado por `ExamQuestion.retry(letter, …)`.
  - Recusa questão anulada pela banca e letra fora das alternativas.
  - É idempotente por `(dono, operationId)`. O mesmo `operationId` com outra letra
    retorna 409.
  - Novas tentativas também são aceitas em questões fora do caderno, mas não mudam o
    resultado da prova.
- **`NotebookStatus`:** `PENDING` enquanto não houver retry correto; `RESOLVED`
  depois do primeiro acerto; `NOT_IN_NOTEBOOK` para as demais.
- **Gabarito e resolução:** omitidos no JSON enquanto a questão está `PENDING`. Só
  vêm na resposta do retry ou depois de resolvida. As questões fora do caderno os
  mostram desde o início.

## D6. Diagnóstico

`ExamDiagnosis.calculate` calcula:

- totais por resultado, por disciplina e por assunto, numa prova ou consolidado;
- percentual sobre as questões não anuladas pela banca.

**Prioridade:** a ordenação de `ReviewSummary` (proporção de erros desc, quantidade
desc, chave asc), aplicada a erros + brancos + duplas marcações. A UI não afirma
domínio nem previsão de aprovação.

**Selos:** a origem do gabarito aparece sempre. `UNOFFICIAL` mostra "gabarito não
oficial: confira com o gabarito da banca".

## D7. Política `exam-study-plan/v1`

Política pura, com aritmética inteira e racional, e determinística.

**Entradas**

- `today`: `clock.instant()` no fuso `America/Sao_Paulo`.
- `examDate`: de 1 a 180 dias depois de `today`.
- `minutesPerDay`: de 30 a 720, múltiplo de 15.
- Evidência por assunto, somando todas as provas da conta:
  - `q`: questões não anuladas pela banca;
  - `m`: erros + brancos + duplas marcações;
  - `p`: pendentes no caderno;
  - `r`: número de provas em que o assunto aparece;
  - `E`: total de provas.

**Prioridade**

```
missRate  = (2p + (m − p) + 1) / (2(q + 2))
frequency = q / E
presence  = (r + 1) / (E + 1)
priority  = frequency × missRate × presence
```

- A prioridade é comparada por multiplicação cruzada, sem ponto flutuante. `frequency`
  não é normalizada, então a prioridade pode passar de 1.
- Desempate, em ordem: `p` desc, `m` desc, `r` desc, assunto com canônico primeiro,
  `disciplineKey` asc, `subjectKey` asc.
- Um assunto é **FOCO** quando `m > 0`; com `m = 0`, é **MANUTENÇÃO**.

**Calendário** (N = dias de estudo de `today` até a véspera; o dia da prova fica fora)

| N | Dias finais |
| --- | --- |
| 1 | `LIGHT_REVIEW` |
| 2 | `MOCK_EXAM`, `LIGHT_REVIEW` |
| 3–13 | `MOCK_EXAM` (N−1), `LIGHT_REVIEW` (N) |
| ≥ 14 | `MOCK_EXAM` (N−2), `MOCK_REVIEW` (N−1), `LIGHT_REVIEW` (N); também `MOCK_EXAM` a cada 7º dia da fase principal, exceto o último dia dela (N−3), para não haver dois simulados seguidos |

- **`LIGHT_REVIEW`:** até 60 minutos, só os 5 primeiros assuntos, sem questão nova.
- **`MOCK_EXAM`:** até 180 minutos.
  - `questionCount = clamp(⌊minutos/3⌋, 10, 40)`.
  - `topicIds` são os canônicos dos até 8 primeiros assuntos de FOCO.
  - `roleId` é o `canonicalRoleId` da prova mais recente que tiver um; se nenhuma
    tiver, a pessoa escolhe o cargo no composer.
  - O tempo que sobrar no dia vai para `NOTEBOOK` (caderno geral, sem assunto).
- **`MOCK_REVIEW`:** correção do simulado, até 90 minutos; o resto do dia vai para
  `NOTEBOOK` geral.
- **N:** `examDate − today`, em dias. "Faltam 7 dias" contando hoje como o primeiro
  dia significa prova no 7º dia: N = 6.

**Distribuição**

- `T` é o total de minutos dos dias da fase principal.
- `K = min(|FOCO|, max(1, ⌊T/60⌋))` assuntos recebem tempo.
- O tempo é proporcional à prioridade, em blocos de 15 minutos, pelo maior resto.
- Cada assunto tem no mínimo 60 minutos e no máximo 35% de `T`. O teto é dispensado
  quando K = 1. O excedente é redistribuído de forma determinística.
- Com poucos assuntos, 35% não cobre `T` (ex.: K = 2). Por isso o teto efetivo, em
  blocos, é `max(⌊35% · B⌋, ⌈B / K⌉)`, com `B = T/15`: todo o tempo de estudo é
  distribuído.
- Sem FOCO, os assuntos de MANUTENÇÃO entram em rodízio de prática.

**Sessões** (no máximo 60 minutos cada)

- **Prazo ≥ 14 dias:** começa com `LESSON` de 45 minutos quando há canônico. Depois
  vem `NOTEBOOK` enquanto houver pendentes (6 min por pendente, arredondado para 15).
  O resto é `PRACTICE`.
- **Prazo menor:** `LESSON` só entra se `missRate ≥ 0,6` e, quando entra, vem primeiro.
  Depois vem `NOTEBOOK` e, por fim, `PRACTICE`.
- **Assunto sem canônico:** recebe `NOTEBOOK` e `STUDY` (sem link). Nunca recebe
  `LESSON`, `PRACTICE` nem entra no simulado.

**Preenchimento dos dias**

- Round-robin ponderado suave, com peso igual aos minutos alocados e desempate pelo
  ranking.
- Cada assunto aparece no máximo 2 vezes por dia, a menos que só reste ele.
- Uma sessão que não cabe no dia é dividida em blocos de 15 minutos.
- Nenhum dia passa de `minutesPerDay`.

**Saída**

```
{ policy, today, examDate, minutesPerDay, horizon,
  subjects[{ rank, key, name, disciplineKey, canonicalTopicId?, q, m, p, r, priority, class, minutes }],
  days[{ date, kind, minutes, items[{ activity, subjectKey?, canonicalTopicId?, minutes,
                                      mock?{ roleId?, topicIds[], questionCount } }] }] }
```

- `priority` é exibido como decimal com 3 casas.
- Sem nenhuma prova importada, a resposta é 409 `NO_EXAM_DATA`.
- Nada é gravado.

## D8. Persistência (`V18__exam_diagnosis.sql`)

A migração é aditiva.

**Tabelas**

- **`ed_discipline` e `ed_subject`:** chave `(owner_id, key)`, com FK para `app_user`
  e para `qb_discipline` e `qb_topic`. FK composta garante que o canônico do assunto
  pertence à disciplina dona.
- **`ed_exam`:** metadados, digest, `exam_key` e `question_count`. Constraints
  `ed_exam_owner_digest_key` e `ed_exam_owner_key_key`.
- **`ed_question`:**
  - colunas `number`, `subject_key`, `answer_key`, `marked`, `outcome`;
  - `in_notebook` é uma coluna gerada;
  - `payload` JSONB com tema, página, páginas de origem (`sourcePages`), enunciado,
    alternativas, resolução e as fotos da questão (`photos[{page, sha256}]`);
  - CHECK de D5;
  - FK `(exam_id, owner_id)` com `ON DELETE CASCADE`.
- **`ed_image`:** `(exam_id, sha256)`, mídia PNG/JPEG, `bytea` de até 1 MiB,
  `ON DELETE CASCADE`. Guarda as fotos das páginas, uma linha por foto.
- **`ed_question_image`:** liga a questão às fotos das páginas dela, com a descrição
  derivada "Foto da página N da prova" como texto alternativo. Uma foto pode ligar-se a
  várias questões (mesma página). As fotos de páginas não usaram migração nova: a V18 já
  versionada guarda bytes em `ed_image`, a ligação em `ed_question_image` e a página no
  payload.
- **`ed_retry`:** `owner_id`, `question_id`, `operation_id`, `chosen`, `correct`,
  `answered_at`, com unicidade de `(owner_id, operation_id)` e
  `ON DELETE CASCADE`.

**Triggers**

- Imutabilidade em UPDATE nas tabelas `ed_*`. DELETE só ocorre por cascata a partir
  de `ed_exam`, mais a limpeza do catálogo órfão.
- `ed_retry_consistent`: `correct = (chosen = answer_key)`; a questão não está
  anulada pela banca; `chosen` está entre as alternativas.
- `ed_active_account_guard()`: em BEFORE INSERT de `ed_exam`, `ed_discipline`,
  `ed_subject` e `ed_retry`.

**Acesso e concorrência**

- O acesso fica em `JpaTakenExamStore` e `JpaExamQuestionStore`, com `EntityManager`
  e SQL nativo para `bytea`/`jsonb`, como em `JpaQuestionStore`.
- Corrida na importação: são traduzidas **apenas** as violações de
  `ed_exam_owner_digest_key` e `ed_exam_owner_key_key`. O UseCase relê numa nova
  transação depois do rollback (ADR 0001). As demais falhas de integridade são 500.
- Os scripts `local_app_data.py` e `vps_production_data.py` passam a conhecer o
  schema 18.

## D9. HTTP

Área `examdiagnosis.private`:

- cadeia `SESSION`, `jsonFailures=true`, CORS com credenciais em GET/POST/DELETE;
- acesso `ACCOUNT_PRINCIPAL`;
- `no-store` em todas as respostas.

| Rota | Sucesso | Erros específicos |
| --- | --- | --- |
| `POST /api/v1/me/taken-exams` | 201 `TakenExamImported{exam: TakenExamSummary, replayed: false}`; 200 com `replayed: true` | 400 `INVALID_PACKAGE{reason}`, 409 `EXAM_ALREADY_IMPORTED` / `CATALOG_CONFLICT{conflicts}` / `EXAM_QUOTA_EXCEEDED`, 413 `REQUEST_TOO_LARGE`, 415 `UNSUPPORTED_MEDIA_TYPE` / `UNSUPPORTED_CONTENT_ENCODING`, 429 `IMPORT_BUSY` |
| `GET /api/v1/me/taken-exams` | 200 `TakenExamList` | — |
| `GET /api/v1/me/taken-exams/{id}` | 200 `TakenExamDiagnosis{exam, diagnosis: ExamDiagnosisMetrics}` | 404 |
| `DELETE /api/v1/me/taken-exams/{id}` | 204 | 404 |
| `GET /api/v1/me/exam-questions` | 200 `ExamQuestionPage` (filtros `examId`, `disciplineKey`, `subjectKey`, `topicId`, `outcome`, `notebook`, `page`, `size ≤ 50`) | 400 |
| `GET /api/v1/me/exam-questions/{qid}` | 200 `ExamQuestionView` | 404 |
| `GET /api/v1/me/exam-questions/{qid}/images/{sha256}` | 200 `ExamImageContent{sha256, mediaType, description, base64}` (foto da página) | 400, 404 |
| `POST /api/v1/me/exam-questions/{qid}/retries` | 201 `ExamRetryOutcome`; 200 em replay | 400, 404, 409 `CONFLICT` / `QUESTION_VOIDED`, 415 `UNSUPPORTED_MEDIA_TYPE` |
| `GET /api/v1/me/exam-diagnosis` | 200 `ExamDiagnosisOverview` | — |
| `GET /api/v1/me/exam-study-plan?examDate&minutesPerDay` | 200 `StudyPlan` | 400, 409 `NO_EXAM_DATA` |

**Fotos das páginas:** a rota devolve JSON com Base64, não bytes, e só para uma foto
ligada à questão pedida. Isso preserva a regra
ArchUnit de DTO record e o contrato de erro JSON, e evita content sniffing. O
frontend cria um `Blob` e revoga a URL ao desmontar.

**Limites da importação:** um filtro restrito à rota de importação, depois da
segurança (401/403 vêm antes de 413), responde:

- 415 quando o tipo não é `application/json; charset=utf-8` ou há `Content-Encoding`
  comprimido;
- 413 acima de 12 MiB, inclusive sem `Content-Length`;
- 429 acima de 2 importações simultâneas por instância.

O body advice repete o modelo de `ImportRequestBodyAdvice`. O nginx local e o da VPS
ganham `client_max_body_size 13m` **só** nessa rota.

- **Onde o filtro roda:** `TakenExamImportLimits` é um filtro de servlet do próprio
  módulo, registrado logo depois do `springSecurityFilterChain` (a cadeia `SESSION` é
  compartilhada e a plataforma só compõe). Sem sessão e sem token, o CSRF responde 403
  antes da autorização; o visitante com sessão e token recebe 401.
- **Corpo sem `Content-Length`:** o body advice lê no máximo 12 MiB + 1 byte e responde 413.
  O conteúdo do pacote (UTF-8, campos extras ou duplicados) é do leitor da aplicação.

**DTOs (decisão do grupo 6):** `ExamContracts` em `examdiagnosis.web`, records fechados
com mapeadores explícitos:

- `TakenExamCounts{correct, wrong, blank, annulled, annulledIncludingKey, voided,
  assessed, percentage}`: `annulled` é dupla marcação e `voided`, anulada pela banca;
  `annulledIncludingKey` conta, entre as duplas marcações, as que tinham a letra certa
  entre as marcadas (D5; nunca passa de `annulled`); `percentage` é nulo sem questão
  avaliada.
- `TakenExamSummary{id, key, title, contest, board, year, role, appliedOn,
  canonicalRoleId, answerKeySource, answerKeyNote, importedAt, questionCount, counts,
  pending}`: os opcionais vêm como `null`.
- `TakenExamImported{exam, replayed}` e `TakenExamList{exams}`.
- `ExamDiagnosisMetrics{totals, examCount, pending, disciplines[], subjects[],
  prioritySubjectKeys[]}`, com `ExamDiagnosisDiscipline{key, name,
  canonicalDisciplineId, counts}` e `ExamDiagnosisSubject{key, disciplineKey, name,
  canonicalTopicId, counts, pending, examCount}`. O grupo 7 reaproveita
  `ExamDiagnosisMetrics` no consolidado.
- Erros: `INVALID_PACKAGE{reason}`; 409 `{error, conflicts?}`, com `conflicts`
  (`discipline:chave` ou `subject:chave`, até 20) só em `CATALOG_CONFLICT`.
- Parâmetro de consulta inesperado e ID fora do formato UUID: 400 `INVALID_REQUEST`.

**DTOs do caderno e do plano (decisão do grupo 7):** `ExamNotebookContracts` em `examdiagnosis.web`, records
fechados com mapeadores explícitos; os opcionais vêm como `null`. No `openapi.yaml`, o corpo do POST é
`ExamRetryRequest` e a resposta, `ExamRetryOutcome` (no Java, `RetryRequest` e `RetryOutcome`).

- `ExamQuestionPage{items, page, size, total}`: ordem da prova importada mais recente e do número; `page` a partir de
  0, `size` de 1 a 50 (padrão 20).
- `ExamQuestionView{id, examId, examTitle, answerKeySource, number, theme, page, sourcePages[], photos[],
  discipline{key, name, canonicalDisciplineId}, subject{key, name, canonicalTopicId}, statement, alternatives[],
  marked[], outcome, markedIncludesKey, notebook, answer, resolution, retryCount}`:
  - `statement` e `resolution` são texto; alternativas `{letter, text}`;
  - `sourcePages` são as páginas da questão (vazio sem `page`); `photos` são
    `ExamSourcePhoto{page, sha256, description}`, as fotos dessas páginas que vieram no pacote, por página. Vêm
    também na pendente: a foto é a prova com as marcações da pessoa, não o gabarito (a skill orienta a não escrever o
    gabarito na foto);
  - `notebook` é `PENDING`, `RESOLVED` ou `NOT_IN_NOTEBOOK`;
  - `answer` é `ExamAnswer{letter, voided}` (letra nula com `voided=true` na anulada pela banca); `answer` e
    `resolution` vêm nulos enquanto `PENDING`;
  - `markedIncludesKey` (D5) só não é nulo em `ANNULLED_MULTIPLE_MARK`: diz se a letra certa estava entre as
    marcadas, também enquanto `PENDING`, sem revelar qual é. É derivado de `answer_key` e `marked` na leitura,
    sem coluna nova.
- `ExamImageContent{sha256, mediaType, description, base64}`: `description` é o texto alternativo
  ("Foto da página N da prova").
- Nova tentativa: corpo `{operationId (UUID do cliente), chosenLetter}`; resposta `{questionId, operationId,
  chosenLetter, correct, correctLetter, resolution, notebook, answeredAt, replayed}`, sempre com a letra correta e a
  resolução, e `notebook` com a situação atual.
- `ExamDiagnosisOverview{diagnosis: ExamDiagnosisMetrics, notebook: ExamNotebookProgress{pending, resolved,
  subjects[{key, pending, resolved}]}}`: `subjects` só com os assuntos que têm questão no caderno, na ordem do
  diagnóstico; resolvidas = erros + brancos + duplas marcações − pendentes.
- `StudyPlan` segue a saída de D7: opcionais nulos, `priority` como texto decimal com 3 casas (só exibição) e
  `class` (`FOCUS`/`MAINTENANCE`).

**Erros do caderno e do plano:**

- questão ou foto de outro dono, inexistente ou não ligada à questão: 404 `NOT_FOUND`;
- `sha256` fora de `^[0-9a-f]{64}$`, filtro ou paginação inválidos, letra fora das alternativas, corpo inválido ou
  com campo extra: 400 `INVALID_REQUEST`;
- mesmo `operationId` com outra questão ou letra: 409 `CONFLICT`;
- questão anulada pela banca: 409 `QUESTION_VOIDED`;
- corpo que não é JSON: 415 `UNSUPPORTED_MEDIA_TYPE`;
- plano: `examDate` (`AAAA-MM-DD`) e `minutesPerDay` obrigatórios e únicos; fora do formato ou da faixa de D7 é 400
  `INVALID_REQUEST`, decidido pela aplicação (a faixa depende do relógio); sem provas, 409 `NO_EXAM_DATA`.

**Contratos:** `backend/openapi.yaml` com schemas fechados; a fábrica `ApiRoute.delete`;
`route-matrix.tsv` regenerado com justificativa; `ArchitectureTests`
(`examDiagnosisCoreConsumesOnlyQuestionCatalog`, `noModuleDependsOnExamDiagnosis` e
records web sem tipos do núcleo).

## D10. Frontend: área "Minhas provas" (`#/provas`)

- **Navegação:** `study-navigation.ts` ganha a área `exams: 'provas'`, com os
  parâmetros validados `secao` (`questoes`, `refazer` ou `plano`) e `prova` (UUID).
  `App.tsx` acrescenta o item "Minhas provas".
- **Visitante:** vê a explicação e o botão de entrar.
- **Identidade:** a área é montada com `key` igual à identidade e não grava nada em
  storage. Diante de 401, 403 ou 404, limpa os dados privados da tela.
- **Componentes:**
  - `exam-diagnosis-api.ts`: validadores com `contract.ts`; transporte só por
    `http-client.ts`; CSRF como em `attempt-api.ts`.
  - `ExamWorkspace`: abas Provas, Questões de provas, Refazer erradas e Plano.
  - `ExamImport`:
    - `<input type="file" accept="application/json">` com `FileReader`;
    - recusa no cliente acima de 12 MiB;
    - resumo local (concurso, cargo, questões, fotos das páginas) e confirmação antes do envio;
    - link "Baixar a skill de extração" e um resumo de como usar (D11).
  - `TakenExamList` e `ExamDiagnosisView`: visual de `SubjectReviewSummary.tsx`, com
    selo da origem do gabarito e exclusão com confirmação.
  - `ExamQuestionList`, `ExamQuestionCard` e `ExamImage` (`ExamPagePhoto`,
    `ExamSourcePhotos`):
    - texto simples do enunciado, das alternativas e da resolução;
    - fotos das páginas sempre visíveis, também na pendente, com rótulo "Página N",
      `alt = description`, botão "Ampliar a foto da página N" (tamanho original, com
      rolagem no quadro) e Blob URL revogada ao desmontar ou trocar;
    - sem nenhuma foto: "Sem foto da página de origem: confira a transcrição com a
      prova."; questão em várias páginas lista as páginas sem foto.
  - `ExamRetry`:
    - percorre as pendentes;
    - usa a marcação de alternativas de `AttemptPractice.tsx`;
    - `operationId` vem de `crypto.randomUUID()` e é reaproveitado ao repetir;
    - o gabarito, a resolução e a foto da página só aparecem depois da resposta: antes,
      só o texto (a foto mostra a marcação original da pessoa).
  - `StudyPlanView`: data da prova e horas por dia; lista por dia.
- **Links do plano:**
  - aula: `updateRoute({ area: 'lessons', topicId })`, só se a aula existir;
  - prática: `shortcuts.practice(topicId)`, que já existe;
  - simulado de reforço: preenchimento com vários assuntos em `AttemptComposer.tsx` e
    `AttemptWorkspace.tsx`. Hoje `directed-practice.ts` aceita um só.

## D11. Skill portátil de extração (`taken-exam-extraction`)

Pedido do usuário em 2026-12-09: escrever e disponibilizar uma skill que leia a prova
(PDF ou fotos) e gere o JSON da nossa API. Ela deve funcionar com o Claude e também
com assistentes de terceiros, como OpenCode e GPT.

### Formato e local

- **Formato:** segue o padrão aberto de Agent Skills, uma pasta com `SKILL.md` e
  frontmatter YAML (`name`, `description`). Claude Code, Claude.ai, OpenCode e Codex
  leem esse formato diretamente.
- **GPT sem suporte a skills:** o `SKILL.md` funciona como instrução de um GPT
  personalizado ou de um projeto, com os arquivos de `references/` anexados. O
  `README.md` da pasta explica isso para cada ferramenta.
- **Local:** `skills/taken-exam-extraction/`. O repositório é público, então a pasta
  fica acessível no GitHub.

```
skills/taken-exam-extraction/
  SKILL.md                      # fluxo, regras e checklist (agnóstico de fornecedor)
  README.md                     # instalação: Claude Code/Claude.ai, OpenCode, Codex, GPT
  references/
    package-format.md           # contrato do POST /api/v1/me/taken-exams, em prosa
    taken-exam-package.v1.schema.json   # JSON Schema 2020-12 do pacote
    catalog.md                  # disciplinas e assuntos canônicos (P01–S11) e cargos
    extraction-rules.md         # transcrição, marcações, gabarito, fotos das páginas, privacidade
  scripts/
    taken_exam_package.py       # build/validate, só biblioteca padrão (fonte única)
  examples/
    exam.json                   # exemplo sintético antes do build (fotos por caminho)
    paginas/                    # fotos sintéticas das páginas 2 e 3 do exemplo (PNG)
    taken-exam-package.json     # o mesmo exemplo pronto para importar
```

### Fluxo do `SKILL.md`

1. **Entradas:** PDF, fotos e, se houver, o gabarito oficial e a folha de respostas.
2. **Leitura das páginas:**
   - Se for PDF, converter as páginas em imagens quando a ferramenta tiver como
     (pdftoppm, PyMuPDF). Se não tiver, ler o PDF diretamente.
   - Transcrever fielmente enunciado e alternativas, sem corrigir o texto da banca.
3. **Marcações:**
   - Ler as marcações da pessoa: dupla marcação são duas letras; em branco, lista
     vazia.
   - Registrar a dúvida quando a marcação for ambígua (rasura, seta, círculo) e
     perguntar à pessoa.
4. **Gabarito:**
   - Usar o gabarito oficial quando fornecido (`OFFICIAL_FINAL` ou
     `OFFICIAL_PRELIMINARY`).
   - Sem gabarito oficial, resolver a questão e marcar `UNOFFICIAL`, com
     `answerKeyNote`.
5. **Classificação:** mapear disciplinas e assuntos para o catálogo canônico de
   `references/catalog.md` quando houver correspondência. Quando não houver, criar um
   assunto próprio sem canônico.
6. **Fotos das páginas:**
   - Enviar a foto original de cada página que tem questão, sem recortar nem editar o
     conteúdo e sem escrever o gabarito nela; capa e folha de respostas ficam de fora.
   - Figuras, tabelas e gráficos são descritos no texto da questão (`[Figura: …]`).
   - Questão que continua na página seguinte declara `sourcePages`.
   - Respeitar 1 MiB por foto e 8 MiB no total, reduzindo a foto (ex.: lado maior de
     1.600 px, JPEG com qualidade 75–85) se for preciso.
   - As fotos são opcionais: sem elas, o app avisa que a questão está sem fonte.
7. **Resolução:** opcional, passo a passo, marcada como gerada por IA.
8. **Pacote:** gerar o `exam.json`, com fotos por página e caminho relativo, e rodar
   `python -I scripts/taken_exam_package.py build <pasta> --out pacote.json`. Em
   seguida, rodar `validate`.
   - Assistente sem execução de código: entrega só o `exam.json` e o comando para a
     pessoa rodar.
   - Prova sem fotos: o pacote pode ser gerado diretamente.
9. **Conferência humana:** a checklist confere número de questões, marcações, gabarito
   e assuntos. Depois disso, importar em **Minhas provas**.
10. **Privacidade:** não publicar a prova nem o pacote; guardá-los em pasta privada.
    A skill não chama a API sozinha nem pede credenciais.

### Fonte única e sincronia com a API

- **Script:** o `scripts/taken_exam_package.py` da skill é a fonte única. Não há
  cópia em `scripts/`. Os testes em `scripts/tests/` importam a skill pelo caminho, e
  o job `scripts-tests` os executa.
- **Schema:** o `taken-exam-package.v1.schema.json` precisa ser equivalente ao
  componente `TakenExamPackage` do `backend/openapi.yaml`. Um teste de contrato no
  backend compara os dois.
- **Exemplos:**
  - o exemplo pronto precisa ser aceito pelo validador Java e pelo script;
  - um pacote inválido de referência precisa ser recusado pelos dois;
  - os vetores de digest ficam em `references/` e são usados pelos dois lados.
- **Catálogo:** o `catalog.md` é gerado a partir dos enums `Discipline`, `Topic` e
  `TargetRole`. Um teste falha se ele divergir.

### Distribuição

- **No GitHub:** a pasta `skills/taken-exam-extraction/`.
- **No app:** um zip determinístico (`taken-exam-extraction.zip`), gerado por
  `scripts/build_skill_bundle.py` e versionado em `frontend/public/downloads/`.
  - Um teste confere que o zip corresponde à pasta.
  - A tela de importação de **Minhas provas** tem o link "Baixar a skill de
    extração" e um resumo de como usar.
  - O download é público: a skill não contém dados privados.
- **Exemplos:** só sintéticos. Nenhuma prova real entra na skill nem no repositório.

## D12. Testes

- **Domínio puro:**
  - todas as combinações de resultado;
  - `CatalogMerge`;
  - invariantes de `TakenExam`;
  - `Retry`;
  - `ExamDiagnosis`.
- **`StudyPlanPolicy`:**
  - saídas de referência (golden);
  - determinismo;
  - soma de minutos por dia ≤ limite;
  - dias finais para N = 1, 2, 3, 13, 14 e 180;
  - nenhuma `LESSON` ou `PRACTICE` sem canônico;
  - desempates, mínimo e teto.
- **PostgreSQL isolado:**
  - constraints e CHECK de resultado;
  - FK de canônico divergente;
  - triggers (imutabilidade, retry, conta inativa);
  - cascata e limpeza do catálogo;
  - compatibilidade com dados da V17;
  - corrida no mesmo digest.
- **HTTP real:**
  - visitante 401; sessão expirada 401; conta inativa 401;
  - CSRF ausente ou inválido 403; troca de senha pendente 403;
  - outro dono 404, sem efeito;
  - 413, 415, 429; campo extra ou duplicado 400;
  - schemas conforme o `openapi.yaml`; `no-store`;
  - gabarito ausente em pendente;
  - replay e conflito de `operationId`;
  - acervo público e pool de simulado inalterados.
- **Vitest:**
  - validadores da API;
  - importação (arquivo grande, inválido e sucesso);
  - rota `#/provas`;
  - limpeza ao trocar de identidade;
  - gabarito oculto até responder;
  - Blob URL revogada; foto com rótulo da página, texto alternativo e ampliação;
  - aviso de questão sem foto; questão em várias páginas;
  - em Refazer erradas, sem foto antes da resposta e com foto depois;
  - links condicionais do plano.
- **Playwright real (`e2e/exam-diagnosis.real.spec.ts`):** importar → diagnóstico →
  refazer (foto só depois da resposta) → resolver → plano → prática → Questões de provas
  com fotos e aviso de sem fonte; segunda conta não vê a prova nem as fotos (404); 360 e
  1.440 px. Um passo no CI roda esse teste.
