import { test, expect, type Page } from '@playwright/test';

// lesson-reading-outline: sumário lateral da aula em tela larga, acompanhando a rolagem.

const outline = (page: Page) => page.getByRole('navigation', { name: 'Sumário da aula' });
const marked = (page: Page) =>
  outline(page)
    .locator('[aria-current="location"]')
    .evaluateAll((nodes) => nodes.map((node) => node.textContent));

async function bringToReadingLine(page: Page, selector: string) {
  // Leva o topo do alvo um pouco acima da linha de leitura (30% da janela) rolando com a roda.
  for (let step = 0; step < 200; step++) {
    const top = await page.locator(selector).evaluate((element) => element.getBoundingClientRect().top);
    const line = (await page.evaluate(() => innerHeight)) * 0.3;
    if (top <= line && top > line - 120) return;
    await page.mouse.wheel(0, Math.max(-600, Math.min(600, top - line + 60)));
    await page.waitForTimeout(30);
  }
  throw new Error('não alcançou a linha de leitura: ' + selector);
}

for (const colorScheme of ['light', 'dark'] as const)
  test(`sumário lateral acompanha a rolagem da A07 no tema ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.route('**/api/v1/**', (route) => route.abort());
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#/aulas/A07');
    const article = page.getByRole('article', { name: 'Conteúdo da aula: Ética e Sigilo Profissional' });
    await expect(article).toBeVisible();
    await expect(outline(page)).toBeVisible();
    const entries = await outline(page).locator(':scope > ol > li > button').allTextContents();
    const titles = await article.locator(':scope > * h2').allTextContents();
    expect(entries).toEqual(titles.map((title) => title.replace(/\s+/g, ' ').trim()));
    expect(entries).toContain('9. LGPD: alcance e conceitos do art. 5º');
    await expect.poll(() => marked(page)).toEqual([entries[0]]);
    await page.mouse.move(900, 450);

    // Descer até a seção 9 e depois até um subtítulo dela.
    await bringToReadingLine(page, '#lesson-A07-s9');
    await expect.poll(() => marked(page)).toEqual(['9. LGPD: alcance e conceitos do art. 5º']);
    await bringToReadingLine(page, '#lesson-A07-s9 h3:text-is("Anonimização e pseudonimização")');
    await expect
      .poll(() => marked(page))
      .toEqual(['9. LGPD: alcance e conceitos do art. 5º', 'Anonimização e pseudonimização']);
    await expect(outline(page).getByRole('button', { name: 'Ética e moral' })).toHaveCount(0);

    // Subir até a seção 6.
    await bringToReadingLine(page, '#lesson-A07-s6');
    await expect.poll(() => marked(page)).toEqual([entries.find((entry) => entry.startsWith('6. '))]);

    // A entrada atual fica visível dentro do sumário, e a página não rola por causa dele.
    const visible = await outline(page)
      .locator('li.current > button')
      .evaluate((button) => {
        const box = button.closest('nav')!.getBoundingClientRect();
        const item = button.getBoundingClientRect();
        return item.top >= box.top && item.bottom <= box.bottom;
      });
    expect(visible).toBe(true);

    // Fim da página: a última seção fica marcada.
    await page.keyboard.press('End');
    await expect.poll(() => marked(page)).toEqual([entries.at(-1)]);
    const lastVisible = await outline(page)
      .locator('li.current > button')
      .evaluate((button) => {
        const box = button.closest('nav')!.getBoundingClientRect();
        const item = button.getBoundingClientRect();
        return item.top >= box.top && item.bottom <= box.bottom;
      });
    expect(lastVisible).toBe(true);

    // Ir para um subtítulo pelo sumário: foco no subtítulo e rota preservada.
    await outline(page).getByRole('button', { name: '9. LGPD: alcance e conceitos do art. 5º' }).click();
    await expect(page.locator('#lesson-A07-s9')).toBeFocused();
    await outline(page).getByRole('button', { name: 'Anonimização e pseudonimização' }).click();
    await expect(page.locator('h3:focus')).toHaveText('Anonimização e pseudonimização');
    await expect.poll(() => marked(page)).toContain('Anonimização e pseudonimização');
    expect(page.url()).toMatch(/#\/aulas\/A07$/);

    const geometry = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      outlineRight: document.querySelector('.lesson-outline')!.getBoundingClientRect().right,
      contentLeft: document.querySelector('.native-lesson')!.getBoundingClientRect().left,
      position: getComputedStyle(document.querySelector('.lesson-outline')!).position,
    }));
    expect(geometry.overflow).toBe(false);
    expect(geometry.outlineRight).toBeLessThan(geometry.contentLeft);
    expect(geometry.position).toBe('sticky');
  });

test('nada de leitura é gravado e a aula reaberta começa na primeira seção', async ({ page }) => {
  const api: string[] = [];
  await page.route('**/api/v1/**', (route) => {
    api.push(route.request().url());
    return route.abort();
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/aulas/A07');
  await expect(outline(page)).toBeVisible();
  const before = api.length;
  await page.mouse.move(900, 450);
  await bringToReadingLine(page, '#lesson-A07-s9');
  await outline(page).getByRole('button', { name: '10. LGPD: os dez princípios do art. 6º' }).click();
  expect(api.length).toBe(before);
  const stored = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
  expect(JSON.stringify(stored)).not.toMatch(/A07|leitura|lesson-A07/);
  await page.evaluate(() => {
    window.location.hash = '#/aulas/P04';
  });
  await expect(page.getByRole('article', { name: 'Conteúdo da aula: Pontuação' })).toBeVisible();
  await page.evaluate(() => {
    window.location.hash = '#/aulas/A07';
  });
  await expect(page.getByRole('article', { name: 'Conteúdo da aula: Ética e Sigilo Profissional' })).toBeVisible();
  await expect.poll(() => marked(page)).toEqual(['Objetivos do módulo']);
});
