# Frontend

## Verificações

- `npm run lint`: ESLint com regras de TypeScript que usam tipos e regras de hooks do React. No código de produção valem também as regras contra `any` e dados não validados; em testes e e2e elas ficam desligadas, porque mocks e `page.evaluate` usam `any` de propósito. Supressões são só na linha, com justificativa.
- `npm run typecheck`: `tsc` sobre `src` e `test` (`tsconfig.json`) e sobre `e2e`, configs do Playwright e `vite.config.ts` (`tsconfig.node.json`).
- `npm run format:check` / `npm run format`: Prettier (120 colunas), verificado no CI; JSON gerados e CSS ficam fora (`.prettierignore`). Depois de `npm run format`, rode `npm run lint`: o Prettier pode quebrar um efeito em várias linhas, e um `eslint-disable-next-line react-hooks/exhaustive-deps` precisa ficar logo acima do array de dependências. Commits só de formatação ficam em `../.git-blame-ignore-revs`.
- Requisições à API passam por `src/http-client.ts` (URL base única de `VITE_API_URL`, timeout e escopo de abort); cada módulo (`identity-api`, `attempt-api`, `question-api`, `status-api`) mantém credenciais, mensagens e mapeamento de erros. O lint recusa `fetch` fora do cliente (exceção: `native-lesson.ts`, que carrega documentos estáticos de aula).
- Suítes Playwright com backend real (PostgreSQL isolado e OIDC local), todas no CI: `test:identity`, `test:parameterized`, `test:admin`, `test:topic-practice` e `test:exam-diagnosis` (no CI só o projeto `chromium`; localmente também `edge`). Fora do CI, as fixtures Gradle rodam com `--offline`.
- `npm run test:coverage`: Vitest com cobertura V8, só como relatório em `coverage/` (fora do versionamento), sem limite mínimo.

## Primeira experiência do estudante — implementação local

Entrada por cargo, biblioteca e prática seguem a spec `new-student-experience`.
Aulas e orientação inicial usam o catálogo local e funcionam sem API. A navegação
usa `#/inicio`, `#/aulas/P01`, `#/simulados`, `#/praticas` e `#/questoes`;
cargo, disciplina e busca são públicos. Abrir ou atualizar um link não inicia atividades.
Atualização restaura contexto público; respostas pendentes não são persistidas na URL.

Antes de oferecer a prática, a interface consulta a disponibilidade do assunto/cargo.
Erro, carregamento e zero confirmado são distintos. Início exige clique e sessão
verificada; login continua opcional. API/CSRF/idempotência mantêm os contratos atuais.

Para conferir os cenários da jornada no Edge instalado:
`npx playwright test --config playwright.edge.config.ts`.
Protótipo em `../design/prototypes/new-student-experience/`; evidências e limites em
`../openspec/changes/new-student-experience/verification.md`.

O índice aparece antes do título da aula, com cabeçalho Nesta Disciplina - nome
da disciplina. O leitor ocupa toda a largura disponível, com opções de navegação
distribuídas conforme o tamanho da tela. Ao trocar de aula, inclusive pelos
botões Próxima aula/Aula anterior, a página retorna ao topo.

A prática aparece em painel recolhido no final da aula. Abrir o painel consulta
disponibilidade; somente Começar prática inicia a realização e carrega as questões
abaixo do botão, mantendo a rota da aula. Recolher preserva respostas/fila; o resultado
aparece no mesmo painel. A área Práticas mantém acesso à realização e ao histórico.
As 51 aulas usam o leitor nativo: um título, teoria, exemplos resolvidos, tabelas,
fórmulas, esquemas e fontes no layout atual. Não carregam HTML/CSS antigo nem
iframe. Os exercícios antigos não aparecem no texto; use o painel de prática.
Atalhos de revisão abrem a mesma aula nativa. A leitura independe da API.

Conteúdo versionado em `src/lesson-documents/`, gerado a partir das fontes públicas
preservadas por `python scripts/compile_native_lessons.py` (a partir da raiz).
Para verificar reprodutibilidade: `python scripts/compile_native_lessons.py --check`
e `python -m unittest discover -s scripts/tests -p test_native_lessons.py -v`.
A cobertura das aulas em relação ao banco de questões é conferida por
`python scripts/lesson_coverage.py --check` (lista de conceitos em
`editorial/lesson-coverage/2026-11/`; relatório em `docs/lesson-coverage.md`).
O manifesto registra hashes LF das fontes e de cada documento. Alterações nas
fontes exigem regeneração e inspeção; não editar os JSONs manualmente. Python é
necessário nessa autoria/verificação; o build e o runtime usam apenas os dados
preparados. O renderer admite elementos conhecidos, sem HTML bruto ou scripts.
Esquemas e tabelas largos podem ser percorridos na horizontal com teclado.
Animações didáticas (spec `lesson-animations`): figuras em SVG declarativo
(SMIL) listadas em `assets/animacoes/manifest.json` e inseridas pelo compilador
ao final da seção âncora da aula. As fontes ficam em `assets/animacoes/fontes/` e
são geradas por `python scripts/sketch_svg.py` (`--check` confere limites e
atualização); guia em `docs/lesson-animations.md`. O componente `LessonAnimation`
mostra controles (etapas: Anterior, Próxima, Reproduzir tudo; ciclo: Reproduzir,
Pausar), a legenda da etapa anunciada a leitores de tela e a descrição completa em
texto. Com "reduzir movimento" nada começa sozinho; o ciclo só reproduz sozinho
quando visível. Em tela estreita a figura rola dentro do próprio cartão. O
material estático (`/material/`, `stable`) não recebe animações.
Falha na leitura oferece retry; navegar cancela/ignora respostas anteriores.

Node **24 LTS**, React **19.3.0**, TypeScript **5.9.3**, Vite **8.3.3**, Vitest **5.0.3**. As versões resolvidas das dependências estão em `package-lock.json`.

```sh
cd frontend
npm ci
cp .env.example .env.local
npm run dev
```

Abra http://127.0.0.1:5173. Se o backend estiver parado, as aulas continuam acessíveis e a interface informa indisponibilidade. Use o botão para consultar novamente.

`VITE_API_URL` e `VITE_STATUS_TIMEOUT_MS` são configurações **públicas**, incorporadas no build. Nunca coloque senhas ou tokens nelas. O leitor nativo usa os documentos do próprio frontend; não depende de `VITE_MATERIAL_URL` ou de um servidor de material estático. O pacote HTML preservado continua disponível separadamente.

## Banco de questões — consulta livre

Catálogo/filtros AND/página/detalhe de revisões elegíveis, sem responder ou corrigir.
Visitante e conectado usam os mesmos contratos públicos, sem cookies na consulta de
questões. Aulas/login continuam independentes. Vazio e indisponível são estados distintos,
com retry; VITE_QUESTION_TIMEOUT_MS (público, default 5000ms) limita headers+JSON de cada
consulta. Mudanças de filtro cancelam/invalidate respostas anteriores e fecham detalhe.
Labels, teclado, fórmulas/ênfase textuais literais/fontes nomeadas e foco de detalhe/paginação;
recursos têm descrições acessíveis, não execução de HTML/SVG nem carregamento indiscriminado.
Limites, teste determinístico e política de renderização em [consulta](../docs/question-browser.md).

```sh
npm test
npm run build
```

O build fica em `dist/`; não é publicado automaticamente. O GitHub Pages atual continua servindo o material original.

## Login opcional

A revisão arquitetural/JPA de 2026-10-08 é interna ao backend (ADR 0001). O frontend continua usando contratos HTTP, nunca modelos ORM. `identity-api.ts` concentra chamadas/validação de respostas; LoginPanel apresenta estados e ações. Não há uma entidade de negócio artificial para cookie/CSRF nem uma cadeia de Services de repasse.

A interface consulta auth/config e me com credentials include, sem iniciar Google automaticamente. Visitante, conectado e indisponível são estados independentes da prontidão. O link das aulas permanece em todos eles. A conta permite salvar/retomar simulados e consultar histórico privado; visitante permanece temporário, sem mescla no login.

Para testar Google local, veja `../backend/docs/google-login.md`: use `SPRING_PROFILES_ACTIVE=local` no backend, API `http://127.0.0.1:8080`, frontend `http://127.0.0.1:5173` e CORS para essa origem. Google desativado funciona sem client. O navegador precisa usar hostname consistente nas duas portas (cookie same-site); nenhuma credencial Google vai para VITE_*.

“Entrar com Google” é navegação à API. “Sair” busca novo CSRF e faz POST; 403 oferece nova tentativa, erro de rede não afirma saída. “Atualizar sessão”, retorno à aba visível/foco e documento restaurado consultam novamente e reconhecem expiração. Falha no login mostra mensagem genérica e remove auth=failed da URL, preservando demais parâmetros. Não há tokens Google em localStorage/sessionStorage. Testes Vitest cobrem estados/falhas/logout e Playwright cobre teclado/390px/1280px.

O prazo de 5 segundos das chamadas de identidade inclui headers e consumo do JSON necessário (config/me/CSRF); logout usa somente o status, sem ler corpo. Timers e listeners são liberados ao concluir ou falhar. LoginPanel invalida consultas anteriores e concorrentes ao logout: respostas tardias não podem sobrescrever seu resultado, e uma nova atualização continua possível. Essas proteções cuidam do transporte/estado local; autenticação, expiração e invalidação real da sessão continuam sendo responsabilidade do backend.

Testes de navegador: `npx playwright install chromium` e `npm run test:e2e`. Para incluir a regressão offline das aulas, monte o pacote com `scripts/build_pages.py` e defina `STUDY_ROOT=/caminho/absoluto/do/pacote` ao executar os testes. Sem essa variável, o teste offline é explicitamente ignorado; o CI sempre a define.

## Navegador integrado sem Google real

`npm run test:identity` requer Docker e JDK 25 (configure JAVA_HOME se necessário), além do Chromium. Playwright inicia Vite, backend real, PostgreSQL 18.6 isolado e provedor OIDC local com discovery/token/JWK. Reserve portas 5173, 18080 e 18081. Não reutiliza banco/servidor local existente nem precisa de credenciais Google. O launcher e controle de subject/cancelamento ficam exclusivamente em src/test, fora do JAR de produção.

O mesmo comando agora inclui `questions.real.spec.ts` além dos três cenários de identidade:
filtros/paginação/detalhe/teclado/foco/fórmulas/fontes em 390/1280px, mesmos filtros após
login OIDC real e falha de transporte com aulas acessíveis, JSON/DOM/bundle sem gabarito.
O harness compila o bundle antes de abrir Vite para inspeção; testes de UI usam backend/PG
reais, e falha de rede é injetada no Playwright (não alegamos derrubar PG no browser).
Somente esse harness em src/test importa/aprova/retira fixtures claramente sintéticas;
nunca conteúdo real, bootJar/produção ou evidência de curadoria. CI existente continua
chamando o mesmo comando, sem alterar workflow/proteções/publicação; suíte de identidade
mantém recuperação/UUID/dispositivos/cookie/CSRF/expiração/cancelamento. Timeout20s é
exclusivo desse launcher. Não substitui smoke Google real antes do deployment.

## Simulados e histórico

Composição livre por cargo/disciplina/assuntos, de 1 a 100 questões, sem formato oficial
presumido. Realização preserva ordem/IDs, fila de respostas e retry do mesmo comando;
conflitos pedem recarga explícita com escolha local preservada. Concluir exige confirmação
e fila resolvida. Pontos/resoluções vêm exclusivamente do backend após concluir.

Conta abre páginas de histórico e retoma o snapshot confirmado em outra sessão. Visitante
não possui histórico permanente e depende da sessão/validade de 24h; login avisa que não
transfere a tentativa. Logout/troca de conta/rejeições limpam conteúdo privado e abortam
requisições anteriores. Dados ficam só em memória, sem storage/cache/service worker.
[Fluxos e limites](../docs/mock-exam-interface.md) e [matriz de testes](../openspec/changes/mock-exam-attempts/verification.md).

`npm run test:identity` inclui também oito cenários em attempts.real.spec.ts: visitante
390/1280/teclado/dialog, resposta confirmada com confirmação perdida, retomada após
restart, duas contas/abas, edição posterior do acervo, login sem transferência e expiração.
São 14 cenários reais no comando, incluindo ausência de download do renderer após concluir.
A apresentação está no código inicial; o validador corretivo permanece em módulo tardio.
Todos os chunks ficam sem payloads de fixtures. A inspeção do entry inicial e
JSON/DOM ativos continua proibindo contrato/material corretivo antecipado.

## Minhas provas (exam-diagnosis)

Área `#/provas`, só para conta conectada: importação do pacote `taken-exam-package/v1`
(`ExamImport`, leitura local com `FileReader`, até 12 MiB, resumo e confirmação),
diagnóstico, Questões de provas, Refazer erradas e plano (`StudyPlanView`). Nada é
gravado em storage; troca de identidade e 401/403/404 limpam os dados privados. O zip
da skill de extração fica em `public/downloads/taken-exam-extraction.zip`, gerado por
`python -I scripts/build_skill_bundle.py` (a partir da raiz). Uso, privacidade, limites
e backups em [Minhas provas](../docs/exam-diagnosis.md).

`npm run test:exam-diagnosis` (config `playwright.exam-diagnosis.config.ts`) roda
`e2e/exam-diagnosis.real.spec.ts` com backend real: a fixture Gradle
`examDiagnosisBrowserFixture` sobe PostgreSQL efêmero e a API sem Google, cria duas
contas por cenário e semeia um acervo sintético. Requer Docker, JDK 25 e Chromium, com
as portas 5384 (UI), 19184 (API) e 19185 (controle) livres. O teste importa o pacote de
exemplo da skill e percorre diagnóstico → Refazer erradas → plano → prática e simulado
de reforço, confere que a segunda conta não vê a prova, em 360 px e 1440 px. No CI, é o
job `exam-diagnosis-browser`.

## Tokens visuais e tema (focus-visual-refresh)

Cores, sombras e a família tipográfica vêm só de `src/tokens.css`, com tema claro
em `:root` e escuro por `prefers-color-scheme` ou `data-theme="dark"`. Os
componentes usam `var(--…)`; `src/visual-tokens.test.ts` falha com qualquer cor
literal em outra folha de estilo e mede o contraste dos pares de tokens nos dois
temas (texto ≥4,5:1; bordas de controle e foco ≥3:1).

O seletor "Tema" da barra superior guarda só `light` ou `dark` na chave
`concurso-simulator.theme` do `localStorage` (automático remove a chave). O
`index.html` aplica essa chave antes da primeira pintura; mantenha a chave igual
à de `src/theme.ts`. Sem armazenamento, o tema segue o sistema.

A fonte Figtree vem empacotada pelo pacote `@fontsource-variable/figtree` (OFL),
sem requisições externas. A licença OFL-1.1 do pacote (5.3.0) está copiada em
`public/licenses/figtree-OFL.txt` e acompanha o build em `/licenses/figtree-OFL.txt`. O Vitest processa só imports CSS com `?raw` (`test.css.include` no
`vite.config.ts`), usados pelos testes de tokens. Processar todo CSS deixava os
testes que renderizam o `App` cerca de 50% mais lentos e estourava o tempo no CI.

Limite: diagramas SVG das aulas nativas mantêm as próprias cores e placa clara
também no tema escuro.

Folhas por área (grupos 2, 3 e 5): `src/styles/shell.css` (navegação, barra
superior, sessão e início) é importada pelo `App`. Regras globais de base
(botões, campos, seções) continuam em `style.css`, que o `main.tsx` carrega antes
do `App` para que as folhas de área prevaleçam.

Resultado e histórico (grupo 4, em `src/styles/attempt.css` e `style.css`): o
resumo mostra uma barra proporcional sempre acompanhada de legenda numérica, e
cada questão revisada traz o estado em texto ("Correta", "Errada", "Em branco");
a cor e o ícone só reforçam. O filtro "Erros e em branco" é estado local e mantém
a numeração original. "Rever a aula" e "Praticar este assunto" usam o
`classification.topicId` da questão e só aparecem quando há aula nativa do
assunto. "Praticar" abre a aula com o painel de prática aberto, sem criar nem
trocar prática: começar continua exigindo o botão e a confirmação de troca. Os
cartões dos históricos de simulados e de práticas compartilham `.attempt-history`.
`e2e/result-history.spec.ts` cobre resultado, filtro, atalhos e histórico nos dois
temas, em 390px e 1440px, com medição de contraste do texto.

Biblioteca (5.5, decisão do usuário em 2026-11-13): sem disciplina nem busca, a
biblioteca mostra os cartões das disciplinas e pede a escolha, sem listar aulas.
Com disciplina, lista só as aulas dela, sem repetir o nome da disciplina em cada
cartão. A busca atravessa as disciplinas e mostra a disciplina de cada resultado.
Os cartões de aula usam `grid-auto-rows: 1fr`, com a mesma altura em toda a lista.

Correções da revisão final (6.3): o painel "Pratique esta aula" não recorta mais o
anel de foco (o próprio summary arredonda o fundo); no celular, "Ver mapa de
questões" no topo da realização leva ao mapa; cada pedido de "Praticar este
assunto" abre o painel uma única vez; o validador tardio rejeita resultados cujos
desfechos derivados não batem com os totais do servidor. `e2e/focus-review.spec.ts`
cobre tema escuro sem gabarito em início/montagem/realização, tema manual aplicado
antes do app e o anel de foco do painel nos dois temas.

Rodada 3 da revisão final: "Praticar este assunto" vindo de Simulados ou Práticas
deixa o foco no painel da aula, sem que o título oculto da área o retome, e mantém
o painel em vista enquanto o documento da aula carrega (até o primeiro gesto do
estudante, a saída do foco ou 3 s). O resultado da prática dentro da própria aula
não mostra atalhos, que levariam à mesma aula. Com busca e sem disciplina, o filtro
mostra "Todas as disciplinas".
