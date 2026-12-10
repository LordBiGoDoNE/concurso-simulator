import { test, expect, type Page } from '@playwright/test';
import {
  examDiagnosis,
  examId,
  examOverview,
  examQuestions,
  examSummary,
  imageContentFor,
  imageDescription,
  packageText,
  questionId,
  questionPage,
  retryOutcome,
  studyPlan,
} from '../test/exam-fixtures';

/** Datas `AAAA-MM-DD` como no app (o módulo da API depende do Vite e não carrega aqui). */
const addDays = (value: string, days: number) =>
  new Date(Date.parse(value) + days * 86400000).toISOString().slice(0, 10);
const todayInSaoPaulo = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);

// exam-diagnosis 8.x, 9.x e 10.1: Minhas provas com API simulada (conta conectada, uma prova sintética), em celular
// de 360 px e desktop, nos dois temas: provas, consolidado, Questões de provas, Refazer erradas e Plano. O fluxo
// real com backend fica em exam-diagnosis.real.spec.ts.
async function api(page: Page) {
  const posts: string[] = [];
  const retries: { operationId: string; chosenLetter: string }[] = [];
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path.endsWith('/status')) return route.fulfill({ json: { status: 'UP' } });
    if (path.endsWith('/auth/config')) return route.fulfill({ json: { googleEnabled: false } });
    if (path.endsWith('/api/v1/me')) return route.fulfill({ json: { id: '90000000-0000-0000-0000-000000000001' } });
    if (path.endsWith('/csrf')) return route.fulfill({ json: { token: 'test', headerName: 'X-CSRF-TOKEN' } });
    if (path.endsWith('/me/taken-exams') && method === 'POST') {
      posts.push(route.request().postData() ?? '');
      return route.fulfill({ status: 201, json: { exam: examSummary(), replayed: false } });
    }
    if (path.endsWith('/me/taken-exams')) return route.fulfill({ json: { exams: [examSummary()] } });
    if (path.endsWith(`/me/taken-exams/${examId}`)) return route.fulfill({ json: examDiagnosis() });
    if (path.endsWith('/me/exam-diagnosis')) return route.fulfill({ json: examOverview() });
    if (path.endsWith('/me/exam-study-plan')) {
      // O plano sintético de 3 dias, deslocado para a data pedida (hoje do "servidor" = prova − 3 dias).
      const examDate = url.searchParams.get('examDate')!;
      const today = addDays(examDate, -3);
      const plan = studyPlan({ today, examDate });
      return route.fulfill({
        json: { ...plan, days: plan.days.map((day, i) => ({ ...day, date: addDays(today, i) })) },
      });
    }
    if (path.includes('/images/')) return route.fulfill({ json: imageContentFor(url) });
    if (path.endsWith('/retries') && method === 'POST') {
      const body = route.request().postDataJSON() as { operationId: string; chosenLetter: string };
      retries.push(body);
      const number = [1, 3, 4].find((n) => path.includes(questionId(n)))!;
      return route.fulfill({ status: 201, json: retryOutcome(number, body.chosenLetter, body.operationId) });
    }
    if (path.endsWith('/me/exam-questions')) {
      const notebook = url.searchParams.get('notebook');
      const size = Number(url.searchParams.get('size') ?? 20);
      const items = Object.values(examQuestions()).filter((q) => !notebook || q.notebook === notebook);
      return route.fulfill({ json: questionPage(items, 0, size) });
    }
    return route.fulfill({ status: 503, json: { error: 'UNAVAILABLE' } });
  });
  return { posts, retries };
}

const contrast = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const rgb = (value: string) => (value.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, bl]: number[]) =>
      [r, g, bl]
        .map((v) => v / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const background = (element: Element | null): number[] => {
      for (let node = element; node; node = node.parentElement) {
        const value = rgb(getComputedStyle(node).backgroundColor);
        if (value.length === 3 || value[3] > 0.9) return value.slice(0, 3);
      }
      return [255, 255, 255];
    };
    const out: string[] = [];
    for (const root of document.querySelectorAll(sel))
      for (const element of [root, ...root.querySelectorAll('*')]) {
        const own = [...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
        );
        if (!own || !(element as HTMLElement).offsetParent) continue;
        const style = getComputedStyle(element);
        const [fg, bg] = [lum(rgb(style.color)), lum(background(element))];
        const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
        if (ratio < 4.5)
          out.push(
            `${element.tagName.toLowerCase()}.${element.className} ${ratio.toFixed(2)} "${element.textContent.trim().slice(0, 30)}"`,
          );
      }
    return out;
  }, selector);
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const colorScheme of ['light', 'dark'] as const)
  for (const width of [360, 1440])
    test(`Minhas provas em ${colorScheme}, ${width}px`, async ({ page }, info) => {
      const { posts } = await api(page);
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/#/provas');
      await expect(page.getByText('Prova objetiva sintética de exemplo', { exact: true })).toBeVisible();
      await expect(
        page.getByText('Gabarito não oficial: confira com o gabarito da banca', { exact: true }),
      ).toBeVisible();
      // Diagnóstico consolidado (exam-notebook): totais, prioridade e tabelas com o caderno, acima da lista.
      const overview = page.getByRole('region', { name: 'Diagnóstico consolidado' });
      await expect(overview.getByRole('heading', { name: 'Diagnóstico consolidado' })).toBeVisible();
      await expect(overview.getByText('Inclui 1 prova com gabarito não oficial', { exact: false })).toBeVisible();
      await expect(overview.getByText('25,00% de acerto: 1 de 4 questões avaliadas.')).toBeVisible();
      await expect(overview.locator('.exam-priorities strong')).toHaveText([
        'Crase',
        'Leitura de gráficos',
        'Lei Orgânica do Município',
      ]);
      await expect(
        overview.getByRole('region', { name: 'Tabela de desempenho por assunto de todas as provas' }),
      ).toBeVisible();
      expect(await contrast(page, '.exam-workspace')).toEqual([]);
      expect(await fits(page)).toBe(true);
      await page.screenshot({ path: info.outputPath(`overview-${colorScheme}-${width}.png`), fullPage: true });

      const text = packageText();
      await page.getByLabel('Pacote da prova (.json, até 12 MiB)').setInputFiles({
        name: 'pacote.json',
        mimeType: 'application/json',
        buffer: Buffer.from(text, 'utf-8'),
      });
      await expect(page.getByRole('heading', { name: 'Confira antes de importar' })).toBeFocused();
      expect(await contrast(page, '.exam-workspace')).toEqual([]);
      expect(await fits(page)).toBe(true);
      await page.screenshot({ path: info.outputPath(`import-${colorScheme}-${width}.png`), fullPage: true });
      await page.getByRole('button', { name: 'Confirmar importação' }).click();
      await expect(page.getByRole('heading', { name: 'Prova importada' })).toBeFocused();
      expect(posts).toEqual([text]);

      await page.getByRole('button', { name: 'Ver diagnóstico', exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`#/provas\\?prova=${examId}$`));
      await expect(page.getByRole('heading', { name: 'Prova objetiva sintética de exemplo' })).toBeFocused();
      await expect(
        page
          .getByRole('region', { name: 'Prova objetiva sintética de exemplo' })
          .getByText('25,00% de acerto: 1 de 4 questões avaliadas.'),
      ).toBeVisible();
      await expect(
        page
          .getByRole('region', { name: 'Prova objetiva sintética de exemplo' })
          .getByText(/Anuladas por dupla marcação; a letra certa estava entre as marcadas/),
      ).toBeVisible();
      expect(await contrast(page, '.exam-workspace')).toEqual([]);
      expect(await fits(page)).toBe(true);
      await page.screenshot({ path: info.outputPath(`diagnosis-${colorScheme}-${width}.png`), fullPage: true });

      await page.getByRole('button', { name: 'Excluir prova' }).click();
      await expect(page.getByRole('dialog', { name: 'Excluir esta prova definitivamente?' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Manter a prova' })).toBeFocused();
      expect(await fits(page)).toBe(true);
      await page.getByRole('button', { name: 'Manter a prova' }).click();
      await expect(page.getByRole('button', { name: 'Excluir prova' })).toBeFocused();
    });

for (const colorScheme of ['light', 'dark'] as const)
  for (const width of [360, 1440])
    test(`Questões de provas e Refazer erradas em ${colorScheme}, ${width}px`, async ({ page }, info) => {
      const { retries } = await api(page);
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/#/provas?secao=questoes');
      await expect(page.getByRole('heading', { name: 'Questões de provas', level: 3 })).toBeFocused();
      await expect(page.getByRole('heading', { name: '5 questões encontradas · página 1 de 1' })).toBeVisible();
      // Fotos das páginas: fonte da verdade, também nas pendentes (questões 1 a 3); 4 e 5 ficam sem fonte.
      await expect(page.getByRole('img', { name: imageDescription })).toHaveCount(2);
      await expect(page.getByRole('img', { name: 'Foto da página 2 da prova' })).toBeVisible();
      await expect(page.getByText('Sem foto da página de origem: confira a transcrição com a prova.')).toHaveCount(2);
      await expect(page.getByText('Sem foto da página 4.')).toHaveCount(1);
      const zoom = page.getByRole('button', { name: 'Ampliar a foto da página 2' });
      await zoom.click();
      await expect(page.getByRole('button', { name: 'Reduzir a foto da página 2' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      // Ampliada, a foto fica no tamanho original (180 px de largura no exemplo sintético) e a rolagem fica no quadro.
      expect(
        await page
          .getByRole('img', { name: 'Foto da página 2 da prova' })
          .evaluate((img: HTMLImageElement) => img.getBoundingClientRect().width >= img.naturalWidth),
      ).toBe(true);
      expect(await fits(page)).toBe(true);
      await page.getByRole('button', { name: 'Reduzir a foto da página 2' }).click();
      await expect(page.getByText('Gabarito: questão anulada pela banca.')).toBeVisible();
      await expect(page.getByText(/Gabarito e resolução ficam ocultos/)).toHaveCount(3);
      // Dupla marcação pendente: diz que a letra certa estava entre as marcadas, sem mostrar o gabarito.
      await expect(page.getByText(/A letra certa estava entre as marcadas\./)).toHaveCount(1);
      expect(await contrast(page, '.exam-workspace')).toEqual([]);
      expect(await fits(page)).toBe(true);
      await page.screenshot({ path: info.outputPath(`questions-${colorScheme}-${width}.png`), fullPage: true });

      await page.getByLabel('Caderno de erros').selectOption('PENDING');
      await expect(page.getByRole('heading', { name: '3 questões encontradas · página 1 de 1' })).toBeVisible();
      await expect(page.getByText(/^Gabarito: /)).toHaveCount(0);

      await page.getByRole('button', { name: 'Refazer erradas' }).click();
      await expect(page).toHaveURL(/#\/provas\?secao=refazer$/);
      await expect(page.getByText('Questão 1 de 3 nesta rodada')).toBeVisible();
      await expect(page.getByText(/O gabarito, a resolução e a foto da página da prova/)).toBeVisible();
      // Antes da resposta, só o texto: nenhuma foto da página.
      await expect(page.getByRole('img')).toHaveCount(0);
      expect(await contrast(page, '.exam-workspace')).toEqual([]);
      expect(await fits(page)).toBe(true);
      // Teclado: Tab até a primeira alternativa, seta para a segunda (B) e de volta à primeira (A).
      await page.getByRole('radio', { name: /^A\. / }).focus();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('radio', { name: /^B\. / })).toBeChecked();
      await page.keyboard.press('ArrowUp');
      await expect(page.getByRole('radio', { name: /^A\. / })).toBeChecked();
      await page.getByRole('button', { name: 'Responder' }).click();
      await expect(page.getByRole('heading', { name: 'Você acertou!' })).toBeFocused();
      await expect(page.getByText('Resposta correta', { exact: true })).toBeVisible();
      await expect(page.getByRole('img', { name: 'Foto da página 2 da prova' })).toBeVisible();
      expect(retries).toHaveLength(1);
      expect(retries[0]).toMatchObject({ chosenLetter: 'A' });
      expect(retries[0].operationId).toMatch(/^[0-9a-f-]{36}$/);
      expect(await contrast(page, '.exam-workspace')).toEqual([]);
      expect(await fits(page)).toBe(true);
      await page.screenshot({ path: info.outputPath(`retry-${colorScheme}-${width}.png`), fullPage: true });
      await page.getByRole('button', { name: 'Próxima questão' }).click();
      await expect(
        page.getByRole('heading', { name: 'Questão 3 · Prova objetiva sintética de exemplo' }),
      ).toBeFocused();
    });

for (const colorScheme of ['light', 'dark'] as const)
  for (const width of [360, 1440])
    test(`Plano de ação em ${colorScheme}, ${width}px`, async ({ page }, info) => {
      await api(page);
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/#/provas?secao=plano');
      await expect(page.getByRole('heading', { name: 'Plano de ação', level: 3 })).toBeFocused();
      await page.getByLabel('Data da próxima prova').fill(addDays(todayInSaoPaulo(), 3));
      await page.getByLabel('Tempo de estudo por dia').selectOption('180');
      await page.getByRole('button', { name: 'Montar o plano' }).click();
      await expect(page.getByRole('heading', { name: 'Seu plano até a prova' })).toBeFocused();
      await expect(page.getByRole('button', { name: 'Abrir o simulado de reforço (40 questões)' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Lei Orgânica/ })).toHaveText(
        'Refazer as pendentes de Lei Orgânica do Município',
      );
      expect(await contrast(page, '.exam-workspace')).toEqual([]);
      expect(await fits(page)).toBe(true);
      await page.screenshot({ path: info.outputPath(`plan-${colorScheme}-${width}.png`), fullPage: true });
      await page.getByRole('button', { name: 'Abrir o simulado de reforço (40 questões)' }).click();
      await expect(page).toHaveURL(/#\/simulados$/);
      await expect(page.getByText(/Simulado de reforço do plano de ação: 40 questões/)).toBeVisible();
    });
