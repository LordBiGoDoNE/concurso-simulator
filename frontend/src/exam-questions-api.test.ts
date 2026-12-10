import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  examAccessLost,
  ExamApiError,
  examErrorMessage,
  examRetryResendable,
  listExamQuestions,
  readExamDiagnosisOverview,
  readExamImage,
  readExamQuestion,
  retryExamQuestion,
  validateDiagnosisOverview,
} from './exam-diagnosis-api';
import {
  examId,
  examOverview,
  examQuestion,
  examQuestions,
  imageContent,
  imageSha,
  jsonResponse,
  photo,
  questionId,
  questionPage,
  resolvedQuestion,
  retryOutcome,
} from '../test/exam-fixtures';

// exam-diagnosis 9.3: cliente das questões de provas, imagens, novas tentativas e consolidado (dados sintéticos).
const signal = () => new AbortController().signal;
const csrf = () => jsonResponse({ token: 'csrf-test', headerName: 'X-CSRF-TOKEN' });
const operation = '72000000-0000-4000-8000-000000000001';
afterEach(() => vi.unstubAllGlobals());
function stub(...responses: Response[]) {
  const fetchMock = vi.fn();
  responses.forEach((r) => fetchMock.mockResolvedValueOnce(r));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const all = () => Object.values(examQuestions());
const invalid = 'Contrato de provas inválido';

describe('lista de questões', () => {
  it('monta a URL só com os filtros informados e valida a página', async () => {
    const pending = [examQuestion(1), examQuestion(3), examQuestion(4)];
    const fetchMock = stub(jsonResponse(questionPage(pending, 1, 3, 6)));
    const page = await listExamQuestions(
      {
        examId: examId.toUpperCase(),
        disciplineKey: 'portugues',
        subjectKey: 'crase',
        topicId: 'P10',
        outcome: 'WRONG',
        notebook: 'PENDING',
        page: 1,
        size: 3,
      },
      signal(),
    ).catch((e: unknown) => e);
    // A página não combina com os filtros (gráficos e lei orgânica): nada vai para a tela.
    expect(page).toMatchObject({ message: invalid });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe('/api/v1/me/exam-questions');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      examId,
      disciplineKey: 'portugues',
      subjectKey: 'crase',
      topicId: 'P10',
      outcome: 'WRONG',
      notebook: 'PENDING',
      page: '1',
      size: '3',
    });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include', cache: 'no-store' });

    stub(jsonResponse(questionPage(all())));
    await expect(listExamQuestions({}, signal())).resolves.toEqual(questionPage(all()));
  });

  it('sem filtros, não manda parâmetros; página e tamanho padrão ficam de fora', async () => {
    const fetchMock = stub(jsonResponse(questionPage([])));
    await listExamQuestions({ page: 0, size: 20 }, signal());
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/v1\/me\/exam-questions$/);
  });

  it.each([
    [{ examId: '../admin' }],
    [{ subjectKey: 'Crase' }],
    [{ disciplineKey: '' as unknown as undefined, subjectKey: 'a b' }],
    [{ topicId: 'P99' }],
    [{ outcome: 'ERRADA' }],
    [{ notebook: 'DONE' }],
    [{ page: -1 }],
    [{ size: 51 }],
    [{ size: 0 }],
  ])('recusa filtro fora do contrato antes de chamar o servidor (%j)', (filters) => {
    const fetchMock = stub();
    expect(() => listExamQuestions(filters as never, signal())).toThrow(invalid);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['gabarito em pendente', { ...examQuestion(1), answer: { letter: 'A', voided: false } }],
    ['resolução em pendente', { ...examQuestion(1), resolution: 'Resolução.' }],
    ['resolvida sem gabarito', { ...resolvedQuestion(1), answer: null }],
    ['resolvida sem tentativa', { ...resolvedQuestion(1), retryCount: 0 }],
    ['correta no caderno', { ...examQuestion(2), notebook: 'PENDING', answer: null }],
    ['correta com marcação diferente do gabarito', { ...examQuestion(2), marked: ['A'] }],
    ['errada com a letra do gabarito', { ...resolvedQuestion(1), marked: ['A'] }],
    ['branco com marcação', { ...examQuestion(4), marked: ['A'] }],
    ['dupla marcação com uma letra', { ...examQuestion(3), marked: ['A'] }],
    ['dupla marcação sem markedIncludesKey', { ...examQuestion(3), markedIncludesKey: null }],
    ['markedIncludesKey fora da dupla marcação', { ...examQuestion(1), markedIncludesKey: false }],
    ['markedIncludesKey ausente', (({ markedIncludesKey: _, ...q }) => q)(examQuestion(1))],
    [
      'markedIncludesKey incoerente com o gabarito revelado',
      { ...resolvedQuestion(3), answer: { letter: 'C', voided: false } },
    ],
    ['anulada pela banca com letra', { ...examQuestion(5), answer: { letter: 'C', voided: true } }],
    ['marcação fora das alternativas', { ...examQuestion(1), marked: ['F'] }],
    [
      'letras repetidas',
      { ...examQuestion(1), alternatives: (examQuestion(1).alternatives as any[]).map((a) => ({ ...a, letter: 'A' })) },
    ],
    ['enunciado em bloco com imagens (formato antigo)', { ...examQuestion(1), statement: { text: 'x', images: [] } }],
    ['enunciado vazio', { ...examQuestion(1), statement: '  ' }],
    [
      'alternativa vazia',
      {
        ...examQuestion(1),
        alternatives: [
          { letter: 'A', text: ' ' },
          { letter: 'B', text: 'B' },
        ],
      },
    ],
    [
      'alternativa com imagens',
      {
        ...examQuestion(1),
        alternatives: [
          { letter: 'A', text: 'A', images: [] },
          { letter: 'B', text: 'B' },
        ],
      },
    ],
    ['foto sem descrição', { ...examQuestion(3), photos: [{ page: 3, sha256: imageSha, description: ' ' }] }],
    [
      'foto fora das páginas de origem',
      { ...examQuestion(1), photos: [{ page: 3, sha256: imageSha, description: 'Foto' }] },
    ],
    ['duas fotos da mesma página', { ...examQuestion(3), photos: [photo(3), { ...photo(3), sha256: 'c'.repeat(64) }] }],
    ['fotos fora de ordem', { ...examQuestion(3), photos: [{ ...photo(4), sha256: 'c'.repeat(64) }, photo(3)] }],
    ['mesma foto em duas páginas', { ...examQuestion(3), photos: [photo(3), { ...photo(4), sha256: imageSha }] }],
    ['páginas de origem fora de ordem', { ...examQuestion(3), sourcePages: [4, 3] }],
    ['páginas de origem que não começam em page', { ...examQuestion(3), sourcePages: [2, 3] }],
    ['páginas de origem sem page', { ...examQuestion(4), page: null }],
    ['fotos ausentes', (({ photos: _, ...q }) => q)(examQuestion(1))],
    ['sourcePages ausente', (({ sourcePages: _, ...q }) => q)(examQuestion(1))],
    ['campo extra', { ...examQuestion(1), correctLetter: 'A' }],
    [
      'assunto canônico desconhecido',
      { ...examQuestion(1), subject: { key: 'crase', name: 'Crase', canonicalTopicId: 'P99' } },
    ],
  ])('recusa questão com %s', async (_name, item) => {
    stub(jsonResponse(questionPage([item])));
    await expect(listExamQuestions({}, signal())).rejects.toThrow(invalid);
  });

  it('recusa página incoerente com o total, o tamanho ou com itens repetidos', async () => {
    for (const body of [
      questionPage([examQuestion(1)], 0, 20, 2),
      questionPage([examQuestion(1), examQuestion(1)], 0, 20, 2),
      questionPage([examQuestion(1)], 1, 20, 21),
      { ...questionPage([]), extra: true },
    ]) {
      stub(jsonResponse(body));
      await expect(listExamQuestions({}, signal())).rejects.toThrow(invalid);
    }
    stub(jsonResponse(questionPage([examQuestion(1)], 1, 20, 21)));
    await expect(listExamQuestions({ page: 1 }, signal())).resolves.toMatchObject({ total: 21 });
    stub(jsonResponse(questionPage([], 3, 20, 21)));
    await expect(listExamQuestions({ page: 3 }, signal())).resolves.toMatchObject({ items: [] });
  });

  it('400 dos filtros vira mensagem para limpar os filtros', async () => {
    stub(jsonResponse({ error: 'INVALID_REQUEST' }, 400));
    const error = await listExamQuestions({}, signal()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ExamApiError);
    expect(examErrorMessage(error, 'questions')).toMatch(/Limpe os filtros/);
    expect(examAccessLost(error)).toBe(false);
  });
});

describe('questão e imagem', () => {
  it('lê a questão pedida e recusa outra', async () => {
    const fetchMock = stub(jsonResponse(resolvedQuestion(1)));
    await expect(readExamQuestion(questionId(1), signal())).resolves.toEqual(resolvedQuestion(1));
    expect(String(fetchMock.mock.calls[0][0])).toMatch(`/api/v1/me/exam-questions/${questionId(1)}`);
    stub(jsonResponse(examQuestion(2)));
    await expect(readExamQuestion(questionId(1), signal())).rejects.toThrow(invalid);
    expect(() => readExamQuestion('1', signal())).toThrow(invalid);
  });

  it('404 da questão perde o acesso com mensagem de questão', async () => {
    stub(jsonResponse({ error: 'NOT_FOUND' }, 404));
    const error = await readExamQuestion(questionId(1), signal()).catch((e: unknown) => e);
    expect(examAccessLost(error)).toBe(true);
    expect(examErrorMessage(error, 'question')).toMatch(/Questão não encontrada nesta conta/);
  });

  it('lê a imagem em Base64 e confere SHA-256, tipo e tamanho', async () => {
    const fetchMock = stub(jsonResponse(imageContent()));
    await expect(readExamImage(questionId(3), imageSha, signal())).resolves.toEqual(imageContent());
    expect(String(fetchMock.mock.calls[0][0])).toMatch(`/exam-questions/${questionId(3)}/images/${imageSha}`);
    for (const body of [
      imageContent({ sha256: 'a'.repeat(64) }),
      imageContent({ mediaType: 'image/svg+xml' }),
      imageContent({ base64: 'abc' }),
      imageContent({ base64: '' }),
      imageContent({ base64: 'A'.repeat(1398108) }),
      imageContent({ description: '' }),
    ]) {
      stub(jsonResponse(body));
      await expect(readExamImage(questionId(3), imageSha, signal())).rejects.toThrow(invalid);
    }
    expect(() => readExamImage(questionId(3), 'ABC', signal())).toThrow(invalid);
  });
});

describe('nova tentativa', () => {
  it('envia operationId e letra com CSRF e distingue registro (201) de replay (200)', async () => {
    const fetchMock = stub(csrf(), jsonResponse(retryOutcome(1, 'A', operation), 201));
    await expect(retryExamQuestion(questionId(1), operation, 'A', signal())).resolves.toEqual(
      retryOutcome(1, 'A', operation),
    );
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toMatch(`/api/v1/me/exam-questions/${questionId(1)}/retries`);
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'X-CSRF-TOKEN': 'csrf-test', 'Content-Type': 'application/json' },
    });
    expect(JSON.parse(init.body as string)).toEqual({ operationId: operation, chosenLetter: 'A' });

    stub(csrf(), jsonResponse(retryOutcome(1, 'C', operation, true), 200));
    await expect(retryExamQuestion(questionId(1), operation, 'C', signal())).resolves.toMatchObject({
      replayed: true,
      correct: false,
      correctLetter: 'A',
      notebook: 'PENDING',
    });
  });

  it.each([
    ['status que não combina com replayed', retryOutcome(1, 'A', operation, true), 201],
    ['outra operação', retryOutcome(1, 'A', '72000000-0000-4000-8000-000000000009'), 201],
    ['outra letra', retryOutcome(1, 'B', operation), 201],
    ['outra questão', { ...retryOutcome(1, 'A', operation), questionId: questionId(3) }, 201],
    ['acerto que continua pendente', { ...retryOutcome(1, 'A', operation), notebook: 'PENDING' }, 201],
    ['correct incoerente', { ...retryOutcome(1, 'A', operation), correct: false }, 201],
  ])('recusa correção com %s', async (_name, body, status) => {
    stub(csrf(), jsonResponse(body, status));
    const error = await retryExamQuestion(questionId(1), operation, 'A', signal()).catch((e: unknown) => e);
    expect(error).toMatchObject({ message: invalid });
    // A resposta pode ter sido gravada: reenviar a mesma operação é seguro.
    expect(examRetryResendable(error)).toBe(true);
    expect(examErrorMessage(error, 'retry')).toMatch(/Reenvie a mesma resposta/);
  });

  it('não envia letra ou operação fora do formato', () => {
    const fetchMock = stub();
    expect(() => retryExamQuestion(questionId(1), 'x', 'A', signal())).toThrow(invalid);
    expect(() => retryExamQuestion(questionId(1), operation, 'a', signal())).toThrow(invalid);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [409, { error: 'QUESTION_VOIDED' }, /banca anulou esta questão/, false],
    [409, { error: 'CONFLICT' }, /já tinha sido usada com outra resposta/, false],
    [400, { error: 'INVALID_REQUEST' }, /letra não está entre as alternativas/, false],
    [415, { error: 'UNSUPPORTED_MEDIA_TYPE' }, /tipo do envio da resposta/, false],
    [429, { error: 'TOO_MANY_REQUESTS' }, /Reenvie a mesma resposta em 1 segundo/, true],
    [503, { error: 'UNAVAILABLE' }, /Reenvie a mesma resposta: ela não conta duas vezes/, true],
  ])('traduz %s %j e indica se dá para reenviar', async (status, body, message, resendable) => {
    stub(csrf(), jsonResponse(body, status));
    const error = await retryExamQuestion(questionId(1), operation, 'A', signal()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ExamApiError);
    expect(examErrorMessage(error, 'retry')).toMatch(message);
    expect(examRetryResendable(error)).toBe(resendable);
    expect(examAccessLost(error)).toBe(false);
  });

  it('falha de rede permite reenviar a mesma resposta', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const error = await retryExamQuestion(questionId(1), operation, 'A', signal()).catch((e: unknown) => e);
    expect(examRetryResendable(error)).toBe(true);
    expect(examErrorMessage(error, 'retry')).toMatch(/correção volta sem contar duas vezes/);
  });
});

describe('diagnóstico consolidado', () => {
  it('lê o consolidado e confere o caderno contra o diagnóstico', async () => {
    const fetchMock = stub(jsonResponse(examOverview()));
    await expect(readExamDiagnosisOverview(signal())).resolves.toEqual(examOverview());
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/v1\/me\/exam-diagnosis$/);
  });

  it('recusa caderno que não fecha com o diagnóstico', () => {
    const wrongPending = examOverview();
    wrongPending.notebook.pending = 2;
    const wrongResolved = examOverview();
    wrongResolved.notebook.resolved = 1;
    const wrongOrder = examOverview();
    wrongOrder.notebook.subjects.reverse();
    const missing = examOverview();
    missing.notebook.subjects.pop();
    const withoutErrors = examOverview();
    withoutErrors.notebook.subjects.push({ key: 'porcentagem', pending: 0, resolved: 0 });
    for (const body of [wrongPending, wrongResolved, wrongOrder, missing, withoutErrors])
      expect(() => validateDiagnosisOverview(body)).toThrow(invalid);
  });

  it('aceita o progresso do caderno depois de resolver uma pendente', () => {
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
    expect(validateDiagnosisOverview(overview)).toEqual(overview);
  });
});
