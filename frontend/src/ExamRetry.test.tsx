import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ExamRetry from './ExamRetry';
import {
  examId,
  examOverview,
  examQuestion,
  examSummary,
  imageContentFor,
  jsonResponse,
  questionId,
  questionPage,
  retryOutcome,
} from '../test/exam-fixtures';

// exam-diagnosis 9.2/9.3 e 12.x: Refazer erradas com correção do servidor, gabarito e foto da página só depois da
// resposta e operationId estável no reenvio (dados sintéticos).
const operations = Array.from({ length: 6 }, (_, i) => `72000000-0000-4000-8000-00000000000${i + 1}`);
beforeEach(() => {
  let n = 0;
  vi.spyOn(crypto, 'randomUUID').mockImplementation(
    () => operations[n++] as `${string}-${string}-${string}-${string}-${string}`,
  );
  Object.assign(URL, { createObjectURL: () => 'blob:teste/1', revokeObjectURL: () => undefined });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Retry = { question: string; operationId: string; chosenLetter: string };
type Handler = (url: URL, init: RequestInit, retry?: Retry) => Response | Promise<Response> | undefined;
const pending = () => [examQuestion(1), examQuestion(3), examQuestion(4)];
function api(handler: Handler = () => undefined) {
  const retries: Retry[] = [];
  const fetchMock = vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    let retry: Retry | undefined;
    if (url.pathname.endsWith('/retries')) {
      const body = JSON.parse(init.body as string) as Omit<Retry, 'question'>;
      retry = { question: url.pathname.split('/')[5], ...body };
      retries.push(retry);
    }
    const custom = await handler(url, init, retry);
    if (custom) return custom;
    if (url.pathname.endsWith('/csrf')) return jsonResponse({ token: 'csrf-test', headerName: 'X-CSRF-TOKEN' });
    if (url.pathname.endsWith('/me/taken-exams')) return jsonResponse({ exams: [examSummary()] });
    if (url.pathname.endsWith('/me/exam-diagnosis')) return jsonResponse(examOverview());
    if (url.pathname.includes('/images/')) return jsonResponse(imageContentFor(url));
    if (url.pathname.endsWith('/me/exam-questions')) return jsonResponse(questionPage(pending(), 0, 50, 3));
    if (retry) {
      const number = [1, 3, 4].find((n) => questionId(n) === retry.question)!;
      return jsonResponse(retryOutcome(number, retry.chosenLetter, retry.operationId), 201);
    }
    throw new Error('unexpected request ' + input);
  });
  vi.stubGlobal('fetch', fetchMock);
  const lists = () =>
    fetchMock.mock.calls.map(([input]) => new URL(input)).filter((url) => url.pathname.endsWith('/me/exam-questions'));
  return { fetchMock, retries, lists };
}
const lost = () => false;
const choose = (letter: string) =>
  fireEvent.click(
    within(screen.getByRole('group', { name: 'Escolha uma alternativa' })).getByRole('radio', {
      name: new RegExp(`^${letter}\\. `),
    }),
  );
const answer = () => fireEvent.click(screen.getByRole('button', { name: 'Responder' }));

describe('Refazer erradas', () => {
  it('percorre as pendentes e só mostra gabarito e resolução depois da resposta', async () => {
    const { retries, lists, fetchMock } = api();
    render(<ExamRetry onExamChange={vi.fn()} onAccessLost={lost} />);
    expect(screen.getByRole('heading', { name: 'Refazer erradas' })).toHaveFocus();
    expect(
      await screen.findByRole('heading', { name: 'Questão 1 · Prova objetiva sintética de exemplo' }),
    ).toBeInTheDocument();
    expect(Object.fromEntries(lists()[0].searchParams)).toEqual({ notebook: 'PENDING', size: '50' });
    expect(screen.getByText('Questão 1 de 3 nesta rodada')).toBeInTheDocument();
    expect(screen.getByText('Na prova, você marcou B.')).toBeInTheDocument();
    expect(await screen.findByText(/3/, { selector: 'strong' })).toBeInTheDocument();
    // Antes de responder: nada de gabarito, resolução, letra correta nem foto da página (ela traz a marcação original).
    expect(
      screen.getByText(/O gabarito, a resolução e a foto da página da prova .* aparecem depois que você responder\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/resposta correta/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Resolução/)).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText('Página 2')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/images/'))).toBe(false);
    expect(screen.getByRole('button', { name: 'Responder' })).toBeDisabled();

    choose('A');
    answer();
    expect(await screen.findByRole('heading', { name: 'Você acertou!' })).toHaveFocus();
    expect(retries).toEqual([{ question: questionId(1), operationId: operations[0], chosenLetter: 'A' }]);
    expect(screen.getByText(/A resposta correta é a letra A\. A questão saiu das pendentes/)).toBeInTheDocument();
    expect(screen.getByText(/há crase em “à diretora”/)).toBeInTheDocument();
    expect(screen.getByText('Resposta correta')).toBeInTheDocument();
    expect(screen.getByText('Gabarito não oficial: confira com o gabarito da banca')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Escolha uma alternativa' })).toBeDisabled();
    // Depois da resposta: a foto da página de origem, com a marcação original.
    expect(await screen.findByRole('img', { name: 'Foto da página 2 da prova' })).toBeInTheDocument();
    expect(screen.getByText('Página 2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Próxima questão' }));
    expect(screen.getByRole('heading', { name: 'Questão 3 · Prova objetiva sintética de exemplo' })).toHaveFocus();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText(/você marcou A e B: a dupla marcação/)).toBeInTheDocument();
    expect(screen.queryByText('Você acertou!')).not.toBeInTheDocument();
    choose('C');
    answer();
    expect(await screen.findByRole('heading', { name: 'Ainda não foi desta vez.' })).toBeInTheDocument();
    expect(
      screen.getByText(/Você respondeu C; a resposta correta é a letra B\. A questão continua pendente/),
    ).toBeInTheDocument();
    // Nova tentativa: novo operationId.
    expect(retries[1]).toEqual({ question: questionId(3), operationId: operations[1], chosenLetter: 'C' });
    // Questão em duas páginas: foto da página 3 e aviso da página 4 sem foto.
    expect(await screen.findByRole('img', { name: 'Foto da página 3 da prova' })).toBeInTheDocument();
    expect(screen.getByText('Sem foto da página 4.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Próxima questão' }));
    // Questão 4 sem foto: depois de responder, o aviso de sem fonte.
    choose('B');
    answer();
    expect(await screen.findByRole('heading', { name: 'Você acertou!' })).toBeInTheDocument();
    expect(screen.getByText('Sem foto da página de origem: confira a transcrição com a prova.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver o resumo da rodada' }));
    expect(screen.getByRole('heading', { name: 'Rodada concluída' })).toHaveFocus();
    expect(screen.getByText('2 acertos, 1 erro e 0 questões puladas em 3 questões.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar com as próximas pendentes' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Começar nova rodada' }));
    expect(
      await screen.findByRole('heading', { name: 'Questão 1 · Prova objetiva sintética de exemplo' }),
    ).toHaveFocus();
  });

  it('reenvia a mesma resposta com o mesmo operationId depois de falha de rede, 429 e 5xx', async () => {
    const failures: (() => Response)[] = [
      () => {
        throw new TypeError('offline');
      },
      () => jsonResponse({ error: 'TOO_MANY_REQUESTS' }, 429, { 'Retry-After': '2' }),
      () => jsonResponse({ error: 'UNAVAILABLE' }, 503),
    ];
    const { retries } = api((_url, _init, retry) => {
      if (!retry) return undefined;
      const next = failures.shift();
      if (next) return next();
      return jsonResponse(retryOutcome(1, retry.chosenLetter, retry.operationId, true), 200);
    });
    render(<ExamRetry onExamChange={vi.fn()} onAccessLost={lost} />);
    await screen.findByRole('heading', { name: 'Questão 1 · Prova objetiva sintética de exemplo' });
    choose('C');
    answer();
    expect(await screen.findByText(/Não foi possível confirmar a resposta/)).toHaveFocus();
    // A letra fica travada até a correção chegar: mudar a escolha seria outra operação.
    expect(screen.getByRole('group', { name: 'Escolha uma alternativa' })).toBeDisabled();
    expect(screen.queryByText(/resposta correta/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar a mesma resposta (C)' }));
    expect(await screen.findByText(/Reenvie a mesma resposta em 2 segundos/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar a mesma resposta (C)' }));
    expect(await screen.findByText(/Serviço indisponível agora\. Reenvie a mesma resposta/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar a mesma resposta (C)' }));
    expect(await screen.findByRole('heading', { name: 'Ainda não foi desta vez.' })).toBeInTheDocument();
    expect(screen.getByText('Esta resposta já tinha sido registrada; esta é a correção original.')).toBeInTheDocument();
    expect(retries.map((r) => [r.operationId, r.chosenLetter])).toEqual(Array(4).fill([operations[0], 'C']));
  });

  it('409 CONFLICT libera nova resposta com novo operationId; QUESTION_VOIDED segue para a próxima', async () => {
    let conflict = true;
    const { retries } = api((_url, _init, retry) => {
      if (retry?.question === questionId(1) && conflict) {
        conflict = false;
        return jsonResponse({ error: 'CONFLICT' }, 409);
      }
      if (retry?.question === questionId(3)) return jsonResponse({ error: 'QUESTION_VOIDED' }, 409);
      return undefined;
    });
    render(<ExamRetry onExamChange={vi.fn()} onAccessLost={lost} />);
    await screen.findByRole('heading', { name: 'Questão 1 · Prova objetiva sintética de exemplo' });
    choose('B');
    answer();
    expect(await screen.findByText(/já tinha sido usada com outra resposta/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reenviar/ })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Escolha uma alternativa' })).toBeEnabled();
    choose('A');
    answer();
    await screen.findByRole('heading', { name: 'Você acertou!' });
    expect(retries.map((r) => [r.operationId, r.chosenLetter])).toEqual([
      [operations[0], 'B'],
      [operations[1], 'A'],
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Próxima questão' }));
    choose('B');
    answer();
    expect(await screen.findByText(/A banca anulou esta questão/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Responder' })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Escolha uma alternativa' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima questão' }));
    expect(screen.getByRole('heading', { name: 'Questão 4 · Prova objetiva sintética de exemplo' })).toHaveFocus();
  });

  it('401 na resposta sai pela perda de acesso, sem mensagem local', async () => {
    api((_url, _init, retry) => (retry ? jsonResponse({ error: 'UNAUTHENTICATED' }, 401) : undefined));
    const onLost = vi.fn(() => true);
    render(<ExamRetry onExamChange={vi.fn()} onAccessLost={onLost} />);
    await screen.findByRole('heading', { name: 'Questão 1 · Prova objetiva sintética de exemplo' });
    choose('A');
    answer();
    await waitFor(() => expect(onLost).toHaveBeenCalledWith(expect.anything(), 'retry'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('filtra por prova e assunto e avisa quando não há pendentes', async () => {
    const { lists } = api((url) =>
      url.pathname.endsWith('/me/exam-questions') && url.searchParams.get('subjectKey') === 'crase'
        ? jsonResponse(questionPage([], 0, 50, 0))
        : undefined,
    );
    const onExamChange = vi.fn();
    render(<ExamRetry examId={examId} onExamChange={onExamChange} onAccessLost={lost} />);
    await screen.findByRole('heading', { name: 'Questão 1 · Prova objetiva sintética de exemplo' });
    expect(lists()[0].searchParams.get('examId')).toBe(examId);
    await waitFor(() => expect(screen.getByLabelText('Assunto da prova')).toBeEnabled());
    expect(
      within(screen.getByLabelText('Assunto da prova'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      'Todos os assuntos',
      'Crase (1 pendente)',
      'Leitura de gráficos (1 pendente)',
      'Lei Orgânica do Município (1 pendente)',
    ]);
    fireEvent.change(screen.getByLabelText('Assunto da prova'), { target: { value: 'crase' } });
    expect(
      await screen.findByRole('heading', { name: 'Nenhuma questão pendente com estes filtros.' }),
    ).toBeInTheDocument();
    expect(Object.fromEntries(lists().at(-1)!.searchParams)).toEqual({
      examId,
      subjectKey: 'crase',
      notebook: 'PENDING',
      size: '50',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(onExamChange).toHaveBeenCalledWith(undefined);
  });

  it('sem pendentes na conta, explica que não há o que refazer', async () => {
    api((url) => (url.pathname.endsWith('/me/exam-questions') ? jsonResponse(questionPage([], 0, 50, 0)) : undefined));
    render(<ExamRetry onExamChange={vi.fn()} onAccessLost={lost} />);
    expect(
      await screen.findByRole('heading', { name: 'Nenhuma questão pendente no caderno de erros.' }),
    ).toBeInTheDocument();
  });

  it('continua com as próximas pendentes a partir das que seguem pendentes, sem repetir', async () => {
    const ids = Array.from({ length: 52 }, (_, i) => questionId(200 + i));
    const resolved = new Set<string>();
    const { lists } = api((url, _init, retry) => {
      if (retry) {
        if (retry.chosenLetter === 'A') resolved.add(retry.question);
        return jsonResponse(
          {
            ...retryOutcome(1, retry.chosenLetter, retry.operationId),
            questionId: retry.question,
          },
          201,
        );
      }
      if (!url.pathname.endsWith('/me/exam-questions')) return undefined;
      const open = ids.filter((id) => !resolved.has(id));
      const page = Number(url.searchParams.get('page') ?? 0);
      const items = open.slice(page * 50, page * 50 + 50).map((id, i) => examQuestion(1, { id, number: i + 1 }));
      return jsonResponse(questionPage(items, page, 50, open.length));
    });
    render(<ExamRetry onExamChange={vi.fn()} onAccessLost={lost} />);
    await screen.findByText('Questão 1 de 50 nesta rodada (há mais pendentes depois dela)');
    // Acerta as duas primeiras e pula as outras 48.
    for (let i = 0; i < 2; i++) {
      choose('A');
      answer();
      await screen.findByRole('heading', { name: 'Você acertou!' });
      fireEvent.click(screen.getByRole('button', { name: 'Próxima questão' }));
    }
    for (let i = 2; i < 50; i++) fireEvent.click(screen.getByRole('button', { name: 'Pular esta questão' }));
    expect(screen.getByText('2 acertos, 0 erros e 48 questões puladas em 50 questões.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar com as próximas pendentes' }));
    expect(await screen.findByText('Questão 51 de 52 nesta rodada')).toBeInTheDocument();
    // 48 continuam pendentes antes das novas: a busca começa na página 0 e descarta as já vistas.
    expect(lists().at(-1)!.searchParams.get('page')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pular esta questão' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pular esta questão' }));
    expect(screen.getByRole('heading', { name: 'Rodada concluída' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar com as próximas pendentes' })).not.toBeInTheDocument();
  });
});
