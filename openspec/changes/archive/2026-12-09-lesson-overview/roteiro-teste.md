# Roteiro de teste do usuário — lesson-overview

O sistema local roda em <http://127.0.0.1:8088>, a aplicação empacotada por `scripts/local_app.py`.
- As aulas abrem sem login.
- Não é preciso criar dados: a visão geral não grava nada.
- Depois de cada atualização do app, recarregue com **Ctrl+F5**, para o navegador não usar o estilo antigo.

Comece pelas aulas da prova (Assistente Administrativo) e confira pelo menos uma de cada outra área. Sugestões:
- **A07** (Ética e Sigilo, a maior, com 15 min);
- **A03** (Processos Administrativos);
- **P04**, **I05** e **M03**;
- **S01** (LDB).

## 1. Computador (janela larga, acima de 1100 px)

| # | Passos | Resultado esperado |
| --- | --- | --- |
| 1.1 | Aulas → Assistente Administrativo → A07. | Antes do texto da aula aparece "Visão geral da aula · cerca de 15 min", com um trecho por seção, na ordem da aula. |
| 1.2 | Leia o começo de dois ou três trechos. | O texto não encosta na borda do quadro. Cada trecho é separado por uma linha fina, sem caixa própria. |
| 1.3 | Olhe a largura da tela, no seu monitor 16:9 com zoom de 120%. | O leitor ocupa a largura da janela. O painel "Nesta aula" fica à esquerda e o texto ocupa o resto, com linhas de leitura confortáveis. |
| 1.4 | Num trecho do meio (ex.: "9. LGPD…"), clique em "Ler a seção completa". | A página vai até essa seção no texto completo, e o endereço continua `#/aulas/A07`. O painel "Nesta aula" destaca a seção. |
| 1.5 | Volte ao topo e clique em "Ir para a aula completa". | A página vai até o começo do texto da aula. |
| 1.6 | Clique no botão de recolher da visão geral. | Os trechos somem e fica só o cabeçalho. Clicando de novo, eles voltam. |
| 1.7 | Vá para outra aula e volte à A07. | A visão geral reabre expandida. Nada ficou marcado. |
| 1.8 | Troque o tema (Claro/Escuro) no topo. | A visão geral continua legível nos dois temas. |
| 1.9 | Abra A03, P04, I05, M03 e S01. | Todas mostram a visão geral com até 15 min. Confira um ou dois trechos contra a seção completa: o resumo não pode afirmar algo que a aula não diz. |
| 1.10 | Abra uma tela que não é aula (ex.: Início ou Aulas). | Ela continua com a largura de antes, centralizada. |

## 2. Celular (ou janela estreita, até 1100 px)

No navegador do computador: F12 → modo dispositivo (Ctrl+Shift+M) → 360 ou 390 px.

| # | Passos | Resultado esperado |
| --- | --- | --- |
| 2.1 | Abra a A07. | A visão geral aparece logo abaixo do botão "SUMÁRIO DA AULA", na largura toda. |
| 2.2 | Clique em "Ler a seção completa" num trecho. | A página vai até a seção, e o título não fica escondido atrás do botão fixo. |
| 2.3 | Role a página para os lados. | A página não rola na horizontal. |

## 3. Sobre o conteúdo

- Cada resumo foi escrito só a partir do texto da própria aula e conferido seção por seção por um segundo revisor.
- Os números, artigos e leis do resumo existem no texto da aula. Isso é conferido automaticamente.
- **Interpretação a confirmar:**
  - "Pegadinhas", "Exemplos resolvidos" e "Resumo de prova" são tratados como seções de apoio.
  - Em parte das aulas, essas seções não têm trecho próprio, e o conteúdo delas aparece nos pontos das seções correspondentes.
  - Diga se prefere um trecho próprio de pegadinhas em todas as aulas. Algumas aulas, como a A07, já estão perto do limite de 15 min.

## Como relatar

Para cada problema, informe:
- a aula;
- a largura da janela (computador ou celular);
- o tema;
- o passo do roteiro;
- o que aconteceu.

Uma captura de tela ajuda. Para erro de conteúdo, informe também o trecho do resumo e a seção da aula.
