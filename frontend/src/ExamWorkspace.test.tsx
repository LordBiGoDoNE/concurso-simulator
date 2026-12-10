import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import {
  emptyExamOverview,
  examDiagnosis,
  examId,
  examOverview,
  examSummary,
  jsonResponse,
} from '../test/exam-fixtures';
import { emptyQuestionResponse } from '../test/question-fixtures';

const userA = '90000000-0000-0000-0000-000000000001',
  userB = '90000000-0000-0000-0000-000000000002';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function api({ user = userA, googleEnabled = true }: { user?: string | null; googleEnabled?: boolean } = {}) {
  const state = {
    user,
    exams: { [userA]: [examSummary()], [userB]: [] as ReturnType<typeof examSummary>[] } as Record<
      string,
      ReturnType<typeof examSummary>[]
    >,
    listStatus: 200,
    diagnosisStatus: 200,
    deleteStatus: 204,
    errorCode: 'X',
  };
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/status')) return jsonResponse({ status: 'UP' });
    if (url.endsWith('/auth/config')) return jsonResponse({ googleEnabled });
    if (url.endsWith('/api/v1/me')) return state.user ? jsonResponse({ id: state.user }) : jsonResponse(null, 401);
    if (url.endsWith('/csrf')) return jsonResponse({ token: 'csrf-test', headerName: 'X-CSRF-TOKEN' });
    if (url.includes('/question-bank/')) return emptyQuestionResponse(url) as unknown as Response;
    if (url.endsWith('/api/v1/me/exam-diagnosis')) {
      if (!state.user) return jsonResponse({ error: 'UNAUTHENTICATED' }, 401);
      if (state.listStatus !== 200) return jsonResponse({ error: state.errorCode }, state.listStatus);
      return jsonResponse(state.exams[state.user].length ? examOverview() : emptyExamOverview());
    }
    if (url.endsWith('/api/v1/me/taken-exams')) {
      if (!state.user) return jsonResponse({ error: 'UNAUTHENTICATED' }, 401);
      if (state.listStatus !== 200) return jsonResponse({ error: state.errorCode }, state.listStatus);
      return jsonResponse({ exams: state.exams[state.user] });
    }
    if (url.endsWith(`/api/v1/me/taken-exams/${examId}`)) {
      const own = !!state.user && state.exams[state.user].some((e) => e.id === examId);
      if (!own) return jsonResponse({ error: 'NOT_FOUND' }, 404);
      if (options?.method === 'DELETE') {
        if (state.deleteStatus !== 204) return jsonResponse({ error: state.errorCode }, state.deleteStatus);
        state.exams[state.user!] = [];
        return jsonResponse(null, 204);
      }
      if (state.diagnosisStatus === 404) return jsonResponse({ error: 'NOT_FOUND' }, 404);
      if (state.diagnosisStatus !== 200) return jsonResponse({ error: state.errorCode }, state.diagnosisStatus);
      return jsonResponse(examDiagnosis());
    }
    throw new Error('unexpected request ' + url);
  });
  vi.stubGlobal('fetch', fetchMock);
  const calls = (suffix: string) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(suffix));
  return { state, fetchMock, calls };
}
const openArea = () =>
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Navegação principal' })).getByRole('button', {
      name: 'Minhas provas',
    }),
  );

describe('área Minhas provas', () => {
  it('não consulta provas antes da primeira visita à área', async () => {
    const { calls } = api();
    render(<App />);
    await screen.findByText('Você está conectado.');
    expect(calls('/taken-exams')).toHaveLength(0);
    expect(calls('/exam-diagnosis')).toHaveLength(0);
    openArea();
    expect(window.location.hash).toBe('#/provas');
    await screen.findByText('Prova objetiva sintética de exemplo');
    expect(calls('/taken-exams')).toHaveLength(1);
    expect(calls('/exam-diagnosis')).toHaveLength(1);
  });

  it.each([true, false])('visitante vê o convite para entrar e nada é consultado (Google %s)', async (google) => {
    const { calls } = api({ user: null, googleEnabled: google });
    window.history.replaceState(null, '', `#/provas?prova=${examId}`);
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Entre para usar Minhas provas' })).toBeInTheDocument();
    if (google)
      expect(screen.getByRole('link', { name: 'Entrar com Google para usar Minhas provas' })).toHaveAttribute(
        'href',
        expect.stringMatching(/\/oauth2\/authorization\/google$/),
      );
    else expect(screen.getAllByText('Login Google desativado neste ambiente.').length).toBeGreaterThan(0);
    expect(screen.getByText(/Acesso administrativo/, { selector: 'p' })).toBeInTheDocument();
    expect(calls('/taken-exams')).toHaveLength(0);
    expect(calls(`/taken-exams/${examId}`)).toHaveLength(0);
  });

  it('abre o diagnóstico pelo endereço, volta para a lista e não grava nada em storage', async () => {
    api();
    window.history.replaceState(null, '', '#/provas');
    render(<App />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Ver diagnóstico de Prova objetiva sintética de exemplo' }),
    );
    expect(window.location.hash).toBe(`#/provas?prova=${examId}`);
    expect(await screen.findByRole('heading', { name: 'Prova objetiva sintética de exemplo' })).toHaveFocus();
    expect(
      within(screen.getByRole('region', { name: 'Prova objetiva sintética de exemplo' })).getByText(
        '25,00% de acerto: 1 de 4 questões avaliadas.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para Minhas provas' }));
    expect(window.location.hash).toBe('#/provas');
    expect(screen.getByRole('heading', { name: 'Provas importadas' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Provas' })).toHaveAttribute('aria-current', 'page');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('exclusão confirmada volta para a lista atualizada com aviso', async () => {
    api();
    window.history.replaceState(null, '', `#/provas?prova=${examId}`);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir prova' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    expect(
      await screen.findByText('Prova “Prova objetiva sintética de exemplo” excluída definitivamente.'),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe('#/provas');
    expect(await screen.findByText(/Nenhuma prova importada ainda/)).toBeInTheDocument();
  });

  it('troca de conta remonta a área, limpa a prova aberta e não mostra dados da conta anterior', async () => {
    const { state, calls } = api();
    window.history.replaceState(null, '', `#/provas?prova=${examId}`);
    render(<App />);
    await screen.findByRole('heading', { name: 'Prova objetiva sintética de exemplo' });
    state.user = userB;
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar sessão' }));
    expect(await screen.findByText(/Nenhuma prova importada ainda/)).toBeInTheDocument();
    expect(screen.queryByText('Prova objetiva sintética de exemplo')).not.toBeInTheDocument();
    expect(window.location.hash).toBe('#/provas');
    expect(calls(`/taken-exams/${examId}`)).toHaveLength(1);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('logout tira as provas da tela e mostra o convite', async () => {
    const { state } = api();
    window.history.replaceState(null, '', '#/provas');
    render(<App />);
    await screen.findByText('Prova objetiva sintética de exemplo');
    state.user = null;
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar sessão' }));
    expect(await screen.findByRole('heading', { name: 'Entre para usar Minhas provas' })).toBeInTheDocument();
    expect(screen.queryByText('Prova objetiva sintética de exemplo')).not.toBeInTheDocument();
  });

  it('401 na lista limpa a área, explica e confere a sessão de novo', async () => {
    const { state, calls } = api();
    state.listStatus = 401;
    window.history.replaceState(null, '', '#/provas');
    render(<App />);
    expect(await screen.findByText(/Sua sessão terminou\. Entre de novo/)).toBeInTheDocument();
    await waitFor(() => expect(calls('/api/v1/me').length).toBeGreaterThanOrEqual(2));
  });

  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

  it('troca de senha pendente na lista explica no painel, sem reconferir a sessão nem repetir a consulta', async () => {
    const { state, calls } = api();
    state.listStatus = 403;
    state.errorCode = 'PASSWORD_CHANGE_REQUIRED';
    window.history.replaceState(null, '', '#/provas');
    render(<App />);
    expect(await screen.findByText(/Troque a senha do acesso administrativo/)).toBeInTheDocument();
    await settle();
    expect(calls('/taken-exams')).toHaveLength(1);
    expect(calls('/api/v1/me')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Provas importadas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Importar prova' })).not.toBeInTheDocument();
    // Depois da troca de senha, uma nova tentativa explícita consulta a lista uma vez.
    state.listStatus = 200;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Prova objetiva sintética de exemplo')).toBeInTheDocument();
    expect(calls('/taken-exams')).toHaveLength(2);
    expect(calls('/api/v1/me')).toHaveLength(1);
  });

  it('troca de senha pendente no diagnóstico limpa a prova aberta e explica no painel, sem reconferir', async () => {
    const { state, calls } = api();
    state.diagnosisStatus = 403;
    state.errorCode = 'PASSWORD_CHANGE_REQUIRED';
    window.history.replaceState(null, '', `#/provas?prova=${examId}`);
    render(<App />);
    expect(await screen.findByText(/Troque a senha do acesso administrativo/)).toBeInTheDocument();
    await settle();
    expect(window.location.hash).toBe('#/provas');
    expect(calls(`/taken-exams/${examId}`)).toHaveLength(1);
    expect(calls('/api/v1/me')).toHaveLength(1);
    expect(screen.queryByText('Prova objetiva sintética de exemplo')).not.toBeInTheDocument();
  });

  it('troca de senha pendente na exclusão tira o diagnóstico da tela e explica no painel, sem reconferir', async () => {
    const { state, calls } = api();
    state.deleteStatus = 403;
    state.errorCode = 'PASSWORD_CHANGE_REQUIRED';
    window.history.replaceState(null, '', `#/provas?prova=${examId}`);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir prova' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    expect(await screen.findByText(/Troque a senha do acesso administrativo/)).toBeInTheDocument();
    await settle();
    expect(window.location.hash).toBe('#/provas');
    expect(calls(`/taken-exams/${examId}`)).toHaveLength(2);
    expect(calls('/api/v1/me')).toHaveLength(1);
    expect(screen.queryByText('Prova objetiva sintética de exemplo')).not.toBeInTheDocument();
  });

  it.each([
    ['403 FORBIDDEN', 403, 'FORBIDDEN', /A proteção da sessão recusou/],
    ['401', 401, 'UNAUTHENTICATED', /Sua sessão terminou/],
  ])('%s na exclusão reconfere a sessão uma vez e não entra em laço', async (_n, status, code, message) => {
    const { state, calls } = api();
    state.deleteStatus = status;
    state.errorCode = code;
    window.history.replaceState(null, '', `#/provas?prova=${examId}`);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir prova' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    await screen.findByText('Prova objetiva sintética de exemplo');
    await settle();
    expect(window.location.hash).toBe('#/provas');
    expect(calls('/api/v1/me')).toHaveLength(2);
    expect(calls('/taken-exams')).toHaveLength(2);
  });

  it('404 da prova do endereço limpa a tela uma vez, sem repetir a consulta', async () => {
    const { state, calls } = api();
    state.diagnosisStatus = 404;
    window.history.replaceState(null, '', `#/provas?prova=${examId}`);
    render(<App />);
    expect(await screen.findByText(/Prova não encontrada nesta conta/)).toBeInTheDocument();
    await screen.findByRole('button', { name: 'Ver diagnóstico de Prova objetiva sintética de exemplo' });
    expect(window.location.hash).toBe('#/provas');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(calls(`/taken-exams/${examId}`)).toHaveLength(1);
  });

  it('endereço com seção ainda não disponível volta para Provas com aviso', async () => {
    api();
    window.history.replaceState(null, '', '#/provas?secao=plano');
    render(<App />);
    expect(await screen.findByText(/opções desconhecidas/)).toBeInTheDocument();
    expect(window.location.hash).toBe('#/provas');
    await screen.findByText('Prova objetiva sintética de exemplo');
  });

  it('mostra o diagnóstico consolidado na aba Provas, na ordem de prioridade e com o caderno', async () => {
    const { fetchMock } = api();
    const overview = examOverview();
    overview.diagnosis.pending = 2;
    overview.diagnosis.subjects[3].pending = 0;
    overview.notebook = {
      pending: 2,
      resolved: 1,
      subjects: [
        { key: 'crase', pending: 0, resolved: 1 },
        { key: 'graficos', pending: 1, resolved: 0 },
        { key: 'lei-organica', pending: 1, resolved: 0 },
      ],
    };
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, options?: RequestInit) =>
      url.endsWith('/api/v1/me/exam-diagnosis') ? jsonResponse(overview) : base(url, options),
    );
    window.history.replaceState(null, '', '#/provas');
    render(<App />);
    await screen.findByRole('heading', { name: 'Diagnóstico consolidado' });
    const panel = screen.getByRole('region', { name: 'Diagnóstico consolidado' });
    expect(within(panel).getByText('Soma de 1 prova sua, só desta conta.')).toBeInTheDocument();
    expect(within(panel).getByText('25,00% de acerto: 1 de 4 questões avaliadas.')).toBeInTheDocument();
    expect(within(panel).getByText(/Caderno de erros: 2 pendentes e 1 resolvida\./)).toBeInTheDocument();
    // A prova do exemplo tem gabarito não oficial: o consolidado herda o aviso.
    expect(within(panel).getByText(/Inclui 1 prova com gabarito não oficial/)).toBeInTheDocument();
    expect(
      within(panel)
        .getAllByRole('listitem')
        .filter((li) => li.closest('ol'))
        .map((li) => li.querySelector('strong')?.textContent),
    ).toEqual(['Crase', 'Leitura de gráficos', 'Lei Orgânica do Município']);
    const table = within(
      within(panel).getByRole('region', { name: 'Tabela de desempenho por assunto de todas as provas' }),
    );
    expect(table.getAllByRole('columnheader').map((h) => h.textContent)).toContain('Resolvidas no caderno');
    const rows = table.getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      'Língua PortuguesaP10 — Crase',
      'MatemáticaM07 — Leitura de gráficos',
      'Legislação MunicipalLei Orgânica do Município',
      'MatemáticaM04 — Porcentagem',
    ]);
    const cells = (r: HTMLElement) =>
      within(r)
        .getAllByRole('cell')
        .map((c) => c.textContent);
    expect(cells(rows[0]).slice(-2)).toEqual(['0', '1']);
    expect(cells(rows[1]).slice(-2)).toEqual(['1', '0']);
    expect(
      within(panel).getByRole('region', { name: 'Tabela de desempenho por disciplina de todas as provas' }),
    ).toBeInTheDocument();
  });

  it('conta sem provas não vê o consolidado; falha do consolidado avisa e permite tentar de novo', async () => {
    const { state, fetchMock, calls } = api();
    state.exams[userA] = [];
    window.history.replaceState(null, '', '#/provas');
    const first = render(<App />);
    await screen.findByText(/Nenhuma prova importada ainda/);
    await settle();
    expect(calls('/exam-diagnosis')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Diagnóstico consolidado' })).not.toBeInTheDocument();
    first.unmount();

    state.exams[userA] = [examSummary()];
    const base = fetchMock.getMockImplementation()!;
    let failing = true;
    fetchMock.mockImplementation(async (url: string, options?: RequestInit) =>
      url.endsWith('/api/v1/me/exam-diagnosis') && failing ? jsonResponse({ error: 'X' }, 503) : base(url, options),
    );
    render(<App />);
    expect(await screen.findByText(/O diagnóstico consolidado não foi carregado\./)).toBeInTheDocument();
    await screen.findByText('Prova objetiva sintética de exemplo');
    failing = false;
    fireEvent.click(screen.getByRole('button', { name: 'Carregar o consolidado de novo' }));
    expect(await screen.findByRole('heading', { name: 'Diagnóstico consolidado' })).toBeInTheDocument();
  });
});
