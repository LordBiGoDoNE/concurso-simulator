import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExamPagePhoto, ExamSourcePhotos, noSourceWarning } from './ExamImage';
import ExamQuestionCard from './ExamQuestionCard';
import ExamQuestionList from './ExamQuestionList';
import type { ExamQuestionView } from './exam-diagnosis-api';
import {
  examId,
  examOverview,
  examQuestion,
  examQuestions,
  examSummary,
  imageContent,
  imageContentFor,
  imageDescription,
  imageSha,
  jsonResponse,
  page2Sha,
  photo,
  questionId,
  questionPage,
  resolvedQuestion,
} from '../test/exam-fixtures';

// exam-diagnosis 9.1/9.3 e 12.x: cartão da questão, foto privada da página e lista com filtros e paginação
// (dados sintéticos).
const created: string[] = [];
const revoked: string[] = [];
beforeEach(() => {
  created.length = 0;
  revoked.length = 0;
  let n = 0;
  // jsdom não implementa Blob URL: o teste registra criação e revogação.
  Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      expect(blob.type).toBe('image/png');
      const url = `blob:teste/${++n}`;
      created.push(url);
      return url;
    },
    revokeObjectURL: (url: string) => revoked.push(url),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Handler = (url: URL, init: RequestInit) => Response | undefined;
function api(handler: Handler = () => undefined) {
  const fetchMock = vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const custom = handler(url, init);
    if (custom) return custom;
    if (url.pathname.endsWith('/me/taken-exams')) return jsonResponse({ exams: [examSummary()] });
    if (url.pathname.endsWith('/me/exam-diagnosis')) return jsonResponse(examOverview());
    if (url.pathname.includes('/images/')) return jsonResponse(imageContentFor(url));
    if (url.pathname.endsWith('/me/exam-questions')) return jsonResponse(questionPage(Object.values(examQuestions())));
    throw new Error('unexpected request ' + input);
  });
  vi.stubGlobal('fetch', fetchMock);
  const lists = () =>
    fetchMock.mock.calls
      .map(([input, init]) => ({ url: new URL(input), signal: init?.signal }))
      .filter(({ url }) => url.pathname.endsWith('/me/exam-questions'));
  return { fetchMock, lists };
}
const lost = () => false;
const view = (q: Record<string, unknown>) => q as unknown as ExamQuestionView;

describe('ExamPagePhoto', () => {
  it('cria a Blob URL com a descrição como texto alternativo, rótulo da página, e a revoga ao desmontar', async () => {
    const { fetchMock } = api();
    const { unmount } = render(<ExamPagePhoto questionId={questionId(3)} photo={photo(3)} onAccessLost={lost} />);
    expect(screen.getByText('Página 3')).toBeInTheDocument();
    expect(screen.getByText('Carregando a foto. Foto da página 3 da prova.')).toBeInTheDocument();
    const image = await screen.findByRole('img', { name: imageDescription });
    expect(image).toHaveAttribute('src', 'blob:teste/1');
    expect(String(fetchMock.mock.calls[0][0])).toMatch(`/exam-questions/${questionId(3)}/images/${imageSha}`);
    expect(revoked).toEqual([]);
    unmount();
    expect(revoked).toEqual(['blob:teste/1']);
  });

  it('amplia e reduz a foto para leitura', async () => {
    api();
    render(<ExamPagePhoto questionId={questionId(3)} photo={photo(3)} onAccessLost={lost} />);
    await screen.findByRole('img', { name: imageDescription });
    const zoom = screen.getByRole('button', { name: 'Ampliar a foto da página 3' });
    expect(zoom).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(zoom);
    const reduce = screen.getByRole('button', { name: 'Reduzir a foto da página 3' });
    expect(reduce).toHaveAttribute('aria-expanded', 'true');
    expect(reduce.closest('figure')).toHaveClass('exam-page-photo-expanded');
    fireEvent.click(reduce);
    expect(screen.getByRole('button', { name: 'Ampliar a foto da página 3' }).closest('figure')).not.toHaveClass(
      'exam-page-photo-expanded',
    );
  });

  it('revoga a URL anterior ao trocar de foto e cancela a leitura pendente', async () => {
    let release!: () => void;
    const { fetchMock } = api();
    const { rerender } = render(<ExamPagePhoto questionId={questionId(3)} photo={photo(3)} onAccessLost={lost} />);
    await screen.findByRole('img', { name: imageDescription });
    fetchMock.mockImplementationOnce(
      (_input: string, init: RequestInit = {}) =>
        new Promise<Response>((resolve, reject) => {
          release = () =>
            resolve(jsonResponse(imageContent({ sha256: page2Sha, description: 'Foto da página 2 da prova' })));
          init.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')));
        }),
    );
    rerender(<ExamPagePhoto questionId={questionId(1)} photo={photo(2)} onAccessLost={lost} />);
    expect(revoked).toEqual(['blob:teste/1']);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await act(async () => release());
    expect(await screen.findByRole('img', { name: 'Foto da página 2 da prova' })).toHaveAttribute(
      'src',
      'blob:teste/2',
    );
  });

  it('falha mostra a descrição e permite tentar de novo; 404 sai pela perda de acesso', async () => {
    let status = 503;
    api((url) =>
      url.pathname.includes('/images/') && status !== 200 ? jsonResponse({ error: 'X' }, status) : undefined,
    );
    render(<ExamPagePhoto questionId={questionId(3)} photo={photo(3)} onAccessLost={lost} />);
    expect(await screen.findByText(/Serviço indisponível agora\. .*Foto da página 3 da prova\./)).toBeInTheDocument();
    status = 200;
    fireEvent.click(screen.getByRole('button', { name: 'Carregar a foto de novo' }));
    expect(await screen.findByRole('img', { name: imageDescription })).toBeInTheDocument();
    expect(created).toHaveLength(1);

    status = 404;
    const onLost = vi.fn(() => true);
    render(<ExamPagePhoto questionId={questionId(4)} photo={photo(3)} onAccessLost={onLost} />);
    await waitFor(() => expect(onLost).toHaveBeenCalledWith(expect.anything(), 'image'));
  });
});

describe('ExamSourcePhotos', () => {
  it('sem nenhuma foto mostra o aviso de sem fonte e não pede imagem', () => {
    const { fetchMock } = api();
    render(<ExamSourcePhotos question={view(examQuestion(4))} onAccessLost={lost} />);
    expect(screen.getByRole('note')).toHaveTextContent(noSourceWarning);
    expect(noSourceWarning).toBe('Sem foto da página de origem: confira a transcrição com a prova.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('questão em várias páginas mostra as fotos que vieram e lista as páginas sem foto', async () => {
    api();
    render(<ExamSourcePhotos question={view(examQuestion(3))} onAccessLost={lost} />);
    expect(await screen.findByRole('img', { name: 'Foto da página 3 da prova' })).toBeInTheDocument();
    expect(screen.getByText('Sem foto da página 4.')).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    cleanup();
    api();
    render(
      <ExamSourcePhotos
        question={view(examQuestion(3, { photos: [photo(3), { ...photo(4), sha256: 'c'.repeat(64) }] }))}
        onAccessLost={lost}
      />,
    );
    expect(await screen.findAllByRole('img')).toHaveLength(2);
    expect(screen.getByText('Página 3')).toBeInTheDocument();
    expect(screen.getByText('Página 4')).toBeInTheDocument();
    expect(screen.queryByText(/Sem foto/)).not.toBeInTheDocument();
  });
});

describe('ExamQuestionCard', () => {
  it('pendente mostra marcação e resultado, nunca gabarito nem resolução', () => {
    api();
    render(<ExamQuestionCard question={view(examQuestion(1))} onAccessLost={lost} />);
    const card = screen.getByRole('article', { name: 'Questão 1 · Prova objetiva sintética de exemplo' });
    expect(within(card).getByText('Errada')).toBeInTheDocument();
    expect(within(card).getByText('Na prova, você marcou B.')).toBeInTheDocument();
    expect(within(card).getByText('Sua marcação')).toBeInTheDocument();
    expect(within(card).getByText(/Pendente no caderno de erros/)).toBeInTheDocument();
    expect(within(card).getByText(/Gabarito e resolução ficam ocultos/)).toBeInTheDocument();
    expect(within(card).queryByText(/^Gabarito: /)).not.toBeInTheDocument();
    expect(within(card).queryByText('Gabarito')).not.toBeInTheDocument();
    expect(within(card).queryByText('Resolução')).not.toBeInTheDocument();
    expect(within(card).getByText(/P10 — Crase · Crase antes de palavra feminina · página 2/)).toBeInTheDocument();
  });

  it('pendente mostra a foto da página de origem: é a prova com a marcação, não o gabarito', async () => {
    api();
    render(<ExamQuestionCard question={view(examQuestion(1))} onAccessLost={lost} />);
    expect(await screen.findByRole('img', { name: 'Foto da página 2 da prova' })).toBeInTheDocument();
    expect(screen.getByText('Página 2')).toBeInTheDocument();
    expect(screen.queryByText(/^Gabarito: /)).not.toBeInTheDocument();
    cleanup();
    api();
    render(<ExamQuestionCard question={view(examQuestion(4))} onAccessLost={lost} />);
    expect(screen.getByText(noSourceWarning)).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('dupla marcação pendente diz se a letra certa estava entre as marcadas, sem revelar a letra', () => {
    api();
    render(<ExamQuestionCard question={view(examQuestion(3))} onAccessLost={lost} />);
    expect(
      screen.getByText(/você marcou A e B: a dupla marcação anulou .* A letra certa estava entre as marcadas\./),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Sua marcação')).toHaveLength(2);
    expect(screen.queryByText('Gabarito')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Gabarito: /)).not.toBeInTheDocument();
    expect(screen.getByText(/Gabarito e resolução ficam ocultos/)).toBeInTheDocument();
    cleanup();
    render(<ExamQuestionCard question={view(examQuestion(3, { markedIncludesKey: false }))} onAccessLost={lost} />);
    expect(screen.getByText(/A letra certa não estava entre as marcadas\./)).toBeInTheDocument();
    cleanup();
    render(<ExamQuestionCard question={view(examQuestion(1))} onAccessLost={lost} />);
    expect(screen.queryByText(/letra certa/)).not.toBeInTheDocument();
  });

  it('resolvida mostra gabarito, selo, resolução e se a letra certa estava entre as marcadas', async () => {
    api();
    render(<ExamQuestionCard question={view(resolvedQuestion(3))} onAccessLost={lost} />);
    expect(screen.getByText('Gabarito: letra B.')).toBeInTheDocument();
    expect(screen.getByText(/A letra certa estava entre as marcadas\./)).toBeInTheDocument();
    expect(screen.getByText('Gabarito não oficial: confira com o gabarito da banca')).toBeInTheDocument();
    expect(screen.getByText(/as barras sobem de segunda para terça/)).toBeInTheDocument();
    expect(screen.getByText(/1 nova tentativa em Refazer erradas/)).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: imageDescription })).toBeInTheDocument();
    cleanup();
    render(
      <ExamQuestionCard
        question={view(resolvedQuestion(3, { answer: { letter: 'C', voided: false }, markedIncludesKey: false }))}
        onAccessLost={lost}
      />,
    );
    expect(screen.getByText(/A letra certa não estava entre as marcadas\./)).toBeInTheDocument();
  });

  it('fora do caderno: correta e anulada pela banca mostram o gabarito desde o início', () => {
    api();
    render(<ExamQuestionCard question={view(examQuestion(2))} onAccessLost={lost} />);
    expect(screen.getByText('Gabarito: letra B.')).toBeInTheDocument();
    expect(screen.getByText('A prova importada não trouxe resolução para esta questão.')).toBeInTheDocument();
    cleanup();
    render(<ExamQuestionCard question={view(examQuestion(5))} onAccessLost={lost} />);
    expect(screen.getByText('Gabarito: questão anulada pela banca.')).toBeInTheDocument();
    expect(screen.getByText('Anulada pela banca')).toBeInTheDocument();
  });
});

describe('ExamQuestionList', () => {
  it('lista as questões, com foco no título, e aplica cada filtro na URL desde a primeira página', async () => {
    const { lists } = api();
    const onExamChange = vi.fn();
    render(<ExamQuestionList onExamChange={onExamChange} onAccessLost={lost} />);
    expect(screen.getByRole('heading', { name: 'Questões de provas' })).toHaveFocus();
    expect(await screen.findByRole('heading', { name: '5 questões encontradas · página 1 de 1' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(5);
    await waitFor(() => expect(screen.getByLabelText('Disciplina')).toBeEnabled());

    fireEvent.change(screen.getByLabelText('Disciplina'), { target: { value: 'matematica' } });
    fireEvent.change(screen.getByLabelText('Assunto da prova'), { target: { value: 'graficos' } });
    fireEvent.change(screen.getByLabelText('Assunto do app'), { target: { value: 'M07' } });
    fireEvent.change(screen.getByLabelText('Resultado na prova'), { target: { value: 'ANNULLED_MULTIPLE_MARK' } });
    fireEvent.change(screen.getByLabelText('Caderno de erros'), { target: { value: 'PENDING' } });
    await waitFor(() =>
      expect(Object.fromEntries(lists().at(-1)!.url.searchParams)).toEqual({
        disciplineKey: 'matematica',
        subjectKey: 'graficos',
        topicId: 'M07',
        outcome: 'ANNULLED_MULTIPLE_MARK',
        notebook: 'PENDING',
      }),
    );
    // Cada troca de filtro cancela a consulta anterior.
    expect(lists().map(({ signal }) => signal?.aborted)).toEqual([false, true, true, true, true, false]);
    // Assuntos da disciplina escolhida; a troca de disciplina limpa um assunto de outra.
    expect(
      within(screen.getByLabelText('Assunto da prova'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Todos os assuntos', 'Leitura de gráficos', 'Porcentagem']);
    fireEvent.change(screen.getByLabelText('Disciplina'), { target: { value: 'portugues' } });
    expect(screen.getByLabelText('Assunto da prova')).toHaveValue('');

    fireEvent.change(screen.getByLabelText('Prova'), { target: { value: examId } });
    expect(onExamChange).toHaveBeenCalledWith(examId);
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect([...lists().at(-1)!.url.searchParams]).toEqual([]));
  });

  it('usa a prova do endereço como filtro, inclusive quando ela não está na lista', async () => {
    const other = '70000000-0000-4000-8000-000000000009';
    const { lists } = api((url) =>
      url.pathname.endsWith('/me/exam-questions') ? jsonResponse(questionPage([])) : undefined,
    );
    const onExamChange = vi.fn();
    render(<ExamQuestionList examId={other} onExamChange={onExamChange} onAccessLost={lost} />);
    expect(await screen.findByRole('heading', { name: 'Nenhuma questão com estes filtros.' })).toBeInTheDocument();
    expect(lists()[0].url.searchParams.get('examId')).toBe(other);
    await waitFor(() => expect(screen.getByLabelText('Prova')).toHaveValue(other));
    expect(screen.getByRole('option', { name: 'Prova indicada no endereço' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(onExamChange).toHaveBeenCalledWith(undefined);
  });

  it('pagina de 20 em 20, leva o foco ao resultado e volta à primeira página ao filtrar', async () => {
    const items = (page: number) =>
      Array.from({ length: page < 2 ? 20 : 5 }, (_, i) =>
        examQuestion(2, { id: questionId(100 + page * 20 + i), number: page * 20 + i + 1 }),
      );
    const { lists } = api((url) => {
      if (!url.pathname.endsWith('/me/exam-questions')) return undefined;
      const page = Number(url.searchParams.get('page') ?? 0);
      return jsonResponse(questionPage(items(page), page, 20, 45));
    });
    render(<ExamQuestionList onExamChange={vi.fn()} onAccessLost={lost} />);
    expect(await screen.findByRole('heading', { name: '45 questões encontradas · página 1 de 3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    expect(await screen.findByRole('heading', { name: '45 questões encontradas · página 2 de 3' })).toHaveFocus();
    expect(lists().at(-1)!.url.searchParams.get('page')).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }));
    expect(await screen.findByRole('heading', { name: '45 questões encontradas · página 3 de 3' })).toHaveFocus();
    expect(screen.getAllByRole('article')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Resultado na prova'), { target: { value: 'CORRECT' } });
    await screen.findByRole('heading', { name: '45 questões encontradas · página 1 de 3' });
    expect(lists().at(-1)!.url.searchParams.get('page')).toBeNull();
  });

  it('erro da lista explica e tenta de novo; perda de acesso não mostra nada', async () => {
    let status = 400;
    api((url) =>
      url.pathname.endsWith('/me/exam-questions') && status !== 200
        ? jsonResponse({ error: 'INVALID_REQUEST' }, status)
        : undefined,
    );
    render(<ExamQuestionList onExamChange={vi.fn()} onAccessLost={lost} />);
    expect(await screen.findByText(/recusou os filtros ou a página pedida/)).toBeInTheDocument();
    status = 200;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { name: '5 questões encontradas · página 1 de 1' })).toBeInTheDocument();

    status = 401;
    cleanup();
    const onLost = vi.fn(() => true);
    render(<ExamQuestionList onExamChange={vi.fn()} onAccessLost={onLost} />);
    await waitFor(() => expect(onLost).toHaveBeenCalledWith(expect.anything(), 'questions'));
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opções indisponíveis não impedem a lista', async () => {
    api((url) => (url.pathname.endsWith('/me/exam-diagnosis') ? jsonResponse({ error: 'X' }, 503) : undefined));
    render(<ExamQuestionList onExamChange={vi.fn()} onAccessLost={lost} />);
    expect(await screen.findByText(/As opções de prova, disciplina e assunto ficam indisponíveis/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '5 questões encontradas · página 1 de 1' })).toBeInTheDocument();
    expect(screen.getByLabelText('Disciplina')).toBeDisabled();
    expect(screen.getByLabelText('Resultado na prova')).toBeEnabled();
  });
});
