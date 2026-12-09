import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import NativeLesson from './NativeLesson';
import type { NativeLessonDocument } from './native-lesson';
import { readingMinutes, summaryWords, type LessonSummary } from './lesson-summary';

const documents = import.meta.glob<NativeLessonDocument>('./lesson-documents/[A-Z][0-9][0-9].json', {
  eager: true,
  import: 'default',
});
const summaries = import.meta.glob<LessonSummary>('./lesson-summaries/*.json', { eager: true, import: 'default' });
const documentFor = (id: string) => documents['./lesson-documents/' + id + '.json'];
const summaryFor = (id: string) => summaries['./lesson-summaries/' + id + '.json'];

// Serve a aula e, se pedido, a visão geral; `summary: 'falha'` simula erro de rede.
function serve(id: string, summary: unknown = summaryFor(id)) {
  const fetchMock = vi.fn((url: string) => {
    if (url.includes('lesson-summaries')) {
      if (summary === 'falha') return Promise.reject(new Error('rede'));
      return Promise.resolve({ ok: true, json: async () => summary });
    }
    return Promise.resolve({ ok: true, json: async () => documentFor(id) });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('mostra a visão geral antes do texto, com o tempo de leitura e um trecho por seção', async () => {
  serve('A07');
  render(<NativeLesson topicId="A07" />);
  const overview = await screen.findByRole('region', { name: 'Visão geral da aula' }, { timeout: 5000 });
  const summary = summaryFor('A07');
  const minutes = readingMinutes(summaryWords(summary));
  expect(minutes).toBeLessThanOrEqual(15);
  expect(overview).toHaveTextContent(`Cerca de ${minutes} min de leitura`);
  expect(
    within(overview)
      .getAllByRole('heading', { level: 3 })
      .map((node) => node.textContent),
  ).toEqual(summary.sections.map((section) => section.title));
  const article = screen.getByRole('article');
  expect(overview.compareDocumentPosition(article) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(article.contains(overview)).toBe(false);
});

it('leva à seção completa e ao início da aula com foco, sem mudar a rota', async () => {
  serve('A07');
  window.location.hash = '#/aulas/A07';
  render(<NativeLesson topicId="A07" />);
  const overview = await screen.findByRole('region', { name: 'Visão geral da aula' }, { timeout: 5000 });
  const target = summaryFor('A07').sections.find((section) => section.sectionId === 'lesson-A07-s9')!;
  fireEvent.click(within(overview).getByRole('button', { name: 'Ler a seção completa: ' + target.title }));
  expect(document.getElementById('lesson-A07-s9')).toHaveFocus();
  fireEvent.click(within(overview).getByRole('button', { name: 'Ir para a aula completa' }));
  expect(screen.getByRole('article')).toHaveFocus();
  expect(window.location.hash).toBe('#/aulas/A07');
});

it('recolhe e mostra de novo, sem gravar nada', async () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  serve('A07');
  render(<NativeLesson topicId="A07" />);
  const overview = await screen.findByRole('region', { name: 'Visão geral da aula' }, { timeout: 5000 });
  const toggle = within(overview).getByRole('button', { name: 'Recolher visão geral' });
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const body = document.getElementById(toggle.getAttribute('aria-controls')!)!;
  expect(body).toBeVisible();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(toggle).toHaveTextContent('Mostrar visão geral');
  expect(body).not.toBeVisible();
  expect(setItem).not.toHaveBeenCalled();
});

it.each([
  ['falha de rede', 'falha'],
  ['resumo inválido', { format: 'lesson-summary/v1', topicId: 'A07', lessonDigest: 'x', sections: [] }],
])('com %s a aula abre normalmente, sem a visão geral', async (_, summary) => {
  const fetchMock = serve('A07', summary);
  render(<NativeLesson topicId="A07" />);
  await screen.findByRole('navigation', { name: 'Sumário da aula' }, { timeout: 5000 });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(screen.getByRole('article')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Visão geral da aula' })).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});
