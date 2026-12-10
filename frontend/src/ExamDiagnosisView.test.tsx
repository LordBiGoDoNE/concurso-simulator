import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ExamDiagnosisView, { annulledKeyNote } from './ExamDiagnosisView';
import { examDiagnosis, examId, jsonResponse, tally } from '../test/exam-fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});
const csrf = () => jsonResponse({ token: 'csrf-test', headerName: 'X-CSRF-TOKEN' });
function setup(...responses: Response[]) {
  const fetchMock = vi.fn();
  responses.forEach((r) => fetchMock.mockResolvedValueOnce(r));
  vi.stubGlobal('fetch', fetchMock);
  const props = {
    onBack: vi.fn(),
    onDeleted: vi.fn(),
    onAccessLost: vi.fn(() => false),
    shortcuts: { review: vi.fn(), practice: vi.fn() },
  };
  render(<ExamDiagnosisView examId={examId} {...props} />);
  return { fetchMock, ...props };
}

describe('diagnóstico da prova', () => {
  it('mostra selo, contadores, percentual e prioridades sem prever aprovação', async () => {
    const { shortcuts } = setup(jsonResponse(examDiagnosis()));
    const heading = await screen.findByRole('heading', { name: 'Prova objetiva sintética de exemplo' });
    expect(heading).toHaveFocus();
    expect(screen.getByText('Gabarito não oficial: confira com o gabarito da banca')).toBeInTheDocument();
    expect(screen.getByText(/aplicada em 29\/11\/2026/)).toBeInTheDocument();
    expect(screen.getByText('25,00% de acerto: 1 de 4 questões avaliadas.')).toBeInTheDocument();
    const legend = screen.getAllByRole('list')[0];
    for (const label of [
      '1 Corretas',
      '1 Erradas',
      '1 Em branco',
      '1 Anuladas por dupla marcação',
      '1 Anuladas pela banca',
    ])
      expect(within(legend).getByText(label.slice(2), { exact: false }).closest('li')).toHaveTextContent(label);
    expect(
      within(legend)
        .getByText(/Anuladas por dupla marcação/)
        .closest('li'),
    ).toHaveTextContent('1 Anuladas por dupla marcação; a letra certa estava entre as marcadas');
    expect(screen.getByText(/não conta as questões anuladas pela banca/)).toBeInTheDocument();
    expect(screen.getByText(/3 questões estão pendentes no caderno de erros/)).toBeInTheDocument();
    expect(screen.getByText(/não indica domínio do conteúdo nem prevê aprovação/)).toBeInTheDocument();

    const priorities = screen.getByRole('heading', { name: 'Assuntos prioritários' }).nextElementSibling!
      .nextElementSibling as HTMLElement;
    expect([...priorities.querySelectorAll('li > strong')].map((e) => e.textContent)).toEqual([
      'Crase',
      'Leitura de gráficos',
      'Lei Orgânica do Município',
    ]);
    expect(within(priorities).getByText(/Sem correspondência no catálogo do app/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Praticar Crase (P10)' }));
    expect(shortcuts.practice).toHaveBeenCalledWith('P10');
    fireEvent.click(screen.getByRole('button', { name: 'Rever aula de Leitura de gráficos (M07)' }));
    expect(shortcuts.review).toHaveBeenCalledWith('M07');

    const subjects = screen.getByRole('region', { name: 'Tabela de desempenho por assunto' });
    expect(within(subjects).getAllByRole('row')).toHaveLength(5);
    expect(within(subjects).getByRole('rowheader', { name: /P10 — Crase/ })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tabela de desempenho por disciplina' })).toHaveAttribute(
      'tabindex',
      '0',
    );
  });

  it('diz em quantas duplas marcações a letra certa estava entre as marcadas, sem revelar letras', async () => {
    expect(annulledKeyNote(tally(24, 13, 0, 3, 0, 2))).toBe('em 2 delas a letra certa estava entre as marcadas');
    expect(annulledKeyNote(tally(0, 0, 0, 2, 0, 2))).toBe('em todas elas a letra certa estava entre as marcadas');
    expect(annulledKeyNote(tally(0, 0, 0, 2, 0, 0))).toBe('em nenhuma delas a letra certa estava entre as marcadas');
    expect(annulledKeyNote(tally(0, 0, 0, 1, 0, 0))).toBe('a letra certa não estava entre as marcadas');
    expect(annulledKeyNote(tally(1, 0, 0, 0, 0))).toBeNull();
    setup(jsonResponse(examDiagnosis()));
    await screen.findByRole('heading', { name: 'Prova objetiva sintética de exemplo' });
    const subjects = screen.getByRole('region', { name: 'Tabela de desempenho por assunto' });
    const graphs = within(subjects)
      .getByRole('rowheader', { name: /Leitura de gráficos/ })
      .closest('tr')!;
    expect(graphs).toHaveTextContent('1 (1 com a letra certa entre as marcadas)');
    const crase = within(subjects)
      .getByRole('rowheader', { name: /P10 — Crase/ })
      .closest('tr')!;
    expect(crase).not.toHaveTextContent('letra certa');
  });

  it.each([
    ['OFFICIAL_FINAL', 'Gabarito oficial definitivo'],
    ['OFFICIAL_PRELIMINARY', 'Gabarito oficial preliminar: pode mudar depois dos recursos'],
  ])('mostra sempre a origem do gabarito (%s)', async (source, label) => {
    setup(jsonResponse(examDiagnosis({ answerKeySource: source, answerKeyNote: null })));
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.queryByText(/não oficial/)).not.toBeInTheDocument();
  });

  it('exclusão exige confirmação explícita, avisa que é definitiva e pode ser cancelada', async () => {
    const { fetchMock, onDeleted } = setup(jsonResponse(examDiagnosis()), csrf(), jsonResponse(null, 204));
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir prova' }));
    const dialog = screen.getByRole('dialog', { name: 'Excluir esta prova definitivamente?' });
    expect(dialog).toHaveTextContent('definitiva e não pode ser desfeita');
    expect(within(dialog).getByRole('button', { name: 'Manter a prova' })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Manter a prova' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Excluir prova' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('Prova objetiva sintética de exemplo'));
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: 'DELETE' });
  });

  it('falha na exclusão mantém a prova e informa', async () => {
    const { onDeleted } = setup(jsonResponse(examDiagnosis()), csrf(), jsonResponse({ error: 'UNAVAILABLE' }, 503));
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir prova' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Serviço indisponível');
    expect(screen.getByRole('button', { name: 'Excluir prova' })).toHaveFocus();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('falha de leitura não é perda de acesso e permite tentar de novo', async () => {
    const { onAccessLost } = setup(jsonResponse({ error: 'UNAVAILABLE' }, 503), jsonResponse(examDiagnosis()));
    expect(await screen.findByRole('alert')).toHaveTextContent('Serviço indisponível');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByRole('heading', { name: 'Prova objetiva sintética de exemplo' });
    expect(onAccessLost).toHaveBeenCalledTimes(1);
  });

  it('404 não mostra dados e chama a limpeza', async () => {
    const { onAccessLost } = setup(jsonResponse({ error: 'NOT_FOUND' }, 404));
    await waitFor(() => expect(onAccessLost).toHaveBeenCalledWith(expect.objectContaining({ status: 404 }), 'read'));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
