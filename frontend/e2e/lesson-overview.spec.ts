import { test, expect, type Page } from '@playwright/test';

// lesson-overview: visão geral antes do texto da aula, com tempo de leitura de até
// 15 min, ida à seção completa com foco e rota preservada, e sem gravar nada.

const overview = (page: Page) => page.getByRole('region', { name: 'Visão geral da aula' });
const article = (page: Page) => page.getByRole('article', { name: 'Conteúdo da aula: Ética e Sigilo Profissional' });

function contrast(page: Page, selector: string) {
  return page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const rgb = (value: string) => (value.match(/[\d.]+/g) || []).map(Number);
      const lum = ([r, g, b]: number[]) =>
        [r, g, b]
          .map((v) => v / 255)
          .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      let background = [255, 255, 255];
      for (let node: Element | null = element; node; node = node.parentElement) {
        const value = rgb(getComputedStyle(node).backgroundColor);
        if (value.length === 3 || (value.length === 4 && value[3] > 0.9)) {
          background = value.slice(0, 3);
          break;
        }
      }
      const [a, b] = [lum(rgb(getComputedStyle(element).color)), lum(background)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    });
}

for (const [width, colorScheme] of [
  [1440, 'light'],
  [1440, 'dark'],
  [360, 'light'],
  [360, 'dark'],
] as const)
  test(`visão geral da A07 em ${width}px no tema ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.route('**/api/v1/**', (route) => route.abort());
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/aulas/A07');
    await expect(article(page)).toBeVisible();
    await expect(overview(page)).toBeVisible();

    const time = await overview(page).locator('.lesson-overview-time').textContent();
    const minutes = Number(time!.match(/\d+/)![0]);
    expect(minutes).toBeGreaterThan(0);
    expect(minutes).toBeLessThanOrEqual(15);
    for (const selector of ['.lesson-overview-time', '.lesson-overview-section h3', '.lesson-overview-go'])
      expect(await contrast(page, selector)).toBeGreaterThanOrEqual(4.5);

    // A visão geral vem antes do texto e fora dele; o sumário não ganha entradas.
    const [overviewBox, articleBox] = [await overview(page).boundingBox(), await article(page).boundingBox()];
    expect(overviewBox!.y + overviewBox!.height).toBeLessThanOrEqual(articleBox!.y);
    expect(Math.abs(overviewBox!.x - articleBox!.x)).toBeLessThan(1);
    expect(Math.abs(overviewBox!.width - articleBox!.width)).toBeLessThan(1);
    expect(await article(page).locator('.lesson-overview').count()).toBe(0);

    // Trechos em lista contínua (D4): sem o quadro da regra global `section`, só uma
    // linha fina no topo a partir do segundo, e o texto afastado da borda do bloco.
    const layout = await overview(page).evaluate((block) => {
      const style = getComputedStyle(block);
      const inner = block.getBoundingClientRect().left + parseFloat(style.borderLeftWidth);
      return {
        blockMargin: style.marginTop,
        padding: parseFloat(style.paddingLeft),
        sections: [...block.querySelectorAll('.lesson-overview-section')].map((section) => {
          const s = getComputedStyle(section);
          return {
            sides: [s.borderLeftWidth, s.borderRightWidth, s.borderBottomWidth],
            top: s.borderTopWidth,
            radius: s.borderTopLeftRadius,
            margin: s.marginTop,
            background: s.backgroundColor,
            textOffset: section.querySelector('h3')!.getBoundingClientRect().left - inner,
          };
        }),
      };
    });
    expect(layout.blockMargin).toBe('0px');
    expect(layout.sections.length).toBeGreaterThan(1);
    layout.sections.forEach((section, index) => {
      expect(section.sides).toEqual(['0px', '0px', '0px']);
      expect(section.top).toBe(index === 0 ? '0px' : '1px');
      expect(section.radius).toBe('0px');
      expect(section.margin).toBe('0px');
      expect(section.background).toBe('rgba(0, 0, 0, 0)');
      expect(section.textOffset).toBeGreaterThanOrEqual(layout.padding - 0.5);
    });

    // Ler a seção completa: foco na seção 9, título visível e rota igual.
    await overview(page)
      .getByRole('button', { name: /^Ler a seção completa: 9\./ })
      .click();
    await expect(page.locator('#lesson-A07-s9')).toBeFocused();
    const heading = await page.locator('#lesson-A07-s9 h2').boundingBox();
    expect(heading!.y).toBeGreaterThanOrEqual(0);
    expect(heading!.y).toBeLessThan(900);
    expect(page.url()).toMatch(/#\/aulas\/A07$/);

    // Ir para a aula completa e recolher.
    await overview(page).getByRole('button', { name: 'Ir para a aula completa' }).click();
    await expect(article(page)).toBeFocused();
    const toggle = overview(page).getByRole('button', { name: 'Recolher visão geral' });
    await toggle.click();
    await expect(overview(page).getByRole('button', { name: 'Mostrar visão geral' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(overview(page).locator('.lesson-overview-section').first()).toBeHidden();

    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  });

test('nada é gravado e a visão geral reabre expandida', async ({ page }) => {
  const writes: string[] = [];
  await page.exposeFunction('recordWrite', (key: string) => writes.push(key));
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      void (window as unknown as { recordWrite: (key: string) => void }).recordWrite(key);
      return original.call(this, key, value);
    };
  });
  await page.route('**/api/v1/**', (route) => route.abort());
  await page.goto('/#/aulas/A07');
  await overview(page).getByRole('button', { name: 'Recolher visão geral' }).click();
  await page.goto('/#/aulas/A06');
  await page.goto('/#/aulas/A07');
  await expect(overview(page).getByRole('button', { name: 'Recolher visão geral' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  expect(writes.filter((key) => /vis|overview|resumo|summary/i.test(key))).toEqual([]);
});

test('sem a visão geral a aula abre normalmente', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.abort());
  // Só a busca do JSON; no Vite o módulo `?url` que aponta para ele continua carregando.
  await page.route(
    (url) => url.pathname.includes('/lesson-summaries/') && !url.search,
    (route) => route.abort(),
  );
  await page.goto('/#/aulas/A07');
  await expect(article(page)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Sumário da aula' })).toBeAttached();
  await expect(overview(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
