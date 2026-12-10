import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deleteTakenExam,
  examAccessLost,
  examPasswordChangeRequired,
  ExamApiError,
  examErrorMessage,
  examErrorRetryable,
  importTakenExam,
  listTakenExams,
  readTakenExam,
  validateDiagnosisMetrics,
} from './exam-diagnosis-api';
import { examDiagnosis, examId, examSummary, jsonResponse, packageText } from '../test/exam-fixtures';

const signal = () => new AbortController().signal;
const csrf = () => jsonResponse({ token: 'csrf-test', headerName: 'X-CSRF-TOKEN' });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function stub(...responses: Response[]) {
  const fetchMock = vi.fn();
  responses.forEach((r) => fetchMock.mockResolvedValueOnce(r));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('importação', () => {
  it('envia o texto do arquivo como está, com CSRF e JSON, e distingue criada de replay', async () => {
    const text = packageText();
    const fetchMock = stub(csrf(), jsonResponse({ exam: examSummary(), replayed: false }, 201));
    await expect(importTakenExam(text, signal())).resolves.toEqual({ exam: examSummary(), replayed: false });
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toMatch(/\/api\/v1\/me\/taken-exams$/);
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      body: text,
      headers: { 'X-CSRF-TOKEN': 'csrf-test', 'Content-Type': 'application/json' },
    });
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/v1\/csrf$/);

    stub(csrf(), jsonResponse({ exam: examSummary(), replayed: true }, 200));
    await expect(importTakenExam(text, signal())).resolves.toMatchObject({ replayed: true });
  });

  it('recusa resposta cujo status não combina com replayed', async () => {
    stub(csrf(), jsonResponse({ exam: examSummary(), replayed: true }, 201));
    await expect(importTakenExam(packageText(), signal())).rejects.toThrow('Contrato de provas inválido');
  });

  it.each([
    ['INVALID_PACKAGE', 400, { error: 'INVALID_PACKAGE', reason: 'OUTCOME_MISMATCH' }, /resultado declarado/],
    ['INVALID_PACKAGE', 400, { error: 'INVALID_PACKAGE', reason: 'MARKUP' }, /marcação \(HTML/],
    ['INVALID_PACKAGE', 400, { error: 'INVALID_PACKAGE', reason: 'INVALID_IMAGE' }, /imagem é inválida/],
    ['INVALID_PACKAGE', 400, { error: 'INVALID_PACKAGE', reason: 'MALFORMED_JSON' }, /JSON válido em UTF-8/],
    ['INVALID_PACKAGE', 400, { error: 'INVALID_PACKAGE', reason: 'UNEXPECTED_STRUCTURE' }, /estrutura do pacote/],
    ['INVALID_PACKAGE', 400, { error: 'INVALID_PACKAGE', reason: 'INVALID_CONTENT' }, /fora das regras/],
    ['INVALID_PACKAGE', 400, { error: 'INVALID_PACKAGE', reason: 'TOO_LARGE' }, /limites de tamanho/],
    ['EXAM_ALREADY_IMPORTED', 409, { error: 'EXAM_ALREADY_IMPORTED' }, /exclua a prova anterior/],
    ['EXAM_QUOTA_EXCEEDED', 409, { error: 'EXAM_QUOTA_EXCEEDED' }, /30 provas/],
    ['REQUEST_TOO_LARGE', 413, { error: 'REQUEST_TOO_LARGE' }, /12 MiB/],
    ['UNSUPPORTED_MEDIA_TYPE', 415, { error: 'UNSUPPORTED_MEDIA_TYPE' }, /JSON em UTF-8, sem compressão/],
    ['UNAUTHENTICATED', 401, { error: 'UNAUTHENTICATED' }, /Entre de novo/],
    ['PASSWORD_CHANGE_REQUIRED', 403, { error: 'PASSWORD_CHANGE_REQUIRED' }, /Troque a senha/],
    ['FORBIDDEN', 403, { error: 'FORBIDDEN' }, /proteção da sessão/],
    ['INTERNAL_ERROR', 500, { error: 'INTERNAL_ERROR' }, /não duplica/],
  ])('traduz %s (%s) para português', async (code, status, body, message) => {
    stub(csrf(), jsonResponse(body, status));
    const error = await importTakenExam(packageText(), signal()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ExamApiError);
    expect((error as ExamApiError).code).toBe(code);
    expect(examErrorMessage(error)).toMatch(message);
    expect(examErrorMessage(error)).not.toMatch(/undefined/);
  });

  it('lista as chaves em conflito do catálogo, só as que seguem o padrão', async () => {
    stub(
      csrf(),
      jsonResponse(
        { error: 'CATALOG_CONFLICT', conflicts: ['subject:concordancia', 'discipline:portugues', '<script>', 7] },
        409,
      ),
    );
    const error = (await importTakenExam(packageText(), signal()).catch((e: unknown) => e)) as ExamApiError;
    expect(error.conflicts).toEqual(['subject:concordancia', 'discipline:portugues']);
    expect(examErrorMessage(error)).toMatch(/assunto “concordancia”, disciplina “portugues”/);
    expect(examErrorRetryable(error)).toBe(false);
  });

  it('429 informa quando tentar de novo e permite reenviar', async () => {
    stub(csrf(), jsonResponse({ error: 'IMPORT_BUSY' }, 429, { 'Retry-After': '3' }));
    const error = (await importTakenExam(packageText(), signal()).catch((e: unknown) => e)) as ExamApiError;
    expect(error.retryAfter).toBe(3);
    expect(examErrorMessage(error)).toMatch(/em 3 segundos/);
    expect(examErrorRetryable(error)).toBe(true);
  });

  it('falha de rede pede reenvio do mesmo arquivo, sem prometer que nada foi gravado', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const error = await importTakenExam(packageText(), signal()).catch((e: unknown) => e);
    expect(examErrorRetryable(error)).toBe(true);
    expect(examErrorMessage(error)).toMatch(/Reenvie o mesmo arquivo/);
  });

  it('não envia o pacote quando o CSRF não vem no contrato', async () => {
    const fetchMock = stub(jsonResponse({ token: '', headerName: 'X-CSRF-TOKEN' }));
    await expect(importTakenExam(packageText(), signal())).rejects.toThrow('Contrato de provas inválido');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('lista, diagnóstico e exclusão', () => {
  it('lista provas validadas e recusa campo extra, contagem incoerente ou ids repetidos', async () => {
    stub(jsonResponse({ exams: [examSummary()] }));
    await expect(listTakenExams(signal())).resolves.toEqual([examSummary()]);
    for (const body of [
      { exams: [{ ...examSummary(), extra: 1 }] },
      { exams: [examSummary({ questionCount: 6 })] },
      { exams: [examSummary({ pending: 4 })] },
      { exams: [examSummary({ answerKeySource: 'OFICIAL' })] },
      { exams: [examSummary({ appliedOn: '2026-02-30' })] },
      { exams: [examSummary({ counts: { ...examSummary().counts, percentage: 30 } })] },
      { exams: [examSummary({ counts: { ...examSummary().counts, annulledIncludingKey: 2 } })] },
      { exams: [examSummary({ counts: { ...examSummary().counts, annulledIncludingKey: undefined } })] },
      { exams: [examSummary(), examSummary({ key: 'outra' })] },
      { exams: [], more: true },
    ]) {
      stub(jsonResponse(body));
      await expect(listTakenExams(signal())).rejects.toThrow('Contrato de provas inválido');
    }
  });

  it('lê o diagnóstico da prova pedida e confere somas e prioridade', async () => {
    const fetchMock = stub(jsonResponse(examDiagnosis()));
    await expect(readTakenExam(examId, signal())).resolves.toEqual(examDiagnosis());
    expect(String(fetchMock.mock.calls[0][0])).toMatch(`/api/v1/me/taken-exams/${examId}`);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include', cache: 'no-store' });

    const wrongOrder = examDiagnosis();
    wrongOrder.diagnosis.prioritySubjectKeys = ['graficos', 'crase', 'lei-organica'];
    const withoutPriority = examDiagnosis();
    withoutPriority.diagnosis.prioritySubjectKeys = ['crase', 'graficos'];
    const badSum = examDiagnosis();
    badSum.diagnosis.subjects[0].counts = {
      ...badSum.diagnosis.subjects[0].counts,
      blank: 0,
      assessed: 0,
      percentage: null,
    };
    // A soma das duplas marcações com a letra certa precisa fechar com a prova e com as disciplinas.
    const badKeySum = examDiagnosis();
    badKeySum.diagnosis.subjects[1].counts = { ...badKeySum.diagnosis.subjects[1].counts, annulledIncludingKey: 0 };
    const unknownDiscipline = examDiagnosis();
    unknownDiscipline.diagnosis.subjects[0].disciplineKey = 'historia';
    for (const body of [
      wrongOrder,
      withoutPriority,
      badSum,
      badKeySum,
      unknownDiscipline,
      examDiagnosis({ id: '70000000-0000-4000-8000-000000000009' }),
    ]) {
      stub(jsonResponse(body));
      await expect(readTakenExam(examId, signal())).rejects.toThrow('Contrato de provas inválido');
    }
  });

  it('valida métricas consolidadas para reaproveitamento', () => {
    const metrics = { ...examDiagnosis().diagnosis, examCount: 2 };
    expect(validateDiagnosisMetrics(metrics)).toEqual(metrics);
    expect(() => validateDiagnosisMetrics({ ...metrics, pending: 2 })).toThrow();
  });

  it('não monta URL com identificador fora do formato', () => {
    expect(() => readTakenExam('../admin', signal())).toThrow('Contrato de provas inválido');
    expect(() => deleteTakenExam('1', signal())).toThrow('Contrato de provas inválido');
  });

  it('exclui com CSRF e aceita somente 204', async () => {
    const fetchMock = stub(csrf(), jsonResponse(null, 204));
    await expect(deleteTakenExam(examId, signal())).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'DELETE', headers: { 'X-CSRF-TOKEN': 'csrf-test' } });
    expect((fetchMock.mock.calls[1][1] as RequestInit).body).toBeUndefined();
  });

  it.each([401, 403, 404])('%s perde o acesso e limpa a tela', async (status) => {
    stub(jsonResponse({ error: 'X' }, status));
    const error = await readTakenExam(examId, signal()).catch((e: unknown) => e);
    expect(examAccessLost(error)).toBe(true);
    expect(examErrorRetryable(error)).toBe(false);
  });

  it('troca de senha pendente não é perda de acesso: a sessão segue válida e não é reconferida', async () => {
    stub(jsonResponse({ error: 'PASSWORD_CHANGE_REQUIRED' }, 403));
    const error = await readTakenExam(examId, signal()).catch((e: unknown) => e);
    expect(examPasswordChangeRequired(error)).toBe(true);
    expect(examAccessLost(error)).toBe(false);
    expect(examErrorRetryable(error)).toBe(false);
  });

  it('respeita o abort e o timeout de leitura', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_u, init: RequestInit) =>
          new Promise((_r, reject) =>
            init.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError'))),
          ),
      ),
    );
    const pending = listTakenExams(signal()).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10000);
    expect(await pending).toMatchObject({ name: 'AbortError' });
  });
});
