# new-student-experience

## MODIFIED Requirements

### Requirement: Índice acima da leitura
O sistema SHALL posicionar o índice de aulas da disciplina antes do título da aula,
identificar o cabeçalho como Nesta Disciplina - nome da disciplina e permitir que
o leitor utilize toda a largura disponível em sua área. Em telas acima de 1100 px,
essa área SHALL ser dividida entre o sumário da aula e a coluna da aula, ao lado
dele; em telas de até 1100 px, a aula SHALL usar a largura toda da área.

#### Scenario: Navegar pelo índice
- **WHEN** o estudante abre uma aula ou escolhe outra pelo índice
- **THEN** o índice permanece acima do leitor, com a aula atual identificada
- **AND** teclado, histórico e layout responsivo continuam disponíveis sem criar atividades.

#### Scenario: Largura da aula conforme a tela
- **WHEN** o estudante abre uma aula numa tela acima de 1100 px
- **THEN** a aula ocupa a coluna ao lado do sumário da aula, dentro da área do leitor
- **AND** numa tela de até 1100 px a aula ocupa a largura toda da área do leitor, sem rolagem horizontal.

### Requirement: Aula nativa no layout da aplicação
O sistema SHALL apresentar as 51 aulas como conteúdo nativo da página, com um
único título e a largura da coluna da aula: ao lado do sumário da aula em telas
acima de 1100 px e a largura toda do leitor em telas de até 1100 px. Teoria,
exemplos resolvidos, tabelas, fórmulas, esquemas e fontes SHALL permanecer
disponíveis sem depender da API ou do site antigo.
Os exercícios SHALL ser oferecidos somente pelo painel de prática existente.

#### Scenario: Ler uma aula convertida
- **WHEN** o estudante abre qualquer aula do catálogo
- **THEN** o conteúdo é renderizado diretamente no layout atual, sem iframe,
  cabeçalhos duplicados ou navegação de versões anteriores
- **AND** as fontes e exemplos permanecem acessíveis, com exercícios no painel recolhido.

#### Scenario: Usar o sumário e rever uma aula
- **WHEN** o estudante escolhe uma seção do sumário ou um atalho de revisão
- **THEN** o sumário mantém a rota da aula e foca a seção correspondente
- **AND** o atalho de revisão abre a aula nativa, preservando o cargo compatível.

#### Scenario: Avançar ou voltar uma aula
- **WHEN** o estudante escolhe Próxima aula ou Aula anterior no final da leitura
- **THEN** a nova aula abre no topo da página, com foco no título
- **AND** o carregamento do documento não restaura a posição inferior anterior.

#### Scenario: Falha de carregamento do documento
- **WHEN** o documento da aula não pode ser carregado
- **THEN** a página informa a falha e permite tentar novamente sem iniciar uma prática
- **AND** respostas tardias de outra aula não substituem o conteúdo selecionado.
