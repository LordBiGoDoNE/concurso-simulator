# exam-study-plan

## ADDED Requirements

### Requirement: Plano calculado sob demanda

A conta SHALL obter um plano de ação informando a data da próxima prova e as horas de
estudo por dia.

- **Entradas aceitas:** data de 1 a 180 dias à frente; de 30 a 720 minutos por dia,
  em múltiplos de 15. Entradas fora disso MUST receber 400.
- **Cálculo:** o plano SHALL ser calculado a cada consulta, com todas as provas
  importadas da conta e a situação atual do caderno de erros.
- **Persistência:** o plano MUST NOT ser gravado.
- **Sem provas:** a conta sem provas importadas MUST receber 409 `NO_EXAM_DATA`.

#### Scenario: Recalcular depois de resolver pendentes
- **WHEN** a pessoa resolve pendências de um assunto e consulta o plano de novo com as mesmas entradas
- **THEN** a prioridade desse assunto cai ou se mantém, nunca sobe

### Requirement: Prioridade determinística e transparente

A política `exam-study-plan/v1` SHALL ordenar os assuntos pela prioridade
`frequência × taxa de erro × presença`.

- **Taxa de erro:** pendentes valem mais que erros já resolvidos.
- **Cálculo:** a comparação SHALL ser feita com aritmética exata e desempates
  estáveis.
- **Determinismo:** entradas iguais SHALL produzir planos idênticos.
- **Transparência:** cada assunto SHALL mostrar questões, erros, pendentes, número de
  provas em que aparece e a prioridade.
- **Limites:** o plano MUST NOT afirmar domínio nem prever aprovação.

#### Scenario: Assunto recorrente com pendências
- **WHEN** P07 aparece com erros pendentes em duas provas e P02 tem um erro em uma prova
- **THEN** P07 fica à frente de P02

### Requirement: Cronograma diário

O plano SHALL distribuir os dias até a véspera da prova.

- **Limite diário:** nenhum dia pode passar das horas informadas.
- **Blocos:** o tempo é dividido em blocos de 15 minutos.
- **Atividades:** aula, prática, caderno de erros, estudo sem link, simulado de
  reforço, correção do simulado e revisão leve.
- **Véspera:** o último dia antes da prova SHALL ser revisão leve, de até 60 minutos,
  sem questão nova.
- **Simulado de reforço:** com dois dias ou mais, o plano SHALL ter um simulado de
  reforço com os assuntos canônicos prioritários: na penúltima data, com até 13 dias de
  estudo; com 14 dias ou mais, na antepenúltima data, seguido da correção do simulado
  na penúltima.

#### Scenario: Uma semana com seis horas por dia
- **WHEN** faltam 7 dias e a pessoa informa 6 horas por dia
- **THEN** o plano tem 6 dias de estudo
- **AND** o dia 5 traz o simulado de reforço e o dia 6 a revisão leve
- **AND** os primeiros dias concentram os assuntos prioritários, sem passar de 360 minutos em nenhum dia

#### Scenario: Prova amanhã
- **WHEN** a prova é amanhã
- **THEN** o plano tem um único dia, de revisão leve

### Requirement: Links para estudar

Cada atividade de um assunto com vínculo canônico SHALL levar ao recurso existente:

- **Aula:** aula do assunto, quando ela existe.
- **Prática:** prática pelo assunto.
- **Simulado:** simulado de reforço pré-preenchido com cargo e assuntos, para a
  pessoa conferir e iniciar no composer.

Assunto sem vínculo canônico MUST NOT receber link de aula, prática ou simulado.

#### Scenario: Iniciar o simulado de reforço
- **WHEN** a pessoa escolhe o simulado de reforço do plano
- **THEN** o composer abre com o cargo e os assuntos canônicos prioritários preenchidos
- **AND** a pessoa pode ajustar antes de iniciar
- **AND** a insuficiência de acervo aparece como no composer atual
