# Roteiro de teste do usuário — lesson-reading-outline

Sistema local em <http://127.0.0.1:8088> (aplicação empacotada, `scripts/local_app.py`).
As aulas abrem sem login. Não é preciso criar dados: o sumário não grava nada.

Teste em pelo menos uma aula longa de Administrativo e uma de Escolar. Sugestões:
**A07** (Ética e Sigilo, 14 seções), **A03** (Processos Administrativos) e **S01** (LDB).

## 1. Computador (janela larga, acima de 1100 px)

| # | Passos | Resultado esperado |
| --- | --- | --- |
| 1.1 | Aulas → Assistente Administrativo → A07. | À esquerda da aula aparece o painel "Nesta aula" com todas as seções, na ordem do texto. A primeira ("Objetivos do módulo") aparece destacada. |
| 1.2 | Role a página para baixo devagar, com a roda do mouse, até a seção 9. | O destaque muda sozinho de seção conforme o texto passa pelo terço de cima da tela. Na seção 9, os subtítulos dela aparecem embaixo. |
| 1.3 | Continue rolando dentro da seção 9. | O subtítulo em que você está fica marcado com uma barra azul (por exemplo, "Definições do art. 5º", "Anonimização e pseudonimização"). |
| 1.4 | Role para cima até a seção 6. | O destaque volta para a seção 6 e os subtítulos da 9 somem. |
| 1.5 | Aperte End (ou role até o fim). | "Referências e conteúdos auxiliares" fica destacada e o painel rola sozinho para mostrá-la. A página não pula. |
| 1.6 | Clique em "Anonimização e pseudonimização" no painel (com a seção 9 destacada). | A página vai até esse subtítulo, e o endereço continua `#/aulas/A07`. |
| 1.7 | Use Tab dentro do painel e Enter numa seção. | Leva à seção pelo teclado; o foco fica na seção escolhida. |
| 1.8 | Troque o tema (Claro/Escuro) no topo. | O painel continua legível nos dois temas. |
| 1.9 | Vá para outra aula (Próxima aula) e volte à A07. | A aula reabre no início, com a primeira seção destacada. Nada ficou marcado como lido. |
| 1.10 | Na A07 e na S01, clique na **penúltima** seção do painel. | A página vai até ela. Observe qual entrada fica destacada: se a página já não consegue rolar mais e o destaque cai na última seção, anote (comportamento de fim de página previsto na spec; queremos saber se incomoda). |

## 2. Celular (ou janela estreita, até 1100 px)

No navegador do computador: F12 → modo dispositivo (Ctrl+Shift+M) → 360 ou 390 px.

| # | Passos | Resultado esperado |
| --- | --- | --- |
| 2.1 | Abra a A07. | No topo da aula aparece o botão "SUMÁRIO DA AULA" com o nome da seção atual. O painel lateral não aparece. |
| 2.2 | Role até a seção 11. | O botão fica fixo no topo e passa a mostrar "11. LGPD: bases legais…". |
| 2.3 | Toque no botão. | Abre a lista de seções com a 11 destacada e visível. |
| 2.4 | Toque fora da lista. | A lista fecha. |
| 2.5 | Abra de novo e escolha "9. LGPD: alcance…". | A lista fecha, a página vai para a seção 9 e o título não fica escondido atrás do botão. |
| 2.6 | Abra a lista e aperte Esc (teclado). | A lista fecha e o foco volta ao botão. |
| 2.7 | Role a página toda para os lados. | Não há rolagem horizontal da página (tabelas largas rolam dentro da própria caixa, como antes). |

## 3. O que continua igual

- O "Mapa do conteúdo" dentro do texto e o índice "Nesta Disciplina" continuam lá.
- O texto, as figuras, as animações e o botão de praticar a aula não mudaram.

## Como relatar

Para cada problema: aula, largura da janela (computador/celular), tema, o passo do
roteiro e o que aconteceu. Uma captura de tela ajuda.
