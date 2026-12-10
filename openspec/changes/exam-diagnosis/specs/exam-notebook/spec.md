# exam-notebook

## ADDED Requirements

### Requirement: Seção Questões de provas

A área Minhas provas SHALL ter a seção Questões de provas.

- **Conteúdo:** todas as questões importadas pela conta, de todas as provas, com
  enunciado, alternativas, fotos das páginas de origem, marcação, resultado, assunto
  e prova de origem.
- **Crescimento:** a seção cresce a cada prova importada.
- **Filtros:** prova, disciplina, assunto da prova, assunto canônico, resultado e
  situação no caderno.
- **Paginação:** até 50 itens por página.

#### Scenario: Duas provas importadas
- **WHEN** a conta tem duas provas importadas e filtra pelo assunto canônico P07
- **THEN** vê as questões de concordância das duas provas, com a prova de origem de cada uma

### Requirement: Fotos privadas das páginas da questão

As fotos originais das páginas da prova SHALL ser a fonte da verdade da questão e
SHALL ser servidas somente ao dono.

- **Formato:** JSON com Base64, `no-store` e a descrição "Foto da página N da prova"
  usada como texto alternativo.
- **Exibição:** em Questões de provas, cada foto SHALL aparecer com o rótulo
  "Página N" e poder ser ampliada a um tamanho legível, também na questão pendente
  (a foto mostra a prova com as marcações da pessoa, não o gabarito).
- **Sem fonte:** a questão sem nenhuma foto SHALL mostrar o aviso "Sem foto da página
  de origem: confira a transcrição com a prova." A questão em várias páginas SHALL
  indicar as páginas sem foto.
- **Outro dono:** foto de outra prova, de outra conta ou não ligada à questão MUST
  receber 404.

#### Scenario: Questão com foto da página
- **WHEN** o dono abre uma questão da página 2, cuja foto veio no pacote
- **THEN** vê a foto com o rótulo "Página 2" e o texto alternativo "Foto da página 2 da prova"
- **AND** pode ampliá-la

#### Scenario: Questão sem foto
- **WHEN** o dono abre uma questão cuja página não tem foto
- **THEN** vê o aviso "Sem foto da página de origem: confira a transcrição com a prova."

#### Scenario: Foto de outra conta
- **WHEN** outra conta pede a foto de uma questão que não é dela
- **THEN** recebe 404

### Requirement: Caderno de erros

Toda questão `WRONG`, `BLANK` ou `ANNULLED_MULTIPLE_MARK` SHALL entrar no caderno de
erros como pendente.

- **Resolução:** a questão sai de pendente quando a pessoa a acerta numa nova
  tentativa no app.
- **Anulada pela banca:** questão `VOIDED_BY_BOARD` MUST NOT entrar no caderno.
- **Gabarito oculto:** enquanto a questão está pendente, a resposta da API MUST NOT
  conter o gabarito nem a resolução.

#### Scenario: Questão pendente
- **WHEN** a pessoa abre uma questão errada que ainda não acertou
- **THEN** vê a própria marcação e o resultado, sem a letra correta nem a resolução

### Requirement: Refazer erradas com correção no servidor

O modo Refazer erradas SHALL apresentar as questões pendentes. Ao receber uma
resposta, o servidor SHALL corrigi-la e devolver o resultado, a letra correta, a
resolução e a nova situação no caderno.

- **Registro:** cada nova tentativa SHALL ser registrada.
- **Idempotência:** a mesma operação reenviada SHALL devolver o mesmo resultado. A
  mesma operação com outra letra MUST receber 409.
- **Recusas:** letra fora das alternativas MUST receber 400. Questão anulada pela
  banca MUST receber 409.
- **Prova intacta:** uma nova tentativa MUST NOT alterar o resultado original da
  prova.
- **Foto depois da resposta:** em Refazer erradas, antes de responder a pessoa vê só o
  texto da questão; a foto da página (com a marcação original) SHALL aparecer somente
  depois da resposta, junto da correção.

#### Scenario: Acertar uma pendente
- **WHEN** a pessoa responde corretamente uma questão pendente
- **THEN** vê que acertou, a letra correta, a resolução e a foto da página de origem
- **AND** a questão passa a resolvida, enquanto o diagnóstico da prova continua com o resultado original

#### Scenario: Antes de responder
- **WHEN** a pessoa abre uma pendente em Refazer erradas e ainda não respondeu
- **THEN** vê o enunciado e as alternativas em texto, sem a foto da página, o gabarito nem a resolução

#### Scenario: Errar de novo
- **WHEN** a pessoa erra de novo
- **THEN** vê a letra correta e a resolução
- **AND** a questão continua pendente

#### Scenario: Reenvio após falha de rede
- **WHEN** a mesma operação é reenviada
- **THEN** o servidor devolve o resultado original, sem registrar uma segunda tentativa

### Requirement: Diagnóstico consolidado

A conta SHALL ver um diagnóstico consolidado de todas as suas provas.

- **Totais:** por disciplina e por assunto, com pendentes e resolvidas do caderno.
- **Ordem:** a mesma prioridade do diagnóstico da prova.
- **Escopo:** o consolidado MUST considerar somente as provas da própria conta.

#### Scenario: Progresso no caderno
- **WHEN** a pessoa resolve 3 das 5 pendentes de M03
- **THEN** o consolidado mostra M03 com 2 pendentes e 3 resolvidas
