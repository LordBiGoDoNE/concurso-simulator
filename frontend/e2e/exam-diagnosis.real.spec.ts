import { test, expect, type BrowserContext, type Page } from '@playwright/test';

// exam-diagnosis 10.3: Minhas provas com backend real e PostgreSQL efêmero (ExamDiagnosisBrowserFixture), só com o
// pacote sintético de exemplo da skill (com fotos sintéticas das páginas 2 e 3). Fluxo: importar → diagnóstico →
// refazer (foto só depois da resposta) → resolver → plano → prática e simulado de reforço → Questões de provas com
// fotos e aviso de sem fonte; segunda conta não vê a prova nem as fotos; 360 px e 1440 px.
const api = 'http://127.0.0.1:19184',
  control = 'http://127.0.0.1:19185';
const examPackage = '../skills/taken-exam-extraction/examples/taken-exam-package.json';
const title = 'Prova objetiva sintética de exemplo';

async function account(context: BrowserContext, cookie: string) {
  await context.addCookies([{ name: 'SESSION', value: cookie, url: api, httpOnly: true, sameSite: 'Lax' }]);
}
/** Data `AAAA-MM-DD` de hoje em America/Sao_Paulo (o "hoje" do plano) somada de `days` dias. */
function saoPauloDate(days: number) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return new Date(Date.parse(parts) + days * 86400000).toISOString().slice(0, 10);
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Seções de Minhas provas' }).getByRole('button', { name, exact: true });

for (const width of [360, 1440])
  test(`importar, diagnosticar, refazer, planejar e praticar em ${width}px`, async ({ browser, request }, info) => {
    const fixture = (await (await request.get(control + '/fixture')).json()) as {
      cookie: string;
      otherCookie: string;
    };
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await account(context, fixture.cookie);
    const page = await context.newPage();

    // Importar o pacote sintético da skill.
    await page.goto('/#/provas');
    await expect(page.getByText('Você está conectado.')).toBeVisible();
    await expect(page.getByText(/Nenhuma prova importada ainda/)).toBeVisible();
    await page.getByLabel('Pacote da prova (.json, até 12 MiB)').setInputFiles(examPackage);
    await expect(page.getByRole('heading', { name: 'Confira antes de importar' })).toBeFocused();
    await expect(
      page.getByText('Fotos das páginas', { exact: true }).locator('xpath=following-sibling::dd[1]'),
    ).toHaveText('2');
    const imported = page.waitForResponse(
      (r) => r.url() === `${api}/api/v1/me/taken-exams` && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Confirmar importação' }).click();
    expect((await imported).status()).toBe(201);
    await expect(page.getByRole('heading', { name: 'Prova importada' })).toBeFocused();

    // Diagnóstico: 1 acerto em 4 avaliadas, selo do gabarito não oficial.
    await page.getByRole('button', { name: 'Ver diagnóstico', exact: true }).click();
    await expect(page.getByRole('heading', { name: title })).toBeFocused();
    const examId = /prova=([0-9a-f-]{36})$/.exec(page.url())![1];
    const diagnosis = page.getByRole('region', { name: title });
    await expect(diagnosis.getByText('25,00% de acerto: 1 de 4 questões avaliadas.')).toBeVisible();
    await expect(diagnosis.getByText('Gabarito não oficial: confira com o gabarito da banca')).toBeVisible();
    // Q3 (gráficos): dupla marcação com a letra certa entre as marcadas, ainda pendente.
    await expect(
      diagnosis.getByText(/Anuladas por dupla marcação; a letra certa estava entre as marcadas/),
    ).toBeVisible();
    expect(await fits(page)).toBe(true);
    await page.screenshot({ path: info.outputPath(`diagnosis-${width}.png`), fullPage: true });

    // Refazer as erradas desta prova e resolver a primeira pendente (Q1, crase: gabarito A).
    await page.getByRole('button', { name: 'Refazer as erradas desta prova' }).click();
    await expect(page).toHaveURL(new RegExp(`#/provas\\?secao=refazer&prova=${examId}$`));
    await expect(page.getByRole('heading', { name: `Questão 1 · ${title}` })).toBeVisible();
    await expect(page.getByText(/O gabarito, a resolução e a foto da página da prova/)).toBeVisible();
    // Antes da resposta, só o texto: a foto da página (com a marcação original) não aparece nem é pedida.
    await expect(page.getByRole('img')).toHaveCount(0);
    await page.getByRole('radio', { name: /^A\. / }).check();
    await page.getByRole('button', { name: 'Responder' }).click();
    await expect(page.getByRole('heading', { name: 'Você acertou!' })).toBeFocused();
    await expect(page.getByText('A questão saiu das pendentes do caderno de erros.')).toBeVisible();
    // Depois da resposta: a foto sintética da página 2, servida pelo backend real.
    const photo = page.getByRole('img', { name: 'Foto da página 2 da prova' });
    await expect(photo).toBeVisible();
    expect(await photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(180);
    expect(await fits(page)).toBe(true);

    // Consolidado na aba Provas, com o caderno atualizado e na ordem de prioridade do diagnóstico (empate: chave).
    await tab(page, 'Provas').click();
    const overview = page.getByRole('region', { name: 'Diagnóstico consolidado' });
    await expect(overview.getByText(/Caderno de erros: 2 pendentes e 1 resolvida\./)).toBeVisible();
    await expect(overview.locator('.exam-priorities strong')).toHaveText([
      'Crase',
      'Leitura de gráficos',
      'Lei Orgânica do Município',
    ]);
    const crase = overview
      .getByRole('region', { name: 'Tabela de desempenho por assunto de todas as provas' })
      .getByRole('row')
      .nth(1);
    await expect(crase.getByRole('rowheader')).toContainText('Crase');
    await expect(crase.getByRole('cell').nth(-2)).toHaveText('0');
    await expect(crase.getByRole('cell').nth(-1)).toHaveText('1');
    expect(await fits(page)).toBe(true);

    // Plano: 3 dias até a prova, 1 h por dia, recalculado com a crase já resolvida.
    await tab(page, 'Plano').click();
    await expect(page).toHaveURL(/#\/provas\?secao=plano$/);
    await expect(page.getByRole('heading', { name: 'Plano de ação', level: 3 })).toBeFocused();
    await page.getByLabel('Data da próxima prova').fill(saoPauloDate(3));
    await page.getByLabel('Tempo de estudo por dia').selectOption('60');
    await page.getByRole('button', { name: 'Montar o plano' }).click();
    await expect(page.getByRole('heading', { name: 'Seu plano até a prova' })).toBeFocused();
    const rows = page.getByRole('region', { name: 'Prioridade dos assuntos' }).getByRole('row');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(1)).toContainText('Leitura de gráficos');
    await expect(rows.filter({ hasText: 'Crase' })).toContainText('Assunto P10 do app');
    const schedule = page.getByRole('list', { name: 'Cronograma até a véspera da prova' });
    await expect(schedule.getByRole('heading', { level: 5 })).toHaveCount(3);
    await expect(
      schedule.getByRole('heading', { name: /^Dia 3 · .* · Revisão leve, véspera da prova · 1 h$/ }),
    ).toBeVisible();
    // Assunto sem canônico (lei orgânica) nunca recebe aula, prática ou simulado.
    await expect(schedule.getByRole('button', { name: /Lei Orgânica/ })).toHaveCount(0);
    await expect(schedule.getByRole('button', { name: 'Abrir o simulado de reforço (20 questões)' })).toBeVisible();
    expect(await fits(page)).toBe(true);
    await page.screenshot({ path: info.outputPath(`plan-${width}.png`), fullPage: true });

    // Prática do assunto prioritário abre a prática dentro da aula.
    await schedule.getByRole('button', { name: 'Praticar Leitura de gráficos (M07)' }).click();
    await expect(page).toHaveURL(/#\/aulas\/M07$/);
    await expect(page.getByRole('heading', { name: 'Tabelas e Gráficos', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Começar prática', exact: true }).click();
    await expect(page.getByRole('heading', { name: /^Questão 1 de \d+$/ })).toBeVisible();

    // Simulado de reforço: composer com cargo e os dois assuntos canônicos; a criação usa o acervo real.
    // Mesma página: as entradas do plano continuam em memória e o plano é recalculado ao voltar.
    await page.goto('/#/provas?secao=plano');
    await expect(page.getByLabel('Data da próxima prova')).toHaveValue(saoPauloDate(3));
    await expect(page.getByRole('button', { name: 'Atualizar o plano' })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir o simulado de reforço (20 questões)' }).click();
    await expect(page).toHaveURL(/#\/simulados$/);
    await expect(page.getByText(/Simulado de reforço do plano de ação: 20 questões/)).toBeVisible();
    await expect(page.getByLabel('Cargo do simulado')).toHaveValue('assistente-administrativo');
    await expect(page.getByLabel(/^Quantidade de Matemática/)).toHaveValue('10');
    const created = page.waitForResponse(
      (r) => r.url() === `${api}/api/v1/attempts` && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Iniciar simulado' }).click();
    const attempt = await created;
    expect(attempt.status()).toBe(201);
    expect(attempt.request().postDataJSON()).toMatchObject({
      roleId: 'assistente-administrativo',
      disciplines: [
        { disciplineId: 'portugues', quantity: 10, topicIds: ['P10'] },
        { disciplineId: 'matematica-raciocinio', quantity: 10, topicIds: ['M07'] },
      ],
    });

    // Questões de provas: a pendente Q3 mostra a foto da página 3 e avisa a página 4 sem foto; Q4 fica sem fonte.
    await page.goto(`/#/provas?secao=questoes&prova=${examId}`);
    await expect(page.getByRole('img', { name: 'Foto da página 3 da prova' })).toHaveCount(2);
    await expect(page.getByText('Sem foto da página 4.')).toBeVisible();
    await expect(page.getByText('Sem foto da página de origem: confira a transcrição com a prova.')).toHaveCount(2);
    expect(await fits(page)).toBe(true);
    await page.screenshot({ path: info.outputPath(`questions-${width}.png`), fullPage: true });
    const questions = (await (
      await context.request.get(`${api}/api/v1/me/exam-questions?examId=${examId}`)
    ).json()) as {
      items: { id: string; number: number; photos: { page: number; sha256: string }[] }[];
    };
    const q3 = questions.items.find((q) => q.number === 3)!;
    const photoUrl = `${api}/api/v1/me/exam-questions/${q3.id}/images/${q3.photos[0].sha256}`;
    expect((await context.request.get(photoUrl)).status()).toBe(200);

    // Segunda conta: não vê a prova, as questões, as fotos nem o plano.
    const other = await browser.newContext({ viewport: { width, height: 900 } });
    await account(other, fixture.otherCookie);
    const otherPage = await other.newPage();
    await otherPage.goto(`/#/provas?prova=${examId}`);
    await expect(otherPage.getByText(/Prova não encontrada nesta conta/)).toBeVisible();
    await expect(otherPage.getByText(/Nenhuma prova importada ainda/)).toBeVisible();
    await expect(otherPage.getByText(title)).toHaveCount(0);
    expect((await other.request.get(`${api}/api/v1/me/taken-exams/${examId}`)).status()).toBe(404);
    expect(await (await other.request.get(`${api}/api/v1/me/exam-questions`)).json()).toMatchObject({ total: 0 });
    expect((await other.request.get(photoUrl)).status()).toBe(404);
    const plan = await other.request.get(
      `${api}/api/v1/me/exam-study-plan?examDate=${saoPauloDate(3)}&minutesPerDay=60`,
    );
    expect(plan.status()).toBe(409);
    expect(await plan.json()).toEqual({ error: 'NO_EXAM_DATA' });
    await otherPage.goto('/#/provas?secao=plano');
    await otherPage.getByLabel('Data da próxima prova').fill(saoPauloDate(3));
    await otherPage.getByRole('button', { name: 'Montar o plano' }).click();
    await expect(otherPage.getByRole('alert')).toContainText('Importe ao menos uma prova');
    await other.close();
    await context.close();
  });
