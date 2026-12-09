import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import NativeLesson from './NativeLesson';
import { lessonOutline } from './lesson-outline';
import type { NativeLessonDocument } from './native-lesson';

const documents = import.meta.glob<NativeLessonDocument>('./lesson-documents/[A-Z][0-9][0-9].json', {
  eager: true,
  import: 'default',
});
const documentFor = (id: string) => documents['./lesson-documents/' + id + '.json'];

// Página simulada: cada seção começa 1000 px abaixo da anterior e cada subtítulo
// 200 px abaixo do anterior; `scroll` desloca tudo, como a rolagem real.
let scroll = 0;
const layout = new Map<string, number>();
function place(topicId: string) {
  layout.clear();
  lessonOutline(documentFor(topicId)).sections.forEach((section, index) => {
    layout.set(section.id, index * 1000);
    section.subsections.forEach((item, position) => layout.set(item.id, index * 1000 + (position + 1) * 200));
  });
}
async function scrollTo(value: number) {
  scroll = value;
  await act(async () => {
    window.dispatchEvent(new Event('scroll'));
  });
}
const marked = () =>
  [...document.querySelectorAll('nav[aria-label="Sumário da aula"] [aria-current="location"]')].map(
    (node) => node.textContent,
  );

beforeEach(() => {
  scroll = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    // Executa já; devolve 0 como um quadro já consumido, para a próxima rolagem agendar outro.
    callback(0);
    return 0;
  });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = (layout.get(this.id) ?? 1e6) - scroll;
    return { top, bottom: top + 10, left: 0, right: 0, width: 0, height: 10, x: 0, y: top, toJSON: () => ({}) };
  });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Serve as aulas pelo endereço; a visão geral (lesson-overview) fica indisponível aqui.
function serve(...ids: string[]) {
  const fetchMock = vi.fn((url: string) => {
    const id = ids.find((item) => url.includes('lesson-documents/' + item));
    if (!id || url.includes('lesson-summaries')) return Promise.resolve({ ok: false, json: async () => null });
    return Promise.resolve({ ok: true, json: async () => documentFor(id) });
  });
  vi.stubGlobal('fetch', fetchMock);
}

it('lista as seções da aula na ordem do texto e expande só a atual', async () => {
  place('A07');
  serve('A07');
  render(<NativeLesson topicId="A07" />);
  const nav = await screen.findByRole('navigation', { name: 'Sumário da aula' });
  const { sections } = lessonOutline(documentFor('A07'));
  const entries = within(nav)
    .getAllByRole('button')
    .map((button) => button.textContent);
  expect(entries).toEqual(sections.map((section) => section.title));
  expect(marked()).toEqual([sections[0].title]);
});

it('marca seção e subtítulo pela rolagem, ao descer e ao subir', async () => {
  place('A07');
  serve('A07');
  render(<NativeLesson topicId="A07" />);
  await screen.findByRole('navigation', { name: 'Sumário da aula' });
  const { sections } = lessonOutline(documentFor('A07'));
  const nine = sections.findIndex((section) => section.id === 'lesson-A07-s9');
  const six = sections.findIndex((section) => section.id === 'lesson-A07-s6');
  // Linha de leitura em 30% de 768 px (jsdom): 230,4 px.
  await scrollTo(nine * 1000 - 100);
  expect(marked()).toEqual(['9. LGPD: alcance e conceitos do art. 5º']);
  await scrollTo(nine * 1000 + 200 * 3 - 100);
  expect(marked()).toEqual(['9. LGPD: alcance e conceitos do art. 5º', sections[nine].subsections[2].title]);
  const nav = screen.getByRole('navigation', { name: 'Sumário da aula' });
  expect(within(nav).getByRole('button', { name: 'Anonimização e pseudonimização' })).toBeVisible();
  expect(within(nav).queryByRole('button', { name: sections[six].subsections[0].title })).toBeNull();
  await scrollTo(six * 1000 + 100);
  expect(marked()).toEqual([sections[six].title, sections[six].subsections[0].title]);
});

it('ir para um subtítulo move o foco e mantém a rota', async () => {
  place('A07');
  serve('A07');
  render(<NativeLesson topicId="A07" />);
  const nav = await screen.findByRole('navigation', { name: 'Sumário da aula' });
  const { sections } = lessonOutline(documentFor('A07'));
  const nine = sections.findIndex((section) => section.id === 'lesson-A07-s9');
  await scrollTo(nine * 1000);
  const before = window.location.hash;
  fireEvent.click(within(nav).getByRole('button', { name: 'Anonimização e pseudonimização' }));
  const target = sections[nine].subsections.find((item) => item.title === 'Anonimização e pseudonimização')!;
  expect(document.getElementById(target.id)).toHaveFocus();
  expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  expect(window.location.hash).toBe(before);
});

it('trocar de aula recomeça na primeira seção e nada de leitura é gravado', async () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  place('A07');
  serve('A07', 'P04');
  const ui = render(<NativeLesson topicId="A07" />);
  await screen.findByRole('navigation', { name: 'Sumário da aula' });
  await scrollTo(9000);
  expect(marked()[0]).not.toBe(lessonOutline(documentFor('A07')).sections[0].title);
  place('P04');
  scroll = 0;
  ui.rerender(<NativeLesson topicId="P04" />);
  await screen.findByRole('article', { name: 'Conteúdo da aula: Pontuação' });
  expect(marked()).toEqual([lessonOutline(documentFor('P04')).sections[0].title]);
  expect(setItem).not.toHaveBeenCalled();
  // Só os arquivos estáticos das aulas (e da visão geral); nenhuma chamada à API.
  const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
  expect(urls.filter((url) => url.includes('lesson-documents/'))).toHaveLength(2);
  expect(urls.every((url) => /lesson-(documents|summaries)\//.test(url))).toBe(true);
});

it('botão das telas estreitas mostra a seção atual e controla o painel', async () => {
  place('A07');
  serve('A07');
  render(<NativeLesson topicId="A07" />);
  await screen.findByRole('navigation', { name: 'Sumário da aula' });
  const { sections } = lessonOutline(documentFor('A07'));
  const eleven = sections.findIndex((section) => section.id === 'lesson-A07-s11');
  await scrollTo(eleven * 1000);
  const toggle = screen.getByRole('button', { name: /^Sumário da aula/ });
  expect(toggle).toHaveTextContent(sections[eleven].title);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const nav = screen.getByRole('navigation', { name: 'Sumário da aula' });
  expect(toggle).toHaveAttribute('aria-controls', nav.id);
  expect(nav).not.toHaveClass('open');

  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(nav).toHaveClass('open');
  within(nav).getByRole('button', { name: sections[eleven].subsections[0].title }).focus();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(toggle).toHaveFocus();

  fireEvent.click(toggle);
  fireEvent.pointerDown(screen.getByRole('article'));
  expect(toggle).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(toggle);
  fireEvent.pointerDown(within(nav).getByRole('button', { name: sections[0].title }));
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(within(nav).getByRole('button', { name: sections[0].title }));
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(document.getElementById(sections[0].id)).toHaveFocus();
});
