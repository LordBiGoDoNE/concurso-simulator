# Proposal

Issue: [#308](https://github.com/LordBiGoDoNE/concurso-simulator/issues/308).
Épica: `epic/exam-diagnosis`, criada da `main` `820053a` em 2026-12-09.

## Why

Hoje o app ajuda a estudar com aulas, prática e simulados de questões do acervo, mas
não sabe nada sobre as provas que a pessoa **já fez**. Depois de uma prova real, o
diagnóstico é feito à mão, fora do app, sem nenhum registro.

Foi assim com a prova de Secretário de Escola de Limeira 01/2026 (Instituto Avança
SP). A candidata acertou 26/40, ou 24/40 se as duas duplas marcações forem anuladas:

- Português: 2/10.
- Matemática: 0/5. Em quatro questões a conta certa estava no rascunho, mas o X foi
  para outra letra.
- Informática: 5/5.
- Escolares: 19/20.

O usuário pediu em 2026-12-09 uma funcionalidade para:

- importar provas já realizadas, a partir de PDF ou fotos;
- analisar as questões erradas;
- montar um plano de ação com direcionamento para os assuntos errados;
- ter uma seção separada de questões de provas, que cresce a cada prova adicionada.

## What Changes

- **Importação de provas realizadas (`taken-exam-package/v1`).**
  - A extração das páginas é feita **fora do app**. O resultado é um pacote JSON
    com metadados, catálogo, questões em texto simples, gabarito, marcações e,
    opcionalmente, as fotos originais das páginas da prova em Base64, como fonte da
    verdade de cada questão (decisão do usuário de 2026-12-10; sem recortes de figuras).
  - A pessoa escolhe o arquivo na nova área **Minhas provas**, confere um resumo e
    confirma. O frontend envia JSON; não há upload multipart.
  - A importação é idempotente pelo digest do pacote.
- **Skill portátil de extração (`skills/taken-exam-extraction/`).**
  - Lê a prova em PDF ou fotos e gera o JSON da nossa API (`POST
    /api/v1/me/taken-exams`).
  - Segue o padrão aberto de Agent Skills (`SKILL.md`), que Claude, OpenCode e Codex
    leem. Inclui instruções para usar como GPT personalizado.
  - Traz o JSON Schema do pacote, o catálogo canônico, regras de extração, o script
    `build`/`validate` (só biblioteca padrão) e exemplos sintéticos.
  - Testes mantêm schema, catálogo e exemplos em sincronia com a API.
  - Fica disponível no GitHub e como zip para baixar na tela de importação do app.
- **Questões privadas por conta.**
  - As questões e as fotos das páginas só são visíveis ao dono.
  - Nunca entram no acervo, nos simulados de outras pessoas nem no Pages.
  - Exigem **conta logada** (Google ou ADM). Visitante vê só o convite para entrar.
- **Catálogo próprio das provas.**
  - O pacote declara disciplinas e assuntos da prova.
  - Cada um pode apontar para o catálogo canônico (`portugues`, P07, M03…), o que
    liga a aula, a prática por assunto e o simulado de reforço.
  - Assuntos sem correspondência continuam válidos, mas sem esses links.
  - Enums e tabelas do `questionbank` não mudam.
- **Diagnóstico.**
  - O resultado de cada questão é calculado pelo servidor: acerto, erro, em branco,
    anulada por dupla marcação ou anulada pela banca.
  - Totais por disciplina e por assunto, por prova e consolidados.
  - Indicação da origem do gabarito: oficial definitivo, oficial preliminar ou não
    oficial.
- **Questões de provas e caderno de erros.**
  - Seção com todas as questões importadas, com filtros por prova, disciplina,
    assunto, resultado e pendência.
  - Toda questão errada, em branco ou anulada por dupla marcação fica **pendente**
    até ser acertada no modo **Refazer erradas**.
  - O gabarito só aparece depois da resposta, e a correção é feita no backend.
- **Plano de ação determinístico (`exam-study-plan/v1`).**
  - A pessoa informa a data da próxima prova e as horas por dia.
  - O app prioriza os assuntos pelos erros, pela frequência nas provas e pelas
    pendências do caderno.
  - Gera um cronograma diário com aula, prática, caderno, simulado de reforço e
    revisão leve na véspera.
  - É calculado a cada consulta e não é salvo.
- **Exclusão definitiva** de uma prova pelo dono, com questões, imagens e novas
  tentativas.

## Fora do escopo

- OCR ou LLM dentro do app; upload multipart; imagens SVG.
- Edição de questões importadas. Para corrigir um gabarito, a pessoa exclui e
  reimporta a prova, e as novas tentativas se perdem.
- Revelar o gabarito de uma questão pendente sem responder.
- Compartilhar ou publicar questões importadas, ou usá-las no acervo, nos simulados
  ou no Pages.
- Novos concursos ou cargos no catálogo global, mudanças nos enums e tabelas do
  `questionbank`, simulados para outros cargos.
- Alimentar o painel por assunto (`subject-review/v1`) com as provas importadas.
- Persistir o plano, marcar o progresso dos dias, lembretes.
- Pontuação negativa (estilo Cebraspe).
- Exclusão de conta.
- Smoke do login Google real na VPS (#221).
- Mescla de visitante com conta.

## Capabilities

### New Capabilities

- `taken-exam-import`: pacote de prova realizada, importação privada, catálogo
  próprio, diagnóstico por prova, listagem e exclusão.
- `exam-notebook`: seção Questões de provas, fotos privadas das páginas, caderno de erros e
  modo Refazer erradas, diagnóstico consolidado.
- `exam-study-plan`: política `exam-study-plan/v1` e sua apresentação com links para
  aula, prática e simulado de reforço.

### Modified Capabilities

Nenhuma.

## Impact

- **Backend:**
  - módulo novo `br.com.concursosimulator.examdiagnosis` (domain, application,
    infrastructure, web);
  - migração aditiva `V18__exam_diagnosis.sql` (tabelas `ed_*`);
  - `backend/openapi.yaml`;
  - `ApiRoute.delete`;
  - `ArchitectureTests`, `HttpRouteMatrixTests` e `route-matrix.tsv`;
  - `JpaAdministrativeAccounts.hasHistory` passa a considerar `ed_exam`.
- **Frontend:**
  - `study-navigation.ts`, `App.tsx`;
  - componentes `Exam*` e `StudyPlanView`, `exam-diagnosis-api.ts`;
  - `AttemptComposer.tsx`/`AttemptWorkspace.tsx`, para o preenchimento do simulado
    com vários assuntos;
  - testes Vitest e Playwright.
- **Scripts e infraestrutura:**
  - skill `skills/taken-exam-extraction/` (com o script `taken_exam_package.py`),
    testes em `scripts/tests/`, `scripts/build_skill_bundle.py` e o zip em
    `frontend/public/downloads/`;
  - `scripts/local_app_data.py` e `scripts/vps_production_data.py` (schema 18);
  - `nginx.conf` local e da VPS (limite de corpo só na rota de importação);
  - `.gitignore` (`/provas-privadas/`).
- **Documentação:**
  - `docs/exam-diagnosis.md`;
  - exemplos sintéticos e vetores de digest dentro da skill;
  - README e registro de entregas no arquivamento.
- **Dados reais:** provas reais nunca entram no Git. O teste local usa
  `provas-privadas/`, que fica ignorado.
- **Deploy:** não é coberto pela aprovação do pacote. Exige confirmação própria do
  usuário no momento da release na VPS.
