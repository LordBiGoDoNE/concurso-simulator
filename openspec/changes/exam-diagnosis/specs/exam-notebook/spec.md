# exam-notebook

## ADDED Requirements

### Requirement: Seção Questões de provas

A área Minhas provas SHALL ter a seção Questões de provas.

- **Conteúdo:** todas as questões importadas pela conta, de todas as provas, com
  enunciado, alternativas, imagens, marcação, resultado, assunto e prova de origem.
- **Crescimento:** a seção cresce a cada prova importada.
- **Filtros:** prova, disciplina, assunto da prova, assunto canônico, resultado e
  situação no caderno.
- **Paginação:** até 50 itens por página.

#### Scenario: Duas provas importadas
- **WHEN** a conta tem duas provas importadas e filtra pelo assunto canônico P07
- **THEN** vê as questões de concordância das duas provas, com a prova de origem de cada uma

### Requirement: Imagens privadas da questão

As imagens das questões SHALL ser servidas somente ao dono.

- **Formato:** JSON com Base64, `no-store` e a descrição usada como texto
  alternativo.
- **Outro dono:** imagem de outra prova ou de outra conta MUST receber 404.

#### Scenario: Tirinha na questão
- **WHEN** o dono abre uma questão com tirinha
- **THEN** vê a imagem com o texto alternativo da descrição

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

#### Scenario: Acertar uma pendente
- **WHEN** a pessoa responde corretamente uma questão pendente
- **THEN** vê que acertou, a letra correta e a resolução
- **AND** a questão passa a resolvida, enquanto o diagnóstico da prova continua com o resultado original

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
