# study-experience

## ADDED Requirements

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
