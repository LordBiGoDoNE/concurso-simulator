import { test, expect, type Page } from '@playwright/test';
import { examDiagnosis, examId, examSummary, packageText } from '../test/exam-fixtures';

// exam-diagnosis 8.x: Minhas provas com API simulada (conta conectada, uma prova sintética), em celular de
// 360 px e desktop, nos dois temas. O fluxo real com backend fica no Playwright do grupo 10.
async function api(page: Page) {
  const posts: string[] = [];
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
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
    return route.fulfill({ status: 503, json: { error: 'UNAVAILABLE' } });
  });
  return posts;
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
      const posts = await api(page);
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/#/provas');
      await expect(page.getByText('Prova objetiva sintética de exemplo', { exact: true })).toBeVisible();
      await expect(page.getByText('Gabarito não oficial: confira com o gabarito da banca')).toBeVisible();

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
      await expect(page.getByText('25,00% de acerto: 1 de 4 questões avaliadas.')).toBeVisible();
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
