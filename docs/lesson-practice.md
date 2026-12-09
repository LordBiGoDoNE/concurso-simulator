# Prática independente das aulas

Spec original `lesson-practice`, issue #148, integrada à main pelo #154.
A evolução por assunto da #161 foi integrada pelo PR #176 (`226d2e5`). A #173
amplia o acervo para25 por assunto/modalidade, com sorteio de até cinco por prática; teste do usuário precede publicação/revisões.

## Comportamento

Aulas → abrir assunto → **Começar prática** inicia diretamente um treino do assunto, com
até cinco bases próprias sorteadas do acervo completo, sem abrir a configuração de simulados. Se houver de uma
a quatro bases elegíveis, usa essas bases; zero retorna insuficiência, sem buscar
questões no outro acervo. Correção, gabarito e resolução aparecem ao encerrar.
**Voltar à aula** retorna ao assunto, preservando o cargo público atual se
compatível ou abrindo exploração livre. Nenhum cargo é atribuído à nova prática.

Simulado e prática possuem realização, fila de respostas, comando idempotente e
histórico independentes. Iniciar prática não substitui um simulado. Trocar a própria
prática exige confirmação e é bloqueado durante operação pendente. Navegar entre
áreas mantém as filas montadas; troca de identidade/logout limpa ambos os contextos
e ignora respostas tardias. Visitante mantém tentativas temporárias por até24h,
sem histórico permanente nem transferência automática ao entrar na conta.

O painel de desempenho e revisão por assunto continua usando somente simulados.
O histórico da prática é acessível somente pela conta e mostra o assunto do treino.

## Identidade dos acervos e compatibilidade

A destinação é parte da identidade imutável da coleção de origem. Namespace
`lesson-practice-v1` significa `PRATICA_AULA`; demais origens representam
`SIMULADO`, preservando a interpretação de todas as bases existentes. `QuestionOrigin`
deriva essa destinação; não há flag enviada pelo navegador para mover bases.

V11 adiciona `qb_question.purpose` gerado dessa origem, índices e proteções de banco.
Um namespace reservado preexistente impede a migração, para não reclassificar dados
antigos silenciosamente. Origem/chave não podem ser alteradas; revisões não mudam
a coleção da base. Duplicar semanticamente um item sob uma identidade nova exige
triagem editorial: a separação de IDs não prova originalidade de conteúdo.

Consulta pública padrão e pool do compositor filtram antes de contar/paginar ou
capturar. Histórico e janela de métricas filtram modalidade antes do limite. A
prática nova captura modo/assunto em snapshot formato4, com `composition: null`,
e aceita apenas fontes fixas. Práticas históricas formato3 preservam sua composição;
formatos1/2 continuam simulados. O codec preserva campos imutáveis do JSON antigo
ao salvar resposta/conclusão, sem acrescentar modalidade nesses formatos.

V14 permite a captura por assunto; V15 amplia somente seu teto de cinco para 25.
V1–V14 não foram reescritas. JPA continua `validate` e `open-in-view=false`.
Após criar snapshots4, a versão antiga da aplicação não é um rollback de leitura
compatível. Uma recuperação usa backup privado e sua imagem exata em destino
novo; não iniciar binário anterior sobre registros de prática.

## HTTP e responsabilidades

- `POST /api/v1/lesson-practices`: `{commandId,topicId}`. Não recebe quantidade
  livre nem destinação. Comando repetido recupera a mesma tentativa; payload
  incompatível retorna409.
- `GET /api/v1/lesson-practices/availability?topicId=...`: disponibilidade
  própria e `maximum: 5`, sem conteúdo de correção. `available` informa todo o pool,
  mesmo quando atinge ou ultrapassa25; uma nova captura escolhe no máximo cinco.
- `GET /api/v1/lesson-practices/{id}`, `PUT /{id}/answers/{itemId}`,
  `POST /{id}/finish`, `GET /{id}/result`: mesma posse/expiração/controle de versão e
  projeção privada dos simulados. Resultado antecipado retorna409.
- `GET /api/v1/me/lesson-practices`: histórico próprio paginado; visitante401.
- Usar um ID no endpoint da outra modalidade retorna404. Contratos JSON tipados,
  erros genéricos e `no-store`; nenhum endpoint expõe gabarito antes de encerrar.

Spring Security identifica conta/visitante e aplica acesso técnico/CSRF antes do
controller. O controller converte HTTP/DTOs; os UseCases coordenam portas; domínio
valida posse, modalidade, captura e transições; infraestrutura executa transações
e consultas. Não foram criados filtros com regras de posse nem tokens manuais.
Os testes HTTP passam pela cadeia real, incluindo visitante, CSRF, duas contas,
404 entre modalidades, replay, insuficiência e disponibilidade pública separada.
Testes estruturais não substituem a revisão semântica pendente.

## Conteúdo e testes locais

`editorial/lesson-practice/2026-10/*.jsonl` contém255 candidatos novos, cinco por cada
um dos51 assuntos, com enunciados, alternativas, resolução e fontes. O compilador
`scripts/compile_lesson_practice.py` gera pacote/seleção/relatório em diretório ignorado
`backend/build/lesson-practice/editorial/`. UUIDs de alternativas são determinísticos;
fingerprints usam o contrato binário Java, conferido por teste de integração.

O compilador não acessa rede/DB nem aprova. O launcher deliberado `questionBankLocal`
aceita o pacote específico, confere fontes/hash/classificação/seleção/fingerprint
antes de abrir o banco e importa exclusivamente rascunhos. A elegibilidade exige
decisão editorial específica sobre seleção/digests/destino, conforme tarefa5.3.

`LessonPracticePackageTests` compila o lote real e ensaia preview, recusa de
confirmação, importação e replay em PostgreSQL efêmero, mantendo todos os255 em
rascunho. Fixtures de navegador são sintéticas e isoladas; suas decisões editoriais
não aprovam conteúdo real nem escrevem no banco do operador.

Backup/restore local aceita schemas V10–V18 completos e contíguos (V15 da #173; V16 e V17 da #177, esta com qb_decision_batch e qb_decision_batch_item; V18 da #308, com as tabelas ed_* das provas realizadas), registra a versão real e
exige o inventário fechado daquela versão: V10/V11 preservam as tabelas originais;
V12 acrescenta as quatro tabelas qb_import_*; V13 acrescenta admin_registration;
V14–V16 mantêm o mesmo inventário fechado. Histórico completo/checksum/imagem
continuam obrigatórios; schema desconhecido não é aceito por ter tabelas parecidas.
Um banco local migrado apenas pela branch isolada da #177 (V14 → V16 → V17, sem V15)
não sobe com o binário integrado (Flyway sem `outOfOrder`) nem é aceito pelo backup:
recrie-o a partir de um backup V14 ou V15 e deixe o binário integrado aplicar V15–V17
em ordem. Não renumerar nem reescrever migrações para acomodar esse banco.
Mantém exigência de checksum, imagem exata e destino vazio. Schema desconhecido,
histórico incompleto e tabela ausente ou extra são recusados. Imagens continuam excluindo fontes editoriais, testes,
pacotes, backups e segredos do contexto permitido.

Para testar manualmente após atualização local: abrir uma aula e iniciar prática;
responder e conferir que não há correção antecipada; voltar ao simulado e verificar
seu estado; encerrar prática e conferir a resolução; retornar à aula. Na conta,
retomar cada modo por seu histórico. Em celular, conferir mapa, foco/teclado e
confirmação final. Não publicar ou disparar review check até o aceite local.

## Habilitação para teste local

Em2026-10-24 o usuário autorizou habilitar os255 itens no operador local8088 e
definiu manter funcionalidades/conteúdos autorizados habilitados nesse ambiente
antes de testar/validar e enviar ao GitHub. A seleção exata foi submetida/aprovada
pelos UseCases editoriais; há cinco questões próprias por cada um dos51 assuntos.
Não é necessário pedir novamente aprovação local genérica para preparar o teste
do escopo autorizado. Registrar fingerprints/digests/destino continua necessário;
aceite final, revisão por modelo, merge e publicação seguem seus próprios marcos.

## Prática por assunto — #161

Implementação local dos grupos 1–4 em `lesson-practice-by-topic`. Novos inícios e
disponibilidade recusam `roleId` com 400. Visualização, encerramento e histórico
usam DTO próprio com `topicId`, sem cargo da realização; `roleIds` editoriais dos
itens são preservados. Simulados continuam exigindo cargo. A seleção filtra
PRATICA_AULA/aprovação/assunto/fonte fixa, sem filtrar cargo, com até cinco sorteadas e meta de acervo25 na #173.

Criação nova usa identidade canônica `lesson-practice/v2` + assunto; não reinterpreta
hash de criação v1. Comando antigo incompatível retorna 409. Respostas/conclusões
antigas mantêm replay original, posse e expiração; não há regravação de capturas.
`RunView`/`RunTransport` compartilham somente os campos da fila; `AttemptView`
continua exigindo cargo e `PracticeView` exige assunto. Painel/chaves/seleção usam
assunto. Metadados editoriais e métricas dos simulados permanecem separados.

A #173 implementa a ampliação sobre a #161 integrada, sem formato novo. A V15
autorizada altera exclusivamente o CHECK do teto de formato 4; não regrava dados.
Capturas formato4 anteriores de1–25 permanecem legíveis; novas práticas ficam em1–5.
Formato3 histórico conserva seu teto de cinco.
Replay de criação v2 anterior recupera os cinco itens capturados, mesmo com pool
atual maior. Criação v1 continua sem ser reinterpretada como v2; resposta/conclusão
e leitura histórica permanecem operáveis conforme a #161. Não há truncamento.
Atualizar frontend/API juntos: o cliente novo exige `maximum: 5` e aceita históricos
até 25; um binário anterior de teto cinco não lê novas capturas maiores. Recuperar
em destino novo com backup privado e a imagem exata, sem reescrever dados para
fazer downgrade. [Execução da #173](question-bank-expansion.md).
[Contratos, evidências, limites e teste local](../openspec/changes/lesson-practice-by-topic/local-delivery.md).

## Esclarecimento: quantidade do acervo e quantidade por prática

Decisão do usuário em2026-11-11: pelo menos25 questões por assunto/modalidade no
acervo; cada prática sorteia até cinco sem repetição interna. Nova prática faz novo
sorteio do pool completo, podendo coincidir com questões de práticas anteriores.
Available informa o acervo e maximum5 informa o treino. A expansão editorial
continua com suas cotas, revisão e originais exigidas.

A etapa anterior criou capturas de25 no ambiente de teste. Elas permanecem legíveis
e operáveis, sem truncamento; a V15 já aplicada não é reescrita. Somente novos
inícios ficam limitados a cinco. A correção não introduz migração adicional.
