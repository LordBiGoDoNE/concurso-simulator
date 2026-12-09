# study-experience

## ADDED Requirements

### Requirement: Sumário lateral da aula

O leitor SHALL exibir, junto de cada uma das 51 aulas, um sumário com uma entrada
por seção da aula, usando o título de seção que o documento já tem, na ordem do
documento, e os subtítulos da seção atual. Escolher uma entrada SHALL levar à seção
ou ao subtítulo e mover o foco para ele, sem mudar a rota da aula. O sumário MUST NOT
alterar o conteúdo, os documentos nativos ou a validação das aulas.

#### Scenario: Abrir uma aula longa

- **WHEN** o estudante abre a aula A07 numa tela larga
- **THEN** vê, ao lado da aula, o sumário com todas as seções da aula na ordem do texto
- **AND** os subtítulos aparecem só sob a seção em que ele está

#### Scenario: Ir para um subtítulo

- **WHEN** o estudante escolhe no sumário o subtítulo "Anonimização e pseudonimização" da A07
- **THEN** a página leva a esse subtítulo e o foco fica nele
- **AND** a rota da aula continua a mesma

#### Scenario: Conteúdo preservado

- **WHEN** o sumário é exibido em qualquer uma das 51 aulas
- **THEN** o texto, as figuras, o "Mapa do conteúdo" e o índice da disciplina continuam presentes
- **AND** os documentos nativos e a verificação de reprodutibilidade das aulas não mudam

### Requirement: Posição de leitura acompanha a rolagem

O sumário SHALL marcar automaticamente a seção e o subtítulo que estão na linha de
leitura enquanto o estudante rola a página, em qualquer sentido, sem depender de
clique, e SHALL manter a entrada atual visível dentro do próprio sumário sem mover a
página. A marcação MUST ser exposta a tecnologias assistivas como posição atual.

#### Scenario: Descer a página

- **WHEN** o estudante rola a A07 até o texto da seção 9 passar pela linha de leitura
- **THEN** o sumário marca a seção 9 como atual e expande seus subtítulos
- **AND** a seção 8 deixa de estar marcada

#### Scenario: Subir a página

- **WHEN** o estudante volta da seção 9 para o meio da seção 6
- **THEN** o sumário marca a seção 6 e o subtítulo dela que está na linha de leitura

#### Scenario: Fim da aula

- **WHEN** o estudante chega ao fim da página
- **THEN** a última seção da aula fica marcada, mesmo que seu título não alcance a linha de leitura

#### Scenario: Entrada atual fora da área visível do sumário

- **WHEN** a seção atual está abaixo da parte visível do sumário
- **THEN** o sumário rola por conta própria até mostrá-la, e a página não se move

### Requirement: Sumário da aula em telas estreitas

Em telas estreitas, o leitor SHALL oferecer o mesmo sumário por um botão que mostra
a seção atual e abre a lista com a posição marcada. O painel SHALL fechar com Esc,
clique fora ou escolha de destino, devolvendo o foco ao botão quando fechado por Esc,
e a página MUST NOT ganhar rolagem horizontal a partir de 360 px de largura.

#### Scenario: Consultar a posição no celular

- **WHEN** o estudante, numa tela de 390 px, rola até a seção 11 da A07
- **THEN** o botão do sumário mostra o título da seção 11
- **AND** ao abrir o painel, a seção 11 aparece marcada

#### Scenario: Fechar pelo teclado

- **WHEN** o painel está aberto e o estudante pressiona Esc
- **THEN** o painel fecha e o foco volta ao botão do sumário

### Requirement: Sumário sem progresso pessoal

O sumário SHALL indicar só a posição atual de leitura. MUST NOT marcar seções como
lidas ou concluídas, nem guardar posição ou progresso no navegador ou no servidor.

#### Scenario: Reabrir uma aula

- **WHEN** o estudante sai de uma aula no meio e a abre de novo
- **THEN** a aula abre no início, com a primeira seção marcada
- **AND** nenhuma seção aparece como lida e nenhum dado de leitura foi gravado
