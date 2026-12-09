import { test, expect, type Page } from '@playwright/test';
import { view as practiceView } from '../test/practice-fixtures';

// Leitor de aula em tela larga (achado do teste do usuário em lesson-overview): a página da
// aula usa a área útil inteira e o sumário cresce em proporção a ela. A linha de texto da
// visão geral e do artigo vai até 52em (no máximo ~120 caracteres, escolha do usuário). As
// demais páginas mantêm o teto de 1120 px, e nada muda até 1100 px.

const article = (page: Page) => page.getByRole('article', { name: 'Conteúdo da aula: Ética e Sigilo Profissional' });

async function openReader(page: Page, width: number, api = true) {
  if (api) await page.route('**/api/v1/**', (route) => route.abort());
  await page.setViewportSize({ width, height: 911 });
  await page.goto('/#/aulas/A07');
  await expect(article(page)).toBeVisible();
  await expect(page.locator('.lesson-overview-section p').first()).toBeVisible();
  // A contagem de caracteres por linha depende da fonte carregada.
  await page.evaluate(() => document.fonts.ready);
}

// Maior número de caracteres numa linha renderizada, nos primeiros blocos longos.
function longestLine(page: Page, selector: string, minLength = 300) {
  return page.evaluate(
    ({ selector, minLength }) => {
      let longest = 0;
      const paragraphs = [...document.querySelectorAll(selector)].filter(
        (p) => (p as HTMLElement).offsetParent && p.textContent.length > minLength,
      );
      for (const p of paragraphs.slice(0, 4)) {
        const lines = new Map<number, number>();
        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode())
          for (let i = 0; i < node.textContent!.length; i++) {
            const range = document.createRange();
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const rect = range.getClientRects()[0];
            if (!rect || !rect.width) continue;
            const line = Math.round(rect.top / 5);
            lines.set(line, (lines.get(line) ?? 0) + 1);
          }
        longest = Math.max(longest, ...lines.values());
      }
      return longest;
    },
    { selector, minLength },
  );
}

for (const width of [1366, 1667, 2560])
  test(`leitor ocupa a área útil e o sumário cresce em proporção em ${width}px`, async ({ page }) => {
    await openReader(page, width);
    const g = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const workspace = document.querySelector('.workspace')!;
      const style = getComputedStyle(workspace);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const widest = (selector: string) =>
        Math.max(...[...document.querySelectorAll(selector)].map((p) => p.getBoundingClientRect().width));
      // Maior excesso de cada parágrafo visível sobre 52em da própria fonte (<= 0 quando cabe).
      const overMeasure = (selector: string) =>
        Math.max(
          ...[...document.querySelectorAll(selector)]
            .filter((p) => (p as HTMLElement).offsetParent)
            .map((p) => p.getBoundingClientRect().width - 52 * parseFloat(getComputedStyle(p).fontSize)),
        );
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        usable: workspace.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        rem,
        main: box('main').width,
        reader: box('.reader-layout').width,
        outline: box('.lesson-outline'),
        column: box('.lesson-column'),
        overview: box('.lesson-overview'),
        content: box('.native-lesson'),
        articleLine: widest('.native-lesson p'),
        overviewLine: widest('.lesson-overview-section p'),
        articleOver: overMeasure('.native-lesson p'),
        overviewOver: overMeasure('.lesson-overview-section p'),
      };
    });
    expect(g.overflow).toBe(false);
    // O leitor ocupa toda a área útil, também acima de 1120 px.
    expect(g.main / g.usable).toBeGreaterThanOrEqual(0.99);
    expect(Math.abs(g.reader - g.main)).toBeLessThan(1);
    // Sumário: 22% do leitor, entre 16,25rem e 24rem.
    const expected = Math.min(Math.max(0.22 * g.reader, 16.25 * g.rem), 24 * g.rem);
    expect(Math.abs(g.outline.width - expected)).toBeLessThan(1);
    expect(g.outline.right).toBeLessThan(g.column.left);
    // Visão geral e artigo ocupam a coluna inteira; a linha de texto vai até 52em, além dos
    // antigos 44rem quando a coluna permite, e não passa de 120 caracteres.
    for (const block of [g.overview, g.content]) expect(Math.abs(block.width - g.column.width)).toBeLessThan(1);
    expect(g.articleOver).toBeLessThanOrEqual(0.5);
    expect(g.overviewOver).toBeLessThanOrEqual(0.5);
    if (width >= 1667) {
      expect(g.articleLine).toBeGreaterThan(44 * g.rem + 0.5);
      expect(g.overviewLine).toBeGreaterThan(44 * g.rem + 0.5);
    }
    for (const selector of ['.native-lesson p', '.lesson-overview-section p'])
      expect(await longestLine(page, selector, 200)).toBeLessThanOrEqual(120);
    if (width === 1667) {
      // Tela do usuário (2000 px físicos a 120%): o leitor passa do antigo teto de 1120 px.
      expect(g.main).toBeGreaterThan(1120);
      expect(g.outline.width / g.reader).toBeGreaterThanOrEqual(0.2);
    }
  });

// Prática da aula aberta no leitor largo (achado N1 da revisão final): fica fora do
// .reader-layout, e as linhas de texto mantêm a medida anterior de 44rem (decisão do usuário),
// mais estreita que a do artigo em tela larga.
const long =
  'Alternativa longa sobre o dever de sigilo profissional do servidor público, que só pode ser afastado por ordem ' +
  'judicial, por consentimento expresso do titular ou nas hipóteses previstas em lei, com registro da justificativa.';

async function openInlinePractice(page: Page, width: number) {
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { status: 'UP' } });
    if (path.endsWith('/auth/config')) return route.fulfill({ json: { googleEnabled: false } });
    if (path.endsWith('/me')) return route.fulfill({ status: 401, json: { error: 'UNAUTHENTICATED' } });
    if (path.endsWith('/csrf')) return route.fulfill({ json: { token: 'test', headerName: 'X-CSRF-TOKEN' } });
    if (path.endsWith('/lesson-practices/availability'))
      return route.fulfill({ json: { topicId: 'A07', available: 5, maximum: 5 } });
    if (path.includes('/lesson-practices')) {
      const item = practiceView.items[0];
      const practice = {
        ...practiceView,
        topicId: 'A07',
        items: [
          {
            ...item,
            classification: { ...item.classification, topicId: 'A07', disciplineId: 'conhecimentos-administrativos' },
            statement: { text: `${long} ${long}`, resources: [] },
            alternatives: item.alternatives.map((a) => ({ ...a, content: { text: long, resources: [] } })),
          },
        ],
      };
      return route.fulfill({ status: route.request().method() === 'POST' ? 201 : 200, json: practice });
    }
    return route.fulfill({ status: 503, json: { error: 'UNAVAILABLE' } });
  });
  await openReader(page, width, false);
  await page.locator('details.lesson-practice-panel > summary').click();
  await page.getByRole('button', { name: 'Começar prática', exact: true }).click();
  await expect(page.locator('.attempt-options label').first()).toBeVisible();
}

for (const width of [1100, 1667, 2560])
  test(`prática da aula mantém a medida de leitura em ${width}px`, async ({ page }) => {
    await openInlinePractice(page, width);
    const g = await page.evaluate(() => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const widest = (selector: string) =>
        Math.max(...[...document.querySelectorAll(selector)].map((e) => e.getBoundingClientRect().width));
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        rem,
        option: widest('.attempt-options label'),
        text: widest('.lesson-practice-panel-body p'),
      };
    });
    expect(g.overflow).toBe(false);
    if (width > 1100) {
      // Leitor largo: o bloco de texto não passa de 44rem, por maior que seja a tela.
      expect(g.option).toBeLessThanOrEqual(44 * g.rem + 0.5);
      expect(g.text).toBeLessThanOrEqual(44 * g.rem + 0.5);
    }
    expect(await longestLine(page, '.attempt-options label', 150)).toBeLessThanOrEqual(90);
    expect(await longestLine(page, '.lesson-practice-panel-body p', 80)).toBeLessThanOrEqual(90);
  });

test('outras páginas mantêm o teto de 1120 px em tela larga', async ({ page }) => {
  await openReader(page, 1667);
  for (const hash of ['#/', '#/aulas', '#/praticas', '#/simulados', '#/questoes']) {
    await page.evaluate((value) => {
      window.location.hash = value;
    }, hash);
    await expect(page.locator('main')).not.toHaveClass(/lesson-reading/);
    const main = await page.locator('main').evaluate((element) => ({
      maxWidth: getComputedStyle(element).maxWidth,
      width: element.getBoundingClientRect().width,
    }));
    expect(main, hash).toEqual({ maxWidth: '1120px', width: 1120 });
  }
});

for (const width of [1100, 360])
  test(`até 1100 px o leitor não muda (${width}px)`, async ({ page }) => {
    await openReader(page, width);
    const g = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      maxWidth: getComputedStyle(document.querySelector('main')!).maxWidth,
      columns: getComputedStyle(document.querySelector('.reader-layout')!).gridTemplateColumns.split(' ').length,
      reader: document.querySelector('.reader-layout')!.getBoundingClientRect().width,
      column: document.querySelector('.lesson-column')!.getBoundingClientRect().width,
    }));
    expect(g.overflow).toBe(false);
    expect(g.maxWidth).toBe('1120px');
    expect(g.columns).toBe(1);
    expect(Math.abs(g.reader - g.column)).toBeLessThan(1);
  });
