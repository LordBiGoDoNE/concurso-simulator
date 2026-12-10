import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import {
  examDiagnosis,
  examId,
  examOverview,
  examQuestions,
  examSummary,
  imageContentFor,
  jsonResponse,
  questionPage,
} from '../test/exam-fixtures';
import { emptyQuestionResponse } from '../test/question-fixtures';

// exam-diagnosis 9.x: seções Questões de provas e Refazer erradas dentro de #/provas (rota, prova como filtro,
// cancelamento ao trocar de seção ou de conta e nada em storage).
const userA = '90000000-0000-0000-0000-000000000001',
  userB = '90000000-0000-0000-0000-000000000002';
beforeEach(() => {
  Object.assign(URL, { createObjectURL: () => 'blob:teste/1', revokeObjectURL: () => undefined });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function api() {
  const state = { user: userA as string | null, hold: false };
  const held: (() => void)[] = [];
  const fetchMock = vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const path = url.pathname;
    if (path.endsWith('/status')) return jsonResponse({ status: 'UP' });
    if (path.endsWith('/auth/config')) return jsonResponse({ googleEnabled: true });
    if (path.endsWith('/api/v1/me')) return state.user ? jsonResponse({ id: state.user }) : jsonResponse(null, 401);
    if (path.endsWith('/csrf')) return jsonResponse({ token: 'csrf-test', headerName: 'X-CSRF-TOKEN' });
    if (path.includes('/question-bank/')) return emptyQuestionResponse(input) as unknown as Response;
    const own = state.user === userA;
    if (path.endsWith('/me/taken-exams')) return jsonResponse({ exams: own ? [examSummary()] : [] });
    if (path.endsWith(`/me/taken-exams/${examId}`)) return jsonResponse(examDiagnosis());
    if (path.endsWith('/me/exam-diagnosis')) return jsonResponse(examOverview());
    if (path.includes('/images/')) return jsonResponse(imageContentFor(url));
    if (path.endsWith('/me/exam-questions')) {
      if (state.hold)
        await new Promise<void>((resolve, reject) => {
          held.push(resolve);
          init.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')));
        });
      const items = own ? Object.values(examQuestions()) : [];
      const pending = url.searchParams.get('notebook') === 'PENDING';
      const selected = pending ? items.filter((q) => q.notebook === 'PENDING') : items;
      return jsonResponse(questionPage(selected, 0, pending ? 50 : 20));
    }
    throw new Error('unexpected request ' + input);
  });
  vi.stubGlobal('fetch', fetchMock);
  const lists = () =>
    fetchMock.mock.calls
      .map(([input, init]) => ({ url: new URL(input), signal: init?.signal }))
      .filter(({ url }) => url.pathname.endsWith('/me/exam-questions'));
  return { state, lists, held };
}
const tabs = () => within(screen.getByRole('navigation', { name: 'Seções de Minhas provas' }));

describe('Questões de provas e Refazer erradas em #/provas', () => {
  it('mostra as abas, com Plano, e abre Questões de provas com foco no título', async () => {
    api();
    window.history.replaceState(null, '', '#/provas');
    render(<App />);
    await screen.findByText('Prova objetiva sintética de exemplo');
    expect(
      tabs()
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Provas', 'Questões de provas', 'Refazer erradas', 'Plano']);
    fireEvent.click(tabs().getByRole('button', { name: 'Questões de provas' }));
    expect(window.location.hash).toBe('#/provas?secao=questoes');
    expect(tabs().getByRole('button', { name: 'Questões de provas' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: 'Questões de provas', level: 3 })).toHaveFocus();
    expect(await screen.findByRole('heading', { name: '5 questões encontradas · página 1 de 1' })).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('atalhos do diagnóstico levam às questões e às erradas da prova, que vira filtro', async () => {
    const { lists } = api();
    window.history.replaceState(null, '', `#/provas?prova=${examId}`);
    render(<App />);
    await screen.findByRole('heading', { name: 'Prova objetiva sintética de exemplo' });
    fireEvent.click(screen.getByRole('button', { name: 'Ver as questões desta prova' }));
    expect(window.location.hash).toBe(`#/provas?secao=questoes&prova=${examId}`);
    await screen.findByRole('heading', { name: '5 questões encontradas · página 1 de 1' });
    expect(lists().at(-1)!.url.searchParams.get('examId')).toBe(examId);
    await waitFor(() => expect(screen.getByLabelText('Prova')).toHaveValue(examId));
    fireEvent.change(screen.getByLabelText('Prova'), { target: { value: '' } });
    expect(window.location.hash).toBe('#/provas?secao=questoes');
    await waitFor(() => expect(lists().at(-1)!.url.searchParams.get('examId')).toBeNull());

    window.history.replaceState(null, '', `#/provas?prova=${examId}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    fireEvent.click(await screen.findByRole('button', { name: 'Refazer as erradas desta prova' }));
    expect(window.location.hash).toBe(`#/provas?secao=refazer&prova=${examId}`);
    expect(await screen.findByText('Questão 1 de 3 nesta rodada')).toBeInTheDocument();
    expect(Object.fromEntries(lists().at(-1)!.url.searchParams)).toEqual({
      examId,
      notebook: 'PENDING',
      size: '50',
    });
  });

  it('trocar de seção cancela a consulta em andamento', async () => {
    const { state, lists } = api();
    state.hold = true;
    window.history.replaceState(null, '', '#/provas?secao=questoes');
    render(<App />);
    await waitFor(() => expect(lists()).toHaveLength(1));
    fireEvent.click(tabs().getByRole('button', { name: 'Refazer erradas' }));
    expect(lists()[0].signal?.aborted).toBe(true);
    await waitFor(() => expect(lists()).toHaveLength(2));
    fireEvent.click(tabs().getByRole('button', { name: 'Provas' }));
    expect(lists()[1].signal?.aborted).toBe(true);
    expect(window.location.hash).toBe('#/provas');
  });

  it('troca de conta remonta a seção e não mostra questões da conta anterior', async () => {
    const { state, lists } = api();
    window.history.replaceState(null, '', `#/provas?secao=questoes&prova=${examId}`);
    render(<App />);
    await screen.findByRole('heading', { name: '5 questões encontradas · página 1 de 1' });
    state.user = userB;
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar sessão' }));
    expect(await screen.findByRole('heading', { name: 'Nenhuma questão importada ainda.' })).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(window.location.hash).toBe('#/provas?secao=questoes');
    expect(lists().at(-1)!.url.searchParams.get('examId')).toBeNull();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
