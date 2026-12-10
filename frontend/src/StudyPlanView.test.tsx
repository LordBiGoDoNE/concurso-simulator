import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { examOverview, examQuestion, examSummary, jsonResponse, questionPage, studyPlan } from '../test/exam-fixtures';
import { catalog } from '../test/question-fixtures';

// exam-diagnosis 10.1: plano de ação na seção `plano` de #/provas, com links condicionais (dados sintéticos).
const user = '90000000-0000-0000-0000-000000000001';
const planCatalog = {
  ...catalog,
  topics: [
    ...catalog.topics,
    { id: 'P10', disciplineId: 'portugues', title: 'Crase' },
    { id: 'M07', disciplineId: 'matematica-raciocinio', title: 'Gráficos' },
  ],
};
beforeEach(() => {
  // Hoje 09/12/2026 em São Paulo; os temporizadores seguem reais.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function api(plan: () => Response = () => jsonResponse(studyPlan())) {
  const state = { user: user as string | null };
  const fetchMock = vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, 'http://127.0.0.1');
    const path = url.pathname;
    if (path.endsWith('/status')) return jsonResponse({ status: 'UP' });
    if (path.endsWith('/auth/config')) return jsonResponse({ googleEnabled: true });
    if (path.endsWith('/api/v1/me')) return state.user ? jsonResponse({ id: state.user }) : jsonResponse(null, 401);
    if (path.endsWith('/csrf')) return jsonResponse({ token: 'csrf-test', headerName: 'X-CSRF-TOKEN' });
    if (path.endsWith('/question-bank/catalog')) return jsonResponse(planCatalog);
    if (path.endsWith('/me/exam-study-plan')) return plan();
    if (path.endsWith('/me/taken-exams')) return jsonResponse({ exams: [examSummary()] });
    if (path.endsWith('/me/exam-diagnosis')) return jsonResponse(examOverview());
    if (path.endsWith('/me/exam-questions')) return jsonResponse(questionPage([examQuestion(1)], 0, 50, 1));
    throw new Error(`unexpected request ${init.method ?? 'GET'} ${input}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const urls = (suffix: string) =>
    fetchMock.mock.calls
      .map(([input]) => new URL(input, 'http://127.0.0.1'))
      .filter((url) => url.pathname.endsWith(suffix));
  const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
  return { state, fetchMock, urls, posts };
}
async function openPlan() {
  window.history.replaceState(null, '', '#/provas?secao=plano');
  render(<App />);
  return screen.findByRole('heading', { name: 'Plano de ação' });
}
async function build(date = '2026-12-12', minutes = '180') {
  fireEvent.change(screen.getByLabelText('Data da próxima prova'), { target: { value: date } });
  fireEvent.change(screen.getByLabelText('Tempo de estudo por dia'), { target: { value: minutes } });
  fireEvent.click(screen.getByRole('button', { name: /o plano$/ }));
}
const days = () => within(screen.getByRole('list', { name: 'Cronograma até a véspera da prova' }));

describe('plano de ação', () => {
  it('confere as entradas como o servidor antes de consultar e monta o plano por dia', async () => {
    const { urls } = api();
    expect(await openPlan()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Plano' })).toHaveAttribute('aria-current', 'page');
    const date = screen.getByLabelText('Data da próxima prova');
    expect(date).toHaveAttribute('min', '2026-12-10');
    expect(date).toHaveAttribute('max', '2027-06-07');
    expect(screen.getByLabelText('Tempo de estudo por dia')).toHaveValue('120');
    expect(within(screen.getByLabelText('Tempo de estudo por dia')).getAllByRole('option')).toHaveLength(47);

    fireEvent.click(screen.getByRole('button', { name: 'Montar o plano' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Informe a data da prova');
    await build('2026-12-09');
    expect(screen.getByRole('alert')).toHaveTextContent('a partir de amanhã');
    await build('2027-06-08');
    expect(screen.getByRole('alert')).toHaveTextContent('no máximo 180 dias');
    expect(urls('/exam-study-plan')).toHaveLength(0);

    await build();
    expect(await screen.findByRole('heading', { name: 'Seu plano até a prova' })).toHaveFocus();
    expect(Object.fromEntries(urls('/exam-study-plan')[0].searchParams)).toEqual({
      examDate: '2026-12-12',
      minutesPerDay: '180',
    });
    expect(
      screen.getByText(/de estudo, de 09\/12\/2026 a 11\/12\/2026 \(véspera\), com até 3 h por dia/),
    ).toBeVisible();
    expect(screen.getByText(/não indica domínio do conteúdo nem prevê aprovação/)).toBeVisible();
    const priorities = within(screen.getByRole('region', { name: 'Prioridade dos assuntos' }));
    const first = priorities.getAllByRole('row')[1];
    expect(within(first).getByRole('rowheader')).toHaveTextContent('Leitura de gráficosAssunto M07 do app');
    expect(first).toHaveTextContent('1º');
    expect(first).toHaveTextContent('0,500');
    expect(first).toHaveTextContent('Foco');
    expect(priorities.getAllByRole('row')[3]).toHaveTextContent('Sem correspondência no app');
    expect(priorities.getAllByRole('row')[4]).toHaveTextContent('Manutenção');
    expect(days().getByRole('heading', { name: 'Dia 1 · Quarta-feira, 09/12 · Estudo · 3 h' })).toBeVisible();
    expect(days().getByRole('heading', { name: /^Dia 2 · .* · Simulado de reforço · 3 h$/ })).toBeVisible();
    expect(days().getByRole('heading', { name: /^Dia 3 · .* · Revisão leve, véspera da prova · 1 h$/ })).toBeVisible();
    expect(screen.getByText('40 questões de Leitura de gráficos (M07), Crase (P10)')).toBeVisible();
    // As entradas ficam só em memória: nada no endereço nem em storage.
    expect(window.location.hash).toBe('#/provas?secao=plano');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('dá link só ao que existe: aula, prática e simulado nunca para assunto sem canônico', async () => {
    api();
    await openPlan();
    await build();
    await screen.findByRole('heading', { name: 'Seu plano até a prova' });
    const buttons = days()
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(buttons).toEqual([
      'Refazer as pendentes de Leitura de gráficos',
      'Abrir a aula de Crase (P10)',
      'Praticar Leitura de gráficos (M07)',
      'Refazer as pendentes de Crase',
      'Refazer as pendentes de Lei Orgânica do Município',
      'Abrir o simulado de reforço (40 questões)',
      'Rever a aula de Leitura de gráficos (M07)',
      'Rever a aula de Crase (P10)',
      'Rever a aula de Porcentagem (M04)',
    ]);
    expect(
      screen.getByText('Lei Orgânica do Município: sem aula ou prática no app; estude pelo seu material.'),
    ).toBeVisible();
  });

  it('aula e prática levam à aula do assunto, sem perder o plano em memória', async () => {
    const { urls } = api();
    await openPlan();
    await build();
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir a aula de Crase (P10)' }));
    expect(window.location.hash).toBe('#/aulas/P10');
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Navegação principal' })).getByRole('button', {
        name: 'Minhas provas',
      }),
    );
    // A área volta em "Provas"; a aba Plano recalcula com as entradas guardadas em memória.
    fireEvent.click(await screen.findByRole('button', { name: 'Plano' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Praticar Leitura de gráficos (M07)' }));
    expect(window.location.hash).toBe('#/aulas/M07');
    expect(urls('/exam-study-plan')).toHaveLength(2);
  });

  it('caderno abre Refazer erradas com o filtro do assunto; voltar ao plano recalcula com as mesmas entradas', async () => {
    const { urls } = api();
    await openPlan();
    await build();
    fireEvent.click(await screen.findByRole('button', { name: 'Refazer as pendentes de Crase' }));
    expect(window.location.hash).toBe('#/provas?secao=refazer');
    expect(await screen.findByRole('heading', { name: /^Questão 1 · / })).toBeVisible();
    expect(Object.fromEntries(urls('/me/exam-questions')[0].searchParams)).toEqual({
      notebook: 'PENDING',
      size: '50',
      subjectKey: 'crase',
    });
    await waitFor(() => expect(screen.getByLabelText('Assunto da prova')).toHaveValue('crase'));

    fireEvent.click(screen.getByRole('button', { name: 'Plano' }));
    expect(await screen.findByRole('heading', { name: 'Seu plano até a prova' })).toBeVisible();
    expect(urls('/exam-study-plan')).toHaveLength(2);
    expect(screen.getByLabelText('Data da próxima prova')).toHaveValue('2026-12-12');

    // A aba Refazer erradas, aberta direto, não herda o filtro do link.
    fireEvent.click(screen.getByRole('button', { name: 'Refazer erradas' }));
    await screen.findByRole('heading', { name: /^Questão 1 · / });
    expect(Object.fromEntries(urls('/me/exam-questions').at(-1)!.searchParams)).toEqual({
      notebook: 'PENDING',
      size: '50',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Plano' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Refazer as pendentes de Lei Orgânica do Município' }));
    await waitFor(() => expect(urls('/me/exam-questions').at(-1)!.searchParams.get('subjectKey')).toBe('lei-organica'));
  });

  it('simulado de reforço abre o composer de Simulados com cargo e assuntos, sem criar nada', async () => {
    const { posts } = api();
    await openPlan();
    await build();
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir o simulado de reforço (40 questões)' }));
    expect(window.location.hash).toBe('#/simulados');
    expect(await screen.findByText(/Simulado de reforço do plano de ação: 40 questões/)).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText('Quantidade de Matemática')).toHaveValue(20));
    expect(screen.getByLabelText('Quantidade de Português')).toHaveValue(20);
    expect(screen.getByLabelText('Cargo do simulado')).toHaveValue('assistente-administrativo');
    expect(screen.getByLabelText('Gráficos')).toBeChecked();
    expect(screen.getByLabelText('Crase')).toBeChecked();
    expect(screen.getByLabelText('Operações')).not.toBeChecked();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Compor simulado' })).toHaveFocus());
    expect(posts()).toHaveLength(0);
  });

  it('sem assunto canônico prioritário, o simulado do plano não tem link', async () => {
    api(() =>
      jsonResponse(
        studyPlan({
          days: studyPlan().days.map((day) =>
            day.kind === 'MOCK_EXAM'
              ? {
                  ...day,
                  items: [{ ...day.items[0], mock: { roleId: null, topicIds: [], questionCount: 40 } }],
                }
              : day,
          ),
        }),
      ),
    );
    await openPlan();
    await build();
    expect(
      await screen.findByText(/Nenhum assunto prioritário tem correspondência no app: monte um simulado geral/),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /simulado de reforço/ })).not.toBeInTheDocument();
  });

  it('conta sem provas recebe a orientação de importar, e o pedido pode ser repetido', async () => {
    let status = 409;
    const { urls } = api(() =>
      status === 409 ? jsonResponse({ error: 'NO_EXAM_DATA' }, 409) : jsonResponse(studyPlan()),
    );
    await openPlan();
    await build();
    expect(await screen.findByRole('heading', { name: 'Plano indisponível' })).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Importe ao menos uma prova');
    status = 200;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { name: 'Seu plano até a prova' })).toBeVisible();
    expect(urls('/exam-study-plan')).toHaveLength(2);
  });

  it('entrada recusada pelo servidor explica as faixas', async () => {
    api(() => jsonResponse({ error: 'INVALID_REQUEST' }, 400));
    await openPlan();
    await build();
    expect(await screen.findByRole('alert')).toHaveTextContent('de amanhã até 180 dias depois de hoje');
  });

  it('sessão encerrada limpa o plano e reconfere a sessão', async () => {
    const { state } = api(() => jsonResponse({ error: 'UNAUTHENTICATED' }, 401));
    await openPlan();
    state.user = null;
    await build();
    expect(await screen.findByText(/Sua sessão terminou/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Entre para usar Minhas provas' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Seu plano até a prova' })).not.toBeInTheDocument();
  });
});
