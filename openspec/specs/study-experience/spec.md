# study-experience Specification

## Purpose
Organizar a experiência de estudo em etapas visuais distintas (início, configuração e realização do simulado) e numa biblioteca de aulas navegável, com linguagem visual clara, foco na realização e nenhuma correção revelada antes da conclusão.

## Requirements

### Requirement: Três etapas visuais distinguíveis

A experiência proposta SHALL distinguir início, configuração e realização do simulado,
com uma ação principal reconhecível em cada etapa e navegação coerente entre elas.

#### Scenario: Iniciar um treino a partir da página inicial

- **WHEN** o estudante escolhe montar um simulado
- **THEN** a composição é apresentada separadamente da página inicial
- **AND** a realização começa somente após a ação de início na composição

### Requirement: Resumo e controles de composição

A composição SHALL manter cargo, quantidade por disciplina, assuntos opcionais e
variações opcionais, com total visível e validação de 1 a 100 questões inteiras.

#### Scenario: Quantidade fora do intervalo

- **WHEN** as quantidades resultam em zero, mais de100 ou valor não inteiro
- **THEN** a ação de início fica indisponível e o motivo aparece junto ao resumo

#### Scenario: Composição em celular

- **WHEN** a interface é apresentada em largura de390px
- **THEN** campos e resumo se organizam em uma coluna, sem corte lateral
- **AND** o total e a ação de início permanecem acessíveis durante a configuração

### Requirement: Realização focada e estados explícitos

A realização SHALL priorizar enunciado, alternativas e navegação, distinguir questões
respondidas e não respondidas e confirmar a conclusão sem antecipar correção.

#### Scenario: Selecionar e limpar uma alternativa

- **WHEN** o estudante seleciona ou limpa uma alternativa
- **THEN** a seleção e o mapa de progresso refletem a escolha
- **AND** a interface não indica acerto ou gabarito durante a realização

#### Scenario: Concluir com questões não respondidas

- **WHEN** o estudante pede a conclusão
- **THEN** a confirmação apresenta quantas questões foram respondidas
- **AND** permite continuar respondendo antes da confirmação final

### Requirement: Isolamento do estudo visual

O protótipo SHALL identificar dados demonstrativos e operar sem API, banco, login,
analytics ou armazenamento persistente. Não deve representar aceite da UI de produção.

#### Scenario: Explorar as telas do protótipo

- **WHEN** o usuário configura e realiza um exemplo
- **THEN** nenhuma tentativa, resposta ou decisão editorial é escrita na aplicação
- **AND** os exemplos não representam seleção real do acervo conforme os filtros

### Requirement: Biblioteca das aulas existentes

A biblioteca SHALL apresentar as51 aulas do mapa público versionado, agrupadas nas
cinco disciplinas, com busca por assunto/disciplina e filtros locais combináveis.

#### Scenario: Buscar um assunto sem acento

- **WHEN** o usuário procura "interpretacao" na biblioteca
- **THEN** encontra a aula de Interpretação de Textos
- **AND** os resultados respeitam a disciplina selecionada

#### Scenario: Busca sem correspondência

- **WHEN** busca e filtro não encontram aula
- **THEN** a interface apresenta estado vazio e permite limpar busca/filtros

### Requirement: Leitura e ligação com a prática

O estudo visual SHALL incluir uma prévia textual identificada, índice da disciplina,
navegação entre aulas e acesso ao material completo por seu caminho de teoria conhecido.
Não deve inventar progresso pessoal nem substituir silenciosamente o conteúdo original.

#### Scenario: Ler a aula completa

- **WHEN** o usuário abre uma prévia e escolhe o material completo
- **THEN** acessa a página pública de teoria correspondente ao mapa versionado
- **AND** figuras, fórmulas e exercícios permanecem no material original

#### Scenario: Levar um assunto para a composição

- **WHEN** o usuário escolhe praticar um assunto da aula
- **THEN** a composição demonstrativa recebe a disciplina, assunto e uma questão
- **AND** nenhuma tentativa é criada no servidor antes de uma futura integração aprovada

### Requirement: Navegação de produção preserva a realização e a identidade
A interface SHALL preservar independentemente simulado e prática ao navegar entre
início, simulados, aulas/prática e consulta. SHALL ocultar conteúdo durante verificação
de identidade e limpar ambos ao trocar conta/logout. MUST NOT guardar respostas no
navegador ou anunciar salvamento antes de confirmação.

#### Scenario: Alternar entre um simulado e uma prática
- **WHEN** inicia prática de aula tendo simulado em andamento e alterna entre eles
- **THEN** ambos mantêm escolhas/filas/comandos/estados próprios e nenhum é substituído

#### Scenario: Trocar de conta com resposta tardia
- **WHEN** muda de identidade enquanto uma das realizações está oculta e responde depois
- **THEN** nenhum contexto privado anterior reaparece em qualquer das duas realizações

#### Scenario: Consultar aula com resposta pendente
- **WHEN** o estudante visita uma aula durante uma realização e volta a Simulados
- **THEN** a escolha, o estado de salvamento e o comando de retry são preservados
- **AND** cancelar uma proposta de nova prática mantém a realização anterior

#### Scenario: Trocar de conta enquanto a realização está oculta
- **WHEN** a verificação identifica outra conta ou logout em qualquer área
- **THEN** o contexto anterior é desmontado e uma resposta tardia não reaparece

### Requirement: Aulas completas na produção
A integração React SHALL oferecer as51 aulas pelo mapa conhecido, busca/filtro,
navegação e leitura completa com figuras/fórmulas/exercícios. A prática iniciada
na aula SHALL ter fluxo próprio, sem preencher ou abrir o compositor de simulados.
O acesso ao original SHALL continuar independente da API de questões.

#### Scenario: Ler teoria e praticar o assunto
- **WHEN** abre uma aula, confere cargo/assunto e escolhe Praticar
- **THEN** inicia prática própria de até cinco questões fixas exclusivas de PRATICA_AULA daquele assunto/cargo
- **AND** a correção aparece somente ao encerrar a prática, sem substituir um simulado

### Requirement: Direção visual Foco nas telas de estudo

A navegação lateral, o início, a montagem, a realização, o resultado, o histórico, a
biblioteca, o leitor de aulas nativas e a prática da aula SHALL seguir a direção Foco.
Ela usa superfícies em cartões, uma ação principal por etapa e enunciado de pelo
menos 18px. Os comportamentos, textos de estado e contratos aprovados nas specs
anteriores MUST permanecer inalterados.

#### Scenario: Realização no celular

- **WHEN** o estudante responde a uma questão em largura de 390px
- **THEN** progresso e acesso ao mapa ficam no topo, e "Anterior" e "Próxima" ficam no rodapé
- **AND** não há rolagem horizontal da página

#### Scenario: Gabarito durante a realização

- **WHEN** o estudante seleciona uma alternativa em qualquer tema
- **THEN** a interface marca apenas a seleção, sem cor ou texto de acerto ou erro

### Requirement: Biblioteca pede a disciplina antes de listar

Decisão do usuário em 2026-11-13. Sem disciplina escolhida nem busca, a biblioteca
SHALL pedir a escolha de uma disciplina e MUST NOT listar as aulas. Escolhida a
disciplina, SHALL listar somente as aulas dela, em cartões de mesma altura. A busca
continua atravessando as disciplinas e identifica a disciplina de cada resultado.
As 51 aulas permanecem acessíveis por disciplina e pela busca.

#### Scenario: Abrir a biblioteca sem filtro

- **WHEN** o estudante abre a biblioteca sem disciplina nem busca
- **THEN** vê os cartões das disciplinas e o pedido de escolha, sem lista de aulas

#### Scenario: Escolher uma disciplina

- **WHEN** o estudante escolhe Português
- **THEN** vê apenas as aulas de Português, todas com a mesma altura de cartão

### Requirement: Aulas nativas legíveis nos dois temas

O leitor SHALL exibir as aulas nativas com tokens nos dois temas, incluindo blocos de
destaque, tabelas, fórmulas e grades de percentual. Figuras SVG SHALL permanecer
legíveis no tema escuro. O conteúdo e a validação dos documentos MUST NOT mudar.

#### Scenario: Ler uma aula no tema escuro

- **WHEN** o estudante abre qualquer uma das 51 aulas no tema escuro
- **THEN** texto, rótulos de bloco, tabelas e fórmulas atendem ao contraste mínimo
- **AND** as figuras aparecem sobre placa clara, sem perda de traços ou legendas

### Requirement: Resumo e revisão filtrável do resultado

Após o encerramento, o resultado SHALL mostrar pontos, percentual e a proporção de
acertos, erros e em branco, com legenda numérica. A revisão SHALL permitir ver
todas as questões ou somente erros e em branco. Cada questão revisada exibe o
estado em texto.

#### Scenario: Filtrar erros e em branco

- **WHEN** o estudante escolhe "Erros e em branco"
- **THEN** a revisão lista só as questões erradas ou não respondidas, mantendo a numeração original

### Requirement: Retorno à aula a partir da revisão

Cada questão revisada SHALL oferecer "Rever a aula" e "Praticar este assunto" para o
assunto da questão. Os atalhos MUST aparecer somente após o encerramento e MUST
NOT encerrar ou substituir outra realização em andamento. São exceções: a questão
cujo assunto não tem aula nativa, que fica sem atalhos, e o resultado da prática
exibido dentro da própria aula, em que os atalhos levariam à mesma aula.

#### Scenario: Rever a aula de uma questão errada

- **WHEN** o estudante escolhe "Rever a aula" em uma questão de P07
- **THEN** o leitor abre a aula nativa P07 completa
- **AND** o resultado continua disponível pelo histórico

#### Scenario: Praticar com uma prática em andamento

- **WHEN** o estudante escolhe "Praticar este assunto" tendo outra prática em andamento
- **THEN** a interface segue a troca explícita de prática já definida, sem descartar respostas silenciosamente

#### Scenario: Resultado da prática dentro da aula

- **WHEN** o estudante encerra a prática no painel da própria aula
- **THEN** o resultado não mostra "Rever a aula" nem "Praticar este assunto"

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

### Requirement: Visão geral no início da aula

O leitor SHALL exibir, no início de cada uma das 51 aulas e antes do texto completo,
uma visão geral com o tempo estimado de leitura e um trecho por seção de conteúdo, na
ordem da aula. O tempo MUST NOT passar de 15 minutos (3.000 palavras a 200 palavras
por minuto) e SHALL ficar entre 15% e 35% das palavras da aula.

#### Scenario: Abrir uma aula longa
- **WHEN** o estudante abre a aula A07
- **THEN** antes do texto da aula vê "Visão geral da aula" com "Cerca de N min de leitura", com N de no máximo 15
- **AND** a visão geral traz um trecho por seção de conteúdo, na ordem da aula

### Requirement: Navegação a partir da visão geral

Cada trecho da visão geral SHALL levar à seção completa com o foco nela, sem mudar a
rota. A visão geral SHALL poder ser pulada e recolhida, SHALL abrir expandida e MUST
NOT gravar preferência ou progresso.

#### Scenario: Ir da visão geral para a seção completa
- **WHEN** o estudante escolhe "Ler a seção completa" no trecho da seção 9 da A07
- **THEN** a página leva à seção 9 e o foco fica nela
- **AND** a rota da aula continua a mesma

#### Scenario: Pular ou recolher a visão geral
- **WHEN** o estudante escolhe "Ir para a aula completa" ou recolhe a visão geral
- **THEN** chega ao início do texto da aula ou vê a visão geral recolhida
- **AND** ao reabrir a aula a visão geral aparece de novo expandida, sem nada gravado

#### Scenario: Tela estreita
- **WHEN** o estudante abre uma aula com visão geral numa tela de 360 px, em qualquer tema
- **THEN** a visão geral aparece com a largura toda e o contraste legível
- **AND** a página não ganha rolagem horizontal

### Requirement: Visão geral fiel à aula

O conteúdo da visão geral SHALL vir somente do texto da própria aula. Todo número,
ordinal, artigo, lei, parágrafo, prazo e percentual citado na visão geral MUST
aparecer no texto da aula. Cada visão geral SHALL registrar a versão do documento da
aula que resumiu, e uma mudança no documento SHALL fazer a verificação falhar até o
resumo ser revisto. Os documentos nativos das aulas, o compilador e o validador MUST
NOT mudar por causa da visão geral.

#### Scenario: Referência inexistente na aula
- **WHEN** um resumo cita um artigo, uma lei ou um número que não está no texto da aula
- **THEN** a verificação automática do acervo falha indicando a aula e o termo

#### Scenario: Aula alterada depois do resumo
- **WHEN** o documento de uma aula muda e o resumo dela não é atualizado
- **THEN** a verificação automática falha porque a versão registrada no resumo não confere

### Requirement: Aula sem visão geral disponível

Se a visão geral de uma aula não existir, não carregar ou for inválida, o leitor SHALL
abrir a aula completa normalmente, sem a visão geral e sem mensagem de erro, e com o
sumário e a prática funcionando como antes.

#### Scenario: Falha ao carregar a visão geral
- **WHEN** o arquivo da visão geral de uma aula falha na rede ou na validação
- **THEN** a aula completa abre com o sumário lateral e sem o bloco de visão geral
