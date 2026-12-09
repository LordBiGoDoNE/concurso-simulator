import { test, expect, type Page } from '@playwright/test';

// lesson-reading-outline (D5): em telas até 1100 px o sumário vira um botão com a seção
// atual, que abre o mesmo sumário num painel sobreposto.

const toggle = (page: Page) => page.getByRole('button', { name: /^Sumário da aula/ });
const panel = (page: Page) => page.getByRole('navigation', { name: 'Sumário da aula' });
const marked = (page: Page) =>
  panel(page)
    .locator('[aria-current="location"]')
    .evaluateAll((nodes) => nodes.map((node) => node.textContent));

async function bringToReadingLine(page: Page, selector: string) {
  for (let step = 0; step < 300; step++) {
    const top = await page.locator(selector).evaluate((element) => element.getBoundingClientRect().top);
    const line = (await page.evaluate(() => innerHeight)) * 0.3;
    if (top <= line && top > line - 120) return;
    await page.mouse.wheel(0, Math.max(-600, Math.min(600, top - line + 60)));
    await page.waitForTimeout(30);
  }
  throw new Error('não alcançou a linha de leitura: ' + selector);
}

function contrast(page: Page, selector: string) {
  return page.locator(selector).evaluate((element) => {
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
  [360, 'light'],
  [390, 'dark'],
] as const)
  test(`botão do sumário acompanha a rolagem da A07 em ${width}px no tema ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.route('**/api/v1/**', (route) => route.abort());
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#/aulas/A07');
    await expect(page.getByRole('article', { name: 'Conteúdo da aula: Ética e Sigilo Profissional' })).toBeVisible();
    await expect(toggle(page)).toBeVisible();
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(panel(page)).toBeHidden();
    await page.mouse.move(width / 2, 500);

    const section = 'lesson-A07-s11';
    const title = '11. LGPD: bases legais, consentimento e término do tratamento';
    await bringToReadingLine(page, '#' + section);
    await expect(toggle(page)).toContainText(title);
    // O botão fica fixo no topo enquanto se lê.
    const bar = await toggle(page).boundingBox();
    expect(bar!.y).toBeLessThan(8);
    expect(await contrast(page, '.lesson-outline-here')).toBeGreaterThanOrEqual(4.5);
    expect(await contrast(page, '.lesson-outline-toggle-label')).toBeGreaterThanOrEqual(4.5);

    // Abrir: o painel mostra a mesma posição, com a entrada atual visível.
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page)).toBeVisible();
    await expect.poll(() => marked(page)).toContain(title);
    await expect(panel(page).locator('li.current > button')).toBeInViewport();

    // Esc fecha e devolve o foco ao botão.
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(toggle(page)).toBeFocused();

    // Clique fora fecha.
    await toggle(page).click();
    await expect(panel(page)).toBeVisible();
    await page.mouse.click(width / 2, 700);
    await expect(panel(page)).toBeHidden();

    // Escolher um destino fecha o painel, leva ao destino e põe o foco nele, sem mudar a rota.
    await toggle(page).click();
    await panel(page).getByRole('button', { name: '9. LGPD: alcance e conceitos do art. 5º' }).click();
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('#lesson-A07-s9')).toBeFocused();
    const heading = await page.locator('#lesson-A07-s9 h2').boundingBox();
    expect(heading!.y).toBeGreaterThan(bar!.height);
    await expect(toggle(page)).toContainText('9. LGPD: alcance e conceitos do art. 5º');
    expect(page.url()).toMatch(/#\/aulas\/A07$/);

    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  });

test('sumário só aparece como botão até 1100 px e como coluna acima disso', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.abort());
  for (const [width, columnVisible] of [
    [1100, false],
    [1101, true],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/aulas/P04');
    await expect(page.getByRole('article', { name: 'Conteúdo da aula: Pontuação' })).toBeVisible();
    if (columnVisible) {
      await expect(panel(page)).toBeVisible();
      await expect(toggle(page)).toBeHidden();
    } else {
      await expect(panel(page)).toBeHidden();
      await expect(toggle(page)).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  }
});
