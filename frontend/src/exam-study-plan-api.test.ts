import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  daysBetween,
  ExamApiError,
  examErrorMessage,
  readStudyPlan,
  studyPlanInputError,
  todayInSaoPaulo,
} from './exam-diagnosis-api';
import { jsonResponse, studyPlan } from '../test/exam-fixtures';

const signal = () => new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());
function stub(...responses: Response[]) {
  const fetchMock = vi.fn();
  responses.forEach((r) => fetchMock.mockResolvedValueOnce(r));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
type Plan = ReturnType<typeof studyPlan>;
const changed = (change: (plan: Plan) => void) => {
  const plan = studyPlan();
  change(plan);
  return plan;
};

describe('plano de ação', () => {
  it('consulta sem CSRF, só com data e minutos, e devolve o plano validado', async () => {
    const fetchMock = stub(jsonResponse(studyPlan()));
    await expect(readStudyPlan('2026-12-12', 180, signal())).resolves.toEqual(studyPlan());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/v1\/me\/exam-study-plan\?examDate=2026-12-12&minutesPerDay=180$/);
    expect(init).toMatchObject({ credentials: 'include', cache: 'no-store', method: 'GET' });
  });

  it.each([
    ['data fora do formato', '12/12/2026', 180],
    ['data inexistente', '2026-02-30', 180],
    ['minutos abaixo de 30', '2026-12-12', 15],
    ['minutos acima de 720', '2026-12-12', 735],
    ['minutos fora dos blocos de 15', '2026-12-12', 100],
  ])('não consulta com %s', (_name, date, minutes) => {
    const fetchMock = stub();
    expect(() => readStudyPlan(date, minutes, signal())).toThrow('Contrato de provas inválido');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each<[string, (plan: Plan) => void]>([
    ['campo extra', (p) => Object.assign(p, { extra: 1 })],
    ['outra política', (p) => Object.assign(p, { policy: 'exam-study-plan/v2' })],
    ['outra data de prova', (p) => Object.assign(p, { examDate: '2026-12-13' })],
    ['outros minutos', (p) => Object.assign(p, { minutesPerDay: 120 })],
    ['horizonte incoerente', (p) => Object.assign(p, { horizon: 4 })],
    ['dia faltando', (p) => p.days.pop()],
    ['data fora de sequência', (p) => Object.assign(p.days[1], { date: '2026-12-11' })],
    ['véspera que não é revisão leve', (p) => Object.assign(p.days[2], { kind: 'STUDY' })],
    ['dia acima do limite', (p) => Object.assign(p.days[0], { minutes: 195 })],
    ['soma dos itens diferente do dia', (p) => Object.assign(p.days[0], { minutes: 165 })],
    ['ranking fora de ordem', (p) => Object.assign(p.subjects[1], { rank: 3 })],
    ['classe incoerente', (p) => Object.assign(p.subjects[3], { class: 'FOCUS' })],
    ['prioridade fora do formato', (p) => Object.assign(p.subjects[0], { priority: '0.5' })],
    ['minutos fora dos blocos', (p) => Object.assign(p.subjects[0], { minutes: 50 })],
    ['assunto desconhecido', (p) => Object.assign(p.days[0].items[0], { subjectKey: 'outro' })],
    ['canônico diferente do assunto', (p) => Object.assign(p.days[0].items[0], { canonicalTopicId: 'P10' })],
    ['prática sem canônico', (p) => Object.assign(p.days[0].items[5], { activity: 'PRACTICE' })],
    ['aula de assunto sem canônico', (p) => Object.assign(p.days[0].items[4], { activity: 'LESSON' })],
    [
      'simulado com assunto',
      (p) => Object.assign(p.days[1].items[0], { subjectKey: 'crase', canonicalTopicId: 'P10' }),
    ],
    ['simulado sem dados', (p) => Object.assign(p.days[1].items[0], { mock: null })],
    ['dados de simulado fora do simulado', (p) => Object.assign(p.days[0].items[1], { mock: p.days[1].items[0].mock })],
    [
      'simulado com assunto fora do plano',
      (p) => Object.assign(p.days[1].items[0], { mock: { roleId: null, topicIds: ['I01'], questionCount: 40 } }),
    ],
    [
      'simulado com assunto repetido',
      (p) => Object.assign(p.days[1].items[0], { mock: { roleId: null, topicIds: ['M07', 'M07'], questionCount: 40 } }),
    ],
    [
      'simulado com cargo desconhecido',
      (p) => Object.assign(p.days[1].items[0], { mock: { roleId: 'outro', topicIds: [], questionCount: 40 } }),
    ],
    [
      'simulado com quantidade fora da faixa',
      (p) => Object.assign(p.days[1].items[0], { mock: { roleId: null, topicIds: [], questionCount: 41 } }),
    ],
    ['atividade desconhecida', (p) => Object.assign(p.days[0].items[0], { activity: 'READING' })],
  ])('recusa plano com %s', async (_name, change) => {
    stub(jsonResponse(changed(change)));
    await expect(readStudyPlan('2026-12-12', 180, signal())).rejects.toThrow('Contrato de provas inválido');
  });

  it('aceita simulado sem cargo e sem assuntos canônicos (a pessoa escolhe no composer)', async () => {
    const plan = changed((p) =>
      Object.assign(p.days[1].items[0], { mock: { roleId: null, topicIds: [], questionCount: 10 } }),
    );
    stub(jsonResponse(plan));
    await expect(readStudyPlan('2026-12-12', 180, signal())).resolves.toEqual(plan);
  });

  it.each([
    [409, { error: 'NO_EXAM_DATA' }, /Importe ao menos uma prova/],
    [400, { error: 'INVALID_REQUEST' }, /de amanhã até 180 dias/],
  ])('%s explica a recusa do plano', async (status, body, message) => {
    stub(jsonResponse(body, status));
    const error = await readStudyPlan('2026-12-12', 180, signal()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ExamApiError);
    expect(examErrorMessage(error, 'plan')).toMatch(message);
  });

  it('falha de rede pede nova tentativa do plano', () => {
    expect(examErrorMessage(new TypeError('network'), 'plan')).toMatch(/montar o plano agora/);
  });
});

describe('entradas do plano', () => {
  it('confere a faixa de datas a partir de hoje e os minutos como o servidor', () => {
    const today = '2026-12-09';
    expect(studyPlanInputError('', 120, today)).toMatch(/Informe a data/);
    expect(studyPlanInputError('2026-02-30', 120, today)).toMatch(/Informe a data/);
    expect(studyPlanInputError(today, 120, today)).toMatch(/a partir de amanhã/);
    expect(studyPlanInputError('2026-12-10', 120, today)).toBe('');
    expect(studyPlanInputError(addDays(today, 180), 120, today)).toBe('');
    expect(studyPlanInputError(addDays(today, 181), 120, today)).toMatch(/180 dias/);
    expect(studyPlanInputError('2026-12-10', 15, today)).toMatch(/30 minutos a 12 horas/);
    expect(studyPlanInputError('2026-12-10', 735, today)).toMatch(/30 minutos a 12 horas/);
    expect(studyPlanInputError('2026-12-10', 100, today)).toMatch(/blocos de 15/);
    expect(studyPlanInputError('2026-12-10', 720, today)).toBe('');
  });

  it('calcula datas sem fuso e hoje em America/Sao_Paulo', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2026-12-09', '2027-06-07')).toBe(180);
    // 02:30 UTC de 10/12 ainda é 09/12 em São Paulo (UTC−3).
    expect(todayInSaoPaulo(new Date('2026-12-10T02:30:00Z'))).toBe('2026-12-09');
    expect(todayInSaoPaulo(new Date('2026-12-10T03:30:00Z'))).toBe('2026-12-10');
  });
});
