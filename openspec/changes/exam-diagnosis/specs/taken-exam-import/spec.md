# taken-exam-import

## ADDED Requirements

### Requirement: Pacote de prova realizada

O app SHALL aceitar provas realizadas somente no formato `taken-exam-package/v1`,
gerado fora do app.

- **Conteúdo:** metadados da prova, origem do gabarito, disciplinas e assuntos da
  prova, questões com enunciado e alternativas em texto simples, gabarito (letra ou
  anulada), marcações da pessoa e, opcionalmente, as fotos originais das páginas da
  prova (PNG/JPEG em Base64, uma por página), fonte da verdade de cada questão.
- **Páginas da questão:** `page` e, para a questão em várias páginas, `sourcePages`
  (crescente, começando em `page`). A questão se liga às fotos das páginas dela.
- **Fotos opcionais:** um pacote sem fotos SHALL ser aceito.
- **Validação:** o servidor SHALL validar o pacote inteiro antes de gravar.
- **Recusas:** o servidor MUST recusar com 400 `INVALID_PACKAGE`, sem gravar nada,
  quando o pacote tiver:
  - campo extra ou duplicado;
  - gabarito ou marcação fora das alternativas;
  - foto de página sem questão, duas fotos da mesma página ou a mesma foto em duas
    páginas;
  - `sourcePages` fora de ordem, repetida ou que não começa em `page`;
  - imagem ou referência de imagem dentro do enunciado, das alternativas ou da
    resolução, ou texto vazio;
  - mídia diferente do declarado;
  - Base64 não canônico;
  - hash divergente;
  - texto com marcação;
  - limites excedidos.

#### Scenario: Pacote válido
- **WHEN** a conta envia um pacote válido com 40 questões e as fotos das 10 páginas da prova
- **THEN** recebe 201 com o resumo da prova importada
- **AND** a prova aparece na lista de Minhas provas

#### Scenario: Pacote inconsistente
- **WHEN** o pacote declara a marcação "F" numa questão com alternativas de A a E, ou uma foto cujo SHA-256 não confere
- **THEN** recebe 400 `INVALID_PACKAGE` com o motivo genérico
- **AND** nenhuma prova, questão, imagem ou entrada de catálogo é gravada

#### Scenario: Pacote com fotos das páginas
- **WHEN** o pacote traz as fotos das páginas 2 e 3 e a questão 3 declara `sourcePages` [3, 4]
- **THEN** a importação é aceita
- **AND** a questão 3 fica ligada à foto da página 3, com o texto alternativo "Foto da página 3 da prova"
- **AND** as questões da página 4 ficam sem foto

#### Scenario: Pacote sem fotos
- **WHEN** o pacote não traz nenhuma foto de página
- **THEN** a importação é aceita e as questões ficam sem fonte

#### Scenario: Foto inválida, repetida ou de página repetida
- **WHEN** o pacote traz uma foto de página sem questão, duas fotos da página 2 ou a mesma foto para as páginas 2 e 3
- **THEN** recebe 400 `INVALID_PACKAGE` com o motivo `INVALID_IMAGE`
- **AND** nada é gravado

#### Scenario: Resultado declarado divergente
- **WHEN** uma questão declara `declaredOutcome` CORRECT, mas a marcação difere do gabarito
- **THEN** a importação é recusada com 400 `INVALID_PACKAGE`

### Requirement: Importação privada e somente por conta

A importação e todas as leituras de provas SHALL exigir conta autenticada.

- **Rejeições:** visitante, sessão expirada e conta inativa MUST receber 401 antes do
  controller. CSRF ausente ou inválido MUST receber 403.
- **Privacidade:** provas, questões e fotos das páginas importadas SHALL ser visíveis somente
  ao dono e MUST NOT entrar:
  - no acervo de questões;
  - nos simulados;
  - na API pública;
  - no Pages;
  - nas respostas a outra conta.
- **Outro dono:** recurso de outro dono SHALL responder 404, indistinguível de
  inexistente.
- **Cache:** todas as respostas SHALL usar `Cache-Control: no-store`.

#### Scenario: Visitante tenta importar
- **WHEN** um visitante sem conta envia um pacote válido
- **THEN** recebe 401 `UNAUTHENTICATED`
- **AND** nada é gravado

#### Scenario: Outra conta conhece o identificador
- **WHEN** outra conta consulta ou exclui a prova pelo UUID
- **THEN** recebe 404
- **AND** a prova continua intacta para o dono

#### Scenario: Acervo inalterado
- **WHEN** a conta importa uma prova
- **THEN** a consulta pública de questões e o sorteio de simulados não mudam

### Requirement: Importação idempotente e limitada

A importação SHALL ser idempotente pelo digest do pacote canônico, por conta.

- **Mesmo pacote:** reenviar o mesmo pacote SHALL devolver a prova existente com
  `replayed: true`, sem gravar nada.
- **Mesma chave, conteúdo diferente:** um pacote diferente com a mesma `exam.key` MUST
  receber 409 `EXAM_ALREADY_IMPORTED`.
- **Limites do corpo:** corpo acima de 12 MiB MUST receber 413. Tipo de conteúdo
  diferente de JSON UTF-8, ou corpo comprimido, MUST receber 415.
- **Capacidade:** acima de 2 importações simultâneas por instância, a resposta MUST
  ser 429 com `Retry-After`.
- **Cota:** cada conta SHALL ter no máximo 30 provas (409 `EXAM_QUOTA_EXCEEDED`).

#### Scenario: Resposta perdida
- **WHEN** a pessoa reenvia o mesmo arquivo depois de uma falha de rede
- **THEN** recebe a mesma prova com `replayed: true`
- **AND** não há duplicação

#### Scenario: Importações concorrentes
- **WHEN** duas requisições com o mesmo pacote chegam ao mesmo tempo
- **THEN** uma grava e a outra devolve a prova gravada
- **AND** nenhuma outra falha de integridade é tratada como replay

### Requirement: Catálogo próprio com vínculo canônico opcional

O pacote SHALL declarar as disciplinas e os assuntos da prova, gravados no catálogo
da conta.

- **Vínculo canônico:** cada disciplina ou assunto MAY apontar para o catálogo
  canônico do app (`Discipline`/`Topic`). Quando há vínculo, o tópico canônico MUST
  pertencer à disciplina canônica da disciplina dona.
- **Reaproveitamento:** uma chave já existente na conta SHALL ser reaproveitada se for
  idêntica. Se divergir, a resposta MUST ser 409 `CATALOG_CONFLICT`.
- **Catálogo do app:** o catálogo canônico e o acervo MUST NOT mudar.

#### Scenario: Assunto sem correspondência canônica
- **WHEN** a prova tem um assunto "Legislação municipal" sem `canonicalTopicId`
- **THEN** a importação aceita o assunto
- **AND** o diagnóstico o mostra, sem link de aula ou prática

#### Scenario: Chave reutilizada com outro significado
- **WHEN** uma segunda prova declara a chave `concordancia` com outra disciplina
- **THEN** recebe 409 `CATALOG_CONFLICT` com a chave
- **AND** nada é gravado

### Requirement: Diagnóstico da prova

O servidor SHALL calcular o resultado de cada questão a partir do gabarito e da
marcação:

- `CORRECT`: uma marcação igual ao gabarito;
- `WRONG`: uma marcação diferente;
- `BLANK`: nenhuma marcação;
- `ANNULLED_MULTIPLE_MARK`: duas ou mais marcações;
- `VOIDED_BY_BOARD`: questão anulada pela banca.

**Totais:** o diagnóstico SHALL mostrar totais por resultado, por disciplina e por
assunto, em ordem de prioridade (proporção de erros, depois quantidade, depois
chave).

**Percentual:** calculado sobre as questões não anuladas pela banca.

**Origem do gabarito:** SHALL ser exibida sempre. Gabarito não oficial MUST ter aviso
para conferir com o gabarito da banca.

**Limites:** a UI MUST NOT prever aprovação nem afirmar domínio do assunto.

#### Scenario: Prova com duplas marcações
- **WHEN** a prova de 40 questões tem 26 marcações únicas corretas e 2 duplas marcações que incluem a letra certa
- **THEN** o diagnóstico mostra 24 acertos e 2 anuladas por dupla marcação, indicando que a letra certa estava entre as marcadas

#### Scenario: Gabarito não oficial
- **WHEN** a prova foi importada com `answerKeySource` UNOFFICIAL
- **THEN** a lista e o diagnóstico mostram o aviso de gabarito não oficial

### Requirement: Exclusão definitiva pelo dono

O dono SHALL poder excluir definitivamente uma prova, depois de confirmar na
interface.

- **O que é apagado:** questões, fotos das páginas e novas tentativas da prova, mais as
  entradas de catálogo que nenhuma outra prova usa.
- **Sem efeito colateral:** a exclusão MUST NOT afetar outras provas ou contas.

#### Scenario: Excluir para corrigir
- **WHEN** o dono exclui a prova e reimporta um pacote com o gabarito oficial
- **THEN** a prova antiga e suas novas tentativas deixam de existir
- **AND** a nova importação é aceita com a mesma chave

### Requirement: Skill portátil de extração disponível

O projeto SHALL disponibilizar a skill `taken-exam-extraction`, que lê uma prova em PDF
ou fotos e gera um pacote `taken-exam-package/v1` aceito por `POST
/api/v1/me/taken-exams`.

- **Formato:** padrão aberto de Agent Skills (`SKILL.md` com `name` e `description`),
  utilizável no Claude, no OpenCode e no Codex.
- **GPT:** a pasta SHALL incluir instruções para uso como GPT personalizado.
- **Distribuição:** a skill SHALL ficar disponível no repositório público e como zip
  para baixar na tela de importação do app.

#### Scenario: Pessoa usa o próprio assistente
- **WHEN** uma pessoa instala a skill no OpenCode e entrega as fotos da prova
- **THEN** obtém um pacote que o validador da skill aprova
- **AND** a importação em Minhas provas aceita o pacote

#### Scenario: Assistente sem execução de código
- **WHEN** o assistente não consegue rodar o script da skill
- **THEN** entrega o `exam.json` e o comando `build` para a pessoa rodar

### Requirement: Skill em sincronia com a API

A skill MUST conter somente exemplos sintéticos e MUST NOT conter provas reais,
credenciais ou chamadas automáticas à API.

Testes automatizados SHALL falhar quando a skill divergir da API em qualquer destes
pontos:

- o JSON Schema da skill e o contrato do `backend/openapi.yaml`;
- o catálogo da skill e os enums canônicos;
- o resultado do exemplo válido e do inválido no validador da skill e no do servidor;
- o zip disponibilizado e a pasta da skill.

#### Scenario: Contrato muda sem atualizar a skill
- **WHEN** um campo do pacote muda no `openapi.yaml` sem mudar o schema da skill
- **THEN** o teste de equivalência falha no CI
