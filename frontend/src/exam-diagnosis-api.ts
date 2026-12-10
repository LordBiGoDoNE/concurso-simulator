// Provas realizadas da conta (D9/D10): transporte só por http-client, validação estrita das respostas e
// mensagens em português para cada recusa do servidor. Nada daqui grava em storage.
import { isObject, uuidPattern } from './contract';
import { apiFetch, withAbortScope } from './http-client';

export type AnswerKeySource = 'OFFICIAL_FINAL' | 'OFFICIAL_PRELIMINARY' | 'UNOFFICIAL';
export interface TakenExamCounts {
  correct: number;
  wrong: number;
  blank: number;
  /** Dupla marcação (ANNULLED_MULTIPLE_MARK). */
  annulled: number;
  /** Das duplas marcações, quantas tinham a letra certa entre as marcadas (nunca passa de `annulled`). */
  annulledIncludingKey: number;
  /** Anulada pela banca (VOIDED_BY_BOARD); fora do denominador. */
  voided: number;
  assessed: number;
  percentage: number | null;
}
export interface TakenExamSummary {
  id: string;
  key: string;
  title: string;
  contest: string;
  board: string;
  year: number;
  role: string;
  appliedOn: string | null;
  canonicalRoleId: string | null;
  answerKeySource: AnswerKeySource;
  answerKeyNote: string | null;
  importedAt: string;
  questionCount: number;
  counts: TakenExamCounts;
  pending: number;
}
export interface TakenExamImported {
  exam: TakenExamSummary;
  replayed: boolean;
}
export interface ExamDiagnosisDiscipline {
  key: string;
  name: string;
  canonicalDisciplineId: string | null;
  counts: TakenExamCounts;
}
export interface ExamDiagnosisSubject {
  key: string;
  disciplineKey: string;
  name: string;
  canonicalTopicId: string | null;
  counts: TakenExamCounts;
  pending: number;
  examCount: number;
}
export interface ExamDiagnosisMetrics {
  totals: TakenExamCounts;
  examCount: number;
  pending: number;
  disciplines: ExamDiagnosisDiscipline[];
  subjects: ExamDiagnosisSubject[];
  prioritySubjectKeys: string[];
}
export interface TakenExamDiagnosis {
  exam: TakenExamSummary;
  diagnosis: ExamDiagnosisMetrics;
}

// --- Questões de provas e caderno de erros (D5, D9) ---------------------------------------------------------------
export type QuestionOutcome = 'CORRECT' | 'WRONG' | 'BLANK' | 'ANNULLED_MULTIPLE_MARK' | 'VOIDED_BY_BOARD';
export type NotebookStatus = 'PENDING' | 'RESOLVED' | 'NOT_IN_NOTEBOOK';
export const questionOutcomes: readonly QuestionOutcome[] = [
  'CORRECT',
  'WRONG',
  'BLANK',
  'ANNULLED_MULTIPLE_MARK',
  'VOIDED_BY_BOARD',
];
export const notebookStatuses: readonly NotebookStatus[] = ['PENDING', 'RESOLVED', 'NOT_IN_NOTEBOOK'];
/**
 * Foto original de uma página de origem da questão: a fonte da verdade da transcrição (D3). Os bytes vêm de
 * `/images/{sha256}`.
 */
export interface ExamSourcePhoto {
  page: number;
  sha256: string;
  /** Texto alternativo: "Foto da página N da prova". */
  description: string;
}
export interface ExamAlternative {
  letter: string;
  text: string;
}
/** Gabarito: letra, ou `voided` com letra nula na questão anulada pela banca. */
export interface ExamAnswer {
  letter: string | null;
  voided: boolean;
}
export interface ExamQuestionView {
  id: string;
  examId: string;
  examTitle: string;
  answerKeySource: AnswerKeySource;
  number: number;
  theme: string | null;
  page: number | null;
  /** Páginas de origem (`sourcePages` do pacote ou `[page]`); vazia quando a página não é conhecida. */
  sourcePages: number[];
  /**
   * Fotos das páginas de origem que vieram no pacote, em ordem de página. Vêm também enquanto pendente: são a prova
   * com as marcações da pessoa, não o gabarito. Vazia: questão sem fonte para conferir.
   */
  photos: ExamSourcePhoto[];
  discipline: { key: string; name: string; canonicalDisciplineId: string | null };
  subject: { key: string; name: string; canonicalTopicId: string | null };
  statement: string;
  alternatives: ExamAlternative[];
  marked: string[];
  outcome: QuestionOutcome;
  /**
   * Só em dupla marcação: se a letra certa estava entre as marcadas. Vem também enquanto pendente, sem revelar a
   * letra; nulo nos demais resultados.
   */
  markedIncludesKey: boolean | null;
  notebook: NotebookStatus;
  /** Nulo enquanto a questão está pendente no caderno: o gabarito nunca chega antes da resposta. */
  answer: ExamAnswer | null;
  /** Nula enquanto pendente e quando a prova não trouxe resolução. */
  resolution: string | null;
  retryCount: number;
}
export interface ExamQuestionPage {
  items: ExamQuestionView[];
  page: number;
  size: number;
  total: number;
}
export interface ExamQuestionFilters {
  examId?: string;
  disciplineKey?: string;
  subjectKey?: string;
  topicId?: string;
  outcome?: QuestionOutcome;
  notebook?: NotebookStatus;
  page?: number;
  size?: number;
}
export interface ExamImageContent {
  sha256: string;
  mediaType: 'image/png' | 'image/jpeg';
  description: string;
  base64: string;
}
export interface ExamRetryOutcome {
  questionId: string;
  operationId: string;
  chosenLetter: string;
  correct: boolean;
  correctLetter: string;
  resolution: string | null;
  notebook: NotebookStatus;
  answeredAt: string;
  replayed: boolean;
}
export interface ExamNotebookProgress {
  pending: number;
  resolved: number;
  subjects: { key: string; pending: number; resolved: number }[];
}
export interface ExamDiagnosisOverview {
  diagnosis: ExamDiagnosisMetrics;
  notebook: ExamNotebookProgress;
}

// --- Plano de ação exam-study-plan/v1 (D7, D9) ---------------------------------------------------------------------
export type StudyPlanActivity =
  'LESSON' | 'PRACTICE' | 'NOTEBOOK' | 'STUDY' | 'MOCK_EXAM' | 'MOCK_REVIEW' | 'LIGHT_REVIEW';
export type StudyPlanDayKind = 'STUDY' | 'MOCK_EXAM' | 'MOCK_REVIEW' | 'LIGHT_REVIEW';
export const studyPlanActivities: readonly StudyPlanActivity[] = [
  'LESSON',
  'PRACTICE',
  'NOTEBOOK',
  'STUDY',
  'MOCK_EXAM',
  'MOCK_REVIEW',
  'LIGHT_REVIEW',
];
export const studyPlanDayKinds: readonly StudyPlanDayKind[] = ['STUDY', 'MOCK_EXAM', 'MOCK_REVIEW', 'LIGHT_REVIEW'];
export interface StudyPlanSubject {
  rank: number;
  key: string;
  name: string;
  disciplineKey: string;
  canonicalTopicId: string | null;
  /** Questões não anuladas pela banca. */
  q: number;
  /** Erros + brancos + duplas marcações. */
  m: number;
  /** Pendentes no caderno. */
  p: number;
  /** Provas em que o assunto aparece. */
  r: number;
  /** Decimal com 3 casas, só para exibição (a ordem vem do servidor). */
  priority: string;
  class: 'FOCUS' | 'MAINTENANCE';
  /** Minutos da fase principal. */
  minutes: number;
}
export interface StudyPlanMock {
  /** Nulo quando nenhuma prova tem cargo do app: a pessoa escolhe no composer. */
  roleId: string | null;
  /** Assuntos canônicos prioritários, na ordem do ranking. */
  topicIds: string[];
  questionCount: number;
}
export interface StudyPlanItem {
  activity: StudyPlanActivity;
  subjectKey: string | null;
  canonicalTopicId: string | null;
  minutes: number;
  mock: StudyPlanMock | null;
}
export interface StudyPlanDay {
  date: string;
  kind: StudyPlanDayKind;
  minutes: number;
  items: StudyPlanItem[];
}
export interface StudyPlan {
  policy: 'exam-study-plan/v1';
  today: string;
  examDate: string;
  minutesPerDay: number;
  horizon: number;
  subjects: StudyPlanSubject[];
  days: StudyPlanDay[];
}
/** Faixas de D7, iguais às do servidor. */
export const studyPlanLimits = { maxHorizon: 180, minMinutes: 30, maxMinutes: 720, block: 15 } as const;

export const packageRejectionReasons = [
  'TOO_LARGE',
  'MALFORMED_JSON',
  'UNEXPECTED_STRUCTURE',
  'INVALID_CONTENT',
  'MARKUP',
  'INVALID_IMAGE',
  'OUTCOME_MISMATCH',
] as const;
export type PackageRejectionReason = (typeof packageRejectionReasons)[number];

/** Falha HTTP das provas. `status` 0 nunca ocorre: rede e timeout chegam como o erro original. */
export class ExamApiError extends Error {
  constructor(
    public status: number,
    public code?: string,
    public reason?: PackageRejectionReason,
    public conflicts: string[] = [],
    public retryAfter?: number,
  ) {
    super('Operação de Minhas provas recusada.');
  }
}
/**
 * Troca de senha pendente do ADM (403 `PASSWORD_CHANGE_REQUIRED`): a sessão continua válida em `/api/v1/me`, então
 * reconferi-la não muda nada. O conteúdo privado sai da tela e o aviso fica no próprio painel (D2, D10).
 */
export const examPasswordChangeRequired = (error: unknown) =>
  error instanceof ExamApiError && error.status === 403 && error.code === 'PASSWORD_CHANGE_REQUIRED';
/** Status em que o conteúdo privado sai da tela e a sessão é conferida de novo (D10). */
export const examAccessLost = (error: unknown) =>
  error instanceof ExamApiError && [401, 403, 404].includes(error.status) && !examPasswordChangeRequired(error);

export const answerKeySources: readonly AnswerKeySource[] = ['OFFICIAL_FINAL', 'OFFICIAL_PRELIMINARY', 'UNOFFICIAL'];
const roleIds = ['assistente-administrativo', 'secretario-de-escola'];
const disciplineIds = [
  'portugues',
  'matematica-raciocinio',
  'informatica',
  'conhecimentos-administrativos',
  'conhecimentos-escolares',
];
const topicIds = ['P:10', 'M:12', 'I:10', 'A:8', 'S:11'].flatMap((group) => {
  const [prefix, count] = group.split(':');
  return Array.from({ length: Number(count) }, (_, i) => prefix + String(i + 1).padStart(2, '0'));
});
/** Assuntos canônicos do app (P01–S11), os únicos aceitos no filtro `topicId` e nas respostas. */
export const canonicalTopicIds: readonly string[] = topicIds;
const keyPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const letterPattern = /^[A-Z]$/;
const sha256Pattern = /^[0-9a-f]{64}$/;
const conflictPattern = /^(discipline|subject):[a-z0-9][a-z0-9-]{0,63}$/;

type Row = Record<string, unknown>;
function ensure(ok: unknown): asserts ok {
  if (!ok) throw new Error('Contrato de provas inválido');
}
function row(value: unknown, keys: string[]): Row {
  ensure(isObject(value) && !Array.isArray(value));
  ensure(Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k)));
  return value;
}
function text(v: unknown): asserts v is string {
  ensure(typeof v === 'string' && v.trim().length > 0);
}
function count(v: unknown, max = 100000): asserts v is number {
  ensure(Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= max);
}
function key(v: unknown): asserts v is string {
  ensure(typeof v === 'string' && keyPattern.test(v));
}
function calendarDate(v: unknown) {
  ensure(typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v));
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(Date.UTC(2000, m - 1, d));
  date.setUTCFullYear(y);
  ensure(date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d);
}
/** Datas `AAAA-MM-DD` dos anos 1000–9999, como dia UTC (sem fuso: só a data). */
const utcDay = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
/** Dias de calendário de `from` até `to`. */
export const daysBetween = (from: string, to: string) => Math.round((utcDay(to) - utcDay(from)) / 86400000);
/** Data `AAAA-MM-DD` somada de `days` dias. */
export const addDays = (value: string, days: number) =>
  new Date(utcDay(value) + days * 86400000).toISOString().slice(0, 10);
function instant(v: unknown) {
  ensure(typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v)));
}

function counts(v: unknown): TakenExamCounts {
  const c = row(v, [
    'correct',
    'wrong',
    'blank',
    'annulled',
    'annulledIncludingKey',
    'voided',
    'assessed',
    'percentage',
  ]);
  ['correct', 'wrong', 'blank', 'annulled', 'annulledIncludingKey', 'voided', 'assessed'].forEach((k) => count(c[k]));
  const value = c as unknown as TakenExamCounts;
  ensure(value.annulledIncludingKey <= value.annulled);
  ensure(value.assessed === value.correct + value.wrong + value.blank + value.annulled);
  if (value.assessed === 0) ensure(value.percentage === null);
  else {
    const p = value.percentage;
    ensure(
      typeof p === 'number' &&
        Number.isFinite(p) &&
        p >= 0 &&
        p <= 100 &&
        Math.abs(p * 100 - Math.round(p * 100)) < 1e-6 &&
        Math.abs(p - (value.correct * 100) / value.assessed) <= 0.005 + 1e-9,
    );
  }
  return value;
}
const total = (c: TakenExamCounts) => c.assessed + c.voided;
const missed = (c: TakenExamCounts) => c.wrong + c.blank + c.annulled;
type Tally = Pick<TakenExamCounts, 'correct' | 'wrong' | 'blank' | 'annulled' | 'annulledIncludingKey' | 'voided'>;
const sameCounts = (a: Tally, b: Tally) =>
  (['correct', 'wrong', 'blank', 'annulled', 'annulledIncludingKey', 'voided'] as const).every((k) => a[k] === b[k]);
function sumCounts(list: TakenExamCounts[]): Tally {
  return list.reduce(
    (s, c) => ({
      correct: s.correct + c.correct,
      wrong: s.wrong + c.wrong,
      blank: s.blank + c.blank,
      annulled: s.annulled + c.annulled,
      annulledIncludingKey: s.annulledIncludingKey + c.annulledIncludingKey,
      voided: s.voided + c.voided,
    }),
    { correct: 0, wrong: 0, blank: 0, annulled: 0, annulledIncludingKey: 0, voided: 0 },
  );
}

function summary(v: unknown): TakenExamSummary {
  const s = row(v, [
    'id',
    'key',
    'title',
    'contest',
    'board',
    'year',
    'role',
    'appliedOn',
    'canonicalRoleId',
    'answerKeySource',
    'answerKeyNote',
    'importedAt',
    'questionCount',
    'counts',
    'pending',
  ]);
  ensure(typeof s.id === 'string' && uuidPattern.test(s.id));
  key(s.key);
  [s.title, s.contest, s.board, s.role].forEach(text);
  ensure(Number.isSafeInteger(s.year) && Number(s.year) >= 1900 && Number(s.year) <= 2100);
  if (s.appliedOn !== null) calendarDate(s.appliedOn);
  ensure(s.canonicalRoleId === null || roleIds.includes(s.canonicalRoleId as string));
  ensure(answerKeySources.includes(s.answerKeySource as AnswerKeySource));
  if (s.answerKeyNote !== null) text(s.answerKeyNote);
  instant(s.importedAt);
  count(s.questionCount, 200);
  ensure(Number(s.questionCount) >= 1);
  const c = counts(s.counts);
  ensure(total(c) === s.questionCount);
  count(s.pending);
  ensure(Number(s.pending) <= missed(c));
  return s as unknown as TakenExamSummary;
}

/** Diagnóstico de uma prova ou consolidado (o grupo 7 reaproveita para a visão geral). */
export function validateDiagnosisMetrics(v: unknown): ExamDiagnosisMetrics {
  const d = row(v, ['totals', 'examCount', 'pending', 'disciplines', 'subjects', 'prioritySubjectKeys']);
  const totals = counts(d.totals);
  count(d.examCount);
  count(d.pending);
  ensure(Array.isArray(d.disciplines) && Array.isArray(d.subjects) && Array.isArray(d.prioritySubjectKeys));
  const disciplines = d.disciplines.map((value) => {
    const r = row(value, ['key', 'name', 'canonicalDisciplineId', 'counts']);
    key(r.key);
    text(r.name);
    ensure(r.canonicalDisciplineId === null || disciplineIds.includes(r.canonicalDisciplineId as string));
    counts(r.counts);
    return r as unknown as ExamDiagnosisDiscipline;
  });
  const disciplineKeys = new Set(disciplines.map((x) => x.key));
  ensure(disciplineKeys.size === disciplines.length);
  const subjects = d.subjects.map((value) => {
    const r = row(value, ['key', 'disciplineKey', 'name', 'canonicalTopicId', 'counts', 'pending', 'examCount']);
    key(r.key);
    key(r.disciplineKey);
    ensure(disciplineKeys.has(r.disciplineKey));
    text(r.name);
    ensure(r.canonicalTopicId === null || topicIds.includes(r.canonicalTopicId as string));
    const c = counts(r.counts);
    count(r.pending);
    ensure(Number(r.pending) <= missed(c));
    count(r.examCount);
    ensure(Number(r.examCount) <= Number(d.examCount));
    return r as unknown as ExamDiagnosisSubject;
  });
  ensure(new Set(subjects.map((x) => x.key)).size === subjects.length);
  // Cada questão pertence a um assunto, e cada assunto a uma disciplina: as somas fecham com os totais.
  ensure(sameCounts(totals, sumCounts(subjects.map((x) => x.counts))));
  ensure(subjects.reduce((n, x) => n + x.pending, 0) === d.pending && Number(d.pending) <= missed(totals));
  for (const discipline of disciplines)
    ensure(
      sameCounts(
        discipline.counts,
        sumCounts(subjects.filter((x) => x.disciplineKey === discipline.key).map((x) => x.counts)),
      ),
    );
  // Prioridade (D6): só assuntos com erro, por proporção de erros desc, quantidade desc e chave asc.
  const expected = subjects
    .filter((x) => missed(x.counts) > 0)
    .sort((a, b) => {
      const ratio = missed(b.counts) * a.counts.assessed - missed(a.counts) * b.counts.assessed;
      if (ratio !== 0) return ratio;
      const amount = missed(b.counts) - missed(a.counts);
      return amount !== 0 ? amount : a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    })
    .map((x) => x.key);
  ensure(
    d.prioritySubjectKeys.length === expected.length &&
      d.prioritySubjectKeys.every((value, index) => value === expected[index]),
  );
  return d as unknown as ExamDiagnosisMetrics;
}

function examList(v: unknown): TakenExamSummary[] {
  const r = row(v, ['exams']);
  ensure(Array.isArray(r.exams) && r.exams.length <= 30);
  const exams = r.exams.map(summary);
  ensure(new Set(exams.map((e) => e.id)).size === exams.length);
  ensure(new Set(exams.map((e) => e.key)).size === exams.length);
  return exams;
}
function imported(v: unknown, created: boolean): TakenExamImported {
  const r = row(v, ['exam', 'replayed']);
  summary(r.exam);
  ensure(r.replayed === !created);
  return r as unknown as TakenExamImported;
}
function report(v: unknown, id: string): TakenExamDiagnosis {
  const r = row(v, ['exam', 'diagnosis']);
  const exam = summary(r.exam);
  ensure(exam.id === id);
  const diagnosis = validateDiagnosisMetrics(r.diagnosis);
  ensure(diagnosis.examCount === 1 && sameCounts(diagnosis.totals, exam.counts) && diagnosis.pending === exam.pending);
  return r as unknown as TakenExamDiagnosis;
}

const uuid = (v: unknown): v is string => typeof v === 'string' && uuidPattern.test(v);
const sameId = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
function letter(v: unknown): asserts v is string {
  ensure(typeof v === 'string' && letterPattern.test(v));
}
function page(v: unknown): asserts v is number {
  count(v, 9999);
  ensure(Number(v) >= 1);
}
/**
 * Páginas de origem crescentes e sem repetição, começando em `page`; fotos só dessas páginas, uma por página, em ordem
 * e com SHA-256 distinto (D3).
 */
function sourcePhotos(q: Row): void {
  ensure(Array.isArray(q.sourcePages) && q.sourcePages.length <= 10);
  const pages = q.sourcePages as unknown[];
  pages.forEach(page);
  ensure(pages.every((p, i) => i === 0 || Number(p) > Number(pages[i - 1])));
  ensure(q.page === null ? pages.length === 0 : pages[0] === q.page);
  ensure(Array.isArray(q.photos));
  const photos = (q.photos as unknown[]).map((v) => {
    const photo = row(v, ['page', 'sha256', 'description']);
    page(photo.page);
    ensure(typeof photo.sha256 === 'string' && sha256Pattern.test(photo.sha256));
    text(photo.description);
    return photo as unknown as ExamSourcePhoto;
  });
  ensure(photos.every((p, i) => pages.includes(p.page) && (i === 0 || p.page > photos[i - 1].page)));
  ensure(new Set(photos.map((p) => p.sha256)).size === photos.length);
}
const notebookFor = (outcome: QuestionOutcome): NotebookStatus[] =>
  outcome === 'CORRECT' || outcome === 'VOIDED_BY_BOARD' ? ['NOT_IN_NOTEBOOK'] : ['PENDING', 'RESOLVED'];

/** Questão de prova do dono: resultado coerente com a marcação e o gabarito, e gabarito ausente em pendente (D5). */
function questionView(v: unknown): ExamQuestionView {
  const q = row(v, [
    'id',
    'examId',
    'examTitle',
    'answerKeySource',
    'number',
    'theme',
    'page',
    'sourcePages',
    'photos',
    'discipline',
    'subject',
    'statement',
    'alternatives',
    'marked',
    'outcome',
    'markedIncludesKey',
    'notebook',
    'answer',
    'resolution',
    'retryCount',
  ]);
  ensure(uuid(q.id) && uuid(q.examId));
  text(q.examTitle);
  ensure(answerKeySources.includes(q.answerKeySource as AnswerKeySource));
  count(q.number, 999);
  ensure(Number(q.number) >= 1);
  if (q.theme !== null) text(q.theme);
  if (q.page !== null) page(q.page);
  sourcePhotos(q);
  const discipline = row(q.discipline, ['key', 'name', 'canonicalDisciplineId']);
  key(discipline.key);
  text(discipline.name);
  ensure(
    discipline.canonicalDisciplineId === null || disciplineIds.includes(discipline.canonicalDisciplineId as string),
  );
  const subject = row(q.subject, ['key', 'name', 'canonicalTopicId']);
  key(subject.key);
  text(subject.name);
  ensure(subject.canonicalTopicId === null || topicIds.includes(subject.canonicalTopicId as string));
  text(q.statement);
  ensure(Array.isArray(q.alternatives) && q.alternatives.length >= 2 && q.alternatives.length <= 10);
  const letters = q.alternatives.map((a) => {
    const alternative = row(a, ['letter', 'text']);
    letter(alternative.letter);
    text(alternative.text);
    return alternative.letter;
  });
  ensure(new Set(letters).size === letters.length);
  ensure(Array.isArray(q.marked) && q.marked.length <= 10);
  const marked = q.marked as unknown[];
  marked.forEach(letter);
  ensure(new Set(marked).size === marked.length && marked.every((m) => letters.includes(m as string)));
  ensure(questionOutcomes.includes(q.outcome as QuestionOutcome));
  const outcome = q.outcome as QuestionOutcome;
  ensure(notebookFor(outcome).includes(q.notebook as NotebookStatus));
  count(q.retryCount);
  if (q.notebook === 'RESOLVED') ensure(Number(q.retryCount) >= 1);
  if (outcome === 'BLANK') ensure(marked.length === 0);
  if (outcome === 'ANNULLED_MULTIPLE_MARK') ensure(marked.length >= 2 && typeof q.markedIncludesKey === 'boolean');
  else ensure(q.markedIncludesKey === null);
  if (outcome === 'CORRECT' || outcome === 'WRONG') ensure(marked.length === 1);
  if (q.notebook === 'PENDING') {
    // O gabarito e a resolução nunca chegam antes de a pessoa responder de novo.
    ensure(q.answer === null && q.resolution === null);
  } else {
    const answer = row(q.answer, ['letter', 'voided']);
    ensure(answer.voided === (outcome === 'VOIDED_BY_BOARD'));
    if (answer.voided) ensure(answer.letter === null);
    else ensure(letters.includes(answer.letter as string));
    if (outcome === 'CORRECT') ensure(marked[0] === answer.letter);
    if (outcome === 'WRONG') ensure(marked[0] !== answer.letter);
    if (outcome === 'ANNULLED_MULTIPLE_MARK') ensure(q.markedIncludesKey === marked.includes(answer.letter));
    if (q.resolution !== null) text(q.resolution);
  }
  return q as unknown as ExamQuestionView;
}

function questionPage(v: unknown, filters: ExamQuestionFilters, page: number, size: number): ExamQuestionPage {
  const r = row(v, ['items', 'page', 'size', 'total']);
  ensure(r.page === page && r.size === size);
  count(r.total, 1_000_000);
  ensure(Array.isArray(r.items));
  const items = r.items.map(questionView);
  ensure(items.length === Math.max(0, Math.min(size, Number(r.total) - page * size)));
  ensure(new Set(items.map((q) => q.id)).size === items.length);
  // O servidor aplicou os filtros pedidos: nada de outra prova, assunto ou situação aparece na tela.
  for (const q of items)
    ensure(
      (!filters.examId || sameId(q.examId, filters.examId)) &&
        (!filters.disciplineKey || q.discipline.key === filters.disciplineKey) &&
        (!filters.subjectKey || q.subject.key === filters.subjectKey) &&
        (!filters.topicId || q.subject.canonicalTopicId === filters.topicId) &&
        (!filters.outcome || q.outcome === filters.outcome) &&
        (!filters.notebook || q.notebook === filters.notebook),
    );
  return r as unknown as ExamQuestionPage;
}

/** Foto de página de até 1 MiB em Base64 (D3): no máximo 1.398.104 caracteres. */
const maxImageBase64 = 4 * Math.ceil((1024 * 1024) / 3);
function imageContent(v: unknown, sha256: string): ExamImageContent {
  const r = row(v, ['sha256', 'mediaType', 'description', 'base64']);
  ensure(r.sha256 === sha256);
  ensure(r.mediaType === 'image/png' || r.mediaType === 'image/jpeg');
  text(r.description);
  ensure(
    typeof r.base64 === 'string' &&
      r.base64.length > 0 &&
      r.base64.length <= maxImageBase64 &&
      r.base64.length % 4 === 0 &&
      /^[A-Za-z0-9+/]*={0,2}$/.test(r.base64),
  );
  return r as unknown as ExamImageContent;
}

function retryOutcome(
  v: unknown,
  questionId: string,
  operationId: string,
  chosenLetter: string,
  created: boolean,
): ExamRetryOutcome {
  const r = row(v, [
    'questionId',
    'operationId',
    'chosenLetter',
    'correct',
    'correctLetter',
    'resolution',
    'notebook',
    'answeredAt',
    'replayed',
  ]);
  ensure(uuid(r.questionId) && sameId(r.questionId, questionId));
  ensure(uuid(r.operationId) && sameId(r.operationId, operationId));
  ensure(r.chosenLetter === chosenLetter);
  letter(r.correctLetter);
  ensure(r.correct === (r.chosenLetter === r.correctLetter));
  if (r.resolution !== null) text(r.resolution);
  ensure(notebookStatuses.includes(r.notebook as NotebookStatus));
  // Um acerto tira a questão das pendentes (ou ela já estava fora do caderno).
  if (r.correct) ensure(r.notebook !== 'PENDING');
  instant(r.answeredAt);
  ensure(r.replayed === !created);
  return r as unknown as ExamRetryOutcome;
}

/** Consolidado (D9): o caderno fecha com o diagnóstico, assunto por assunto e na ordem de prioridade (D6). */
export function validateDiagnosisOverview(v: unknown): ExamDiagnosisOverview {
  const r = row(v, ['diagnosis', 'notebook']);
  const diagnosis = validateDiagnosisMetrics(r.diagnosis);
  const notebook = row(r.notebook, ['pending', 'resolved', 'subjects']);
  ensure(notebook.pending === diagnosis.pending);
  ensure(notebook.resolved === missed(diagnosis.totals) - diagnosis.pending);
  ensure(Array.isArray(notebook.subjects));
  const byKey = new Map(diagnosis.subjects.map((s) => [s.key, s]));
  const expected = diagnosis.prioritySubjectKeys.map((key) => byKey.get(key)!);
  ensure(notebook.subjects.length === expected.length);
  notebook.subjects.forEach((value, index) => {
    const s = row(value, ['key', 'pending', 'resolved']);
    const subject = expected[index];
    ensure(s.key === subject.key && s.pending === subject.pending);
    ensure(s.resolved === missed(subject.counts) - subject.pending);
  });
  return r as unknown as ExamDiagnosisOverview;
}

const planSubject = (v: unknown, index: number): StudyPlanSubject => {
  const s = row(v, [
    'rank',
    'key',
    'name',
    'disciplineKey',
    'canonicalTopicId',
    'q',
    'm',
    'p',
    'r',
    'priority',
    'class',
    'minutes',
  ]);
  ensure(s.rank === index + 1);
  key(s.key);
  text(s.name);
  key(s.disciplineKey);
  ensure(s.canonicalTopicId === null || topicIds.includes(s.canonicalTopicId as string));
  ['q', 'm', 'p', 'r'].forEach((k) => count(s[k]));
  ensure(Number(s.p) <= Number(s.m) && Number(s.m) <= Number(s.q) && Number(s.r) >= 1);
  ensure(typeof s.priority === 'string' && /^[0-9]+\.[0-9]{3}$/.test(s.priority));
  ensure(s.class === (Number(s.m) > 0 ? 'FOCUS' : 'MAINTENANCE'));
  count(s.minutes);
  ensure(Number(s.minutes) % studyPlanLimits.block === 0);
  return s as unknown as StudyPlanSubject;
};
/** Atividades de um assunto; as gerais (simulado e correção) não têm assunto; o caderno pode ser geral. */
const subjectActivities: readonly StudyPlanActivity[] = ['LESSON', 'PRACTICE', 'STUDY', 'LIGHT_REVIEW'];

/**
 * Plano (D7): datas e horizonte coerentes com o pedido, nenhum dia acima do limite, véspera de revisão leve e
 * assunto sem canônico nunca com aula, prática ou simulado (o link depende só destes campos).
 */
function studyPlan(v: unknown, examDate: string, minutesPerDay: number): StudyPlan {
  const plan = row(v, ['policy', 'today', 'examDate', 'minutesPerDay', 'horizon', 'subjects', 'days']);
  ensure(plan.policy === 'exam-study-plan/v1');
  calendarDate(plan.today);
  ensure(plan.examDate === examDate && plan.minutesPerDay === minutesPerDay);
  const horizon = daysBetween(plan.today as string, examDate);
  ensure(plan.horizon === horizon && horizon >= 1 && horizon <= studyPlanLimits.maxHorizon);
  ensure(Array.isArray(plan.subjects) && Array.isArray(plan.days) && plan.days.length === horizon);
  const subjects = new Map(plan.subjects.map(planSubject).map((s) => [s.key, s]));
  ensure(subjects.size === plan.subjects.length);
  const canonical = new Set([...subjects.values()].flatMap((s) => (s.canonicalTopicId ? [s.canonicalTopicId] : [])));
  plan.days.forEach((value, index) => {
    const day = row(value, ['date', 'kind', 'minutes', 'items']);
    ensure(day.date === addDays(plan.today as string, index));
    ensure(studyPlanDayKinds.includes(day.kind as StudyPlanDayKind));
    if (index === horizon - 1) ensure(day.kind === 'LIGHT_REVIEW');
    count(day.minutes);
    ensure(Number(day.minutes) <= minutesPerDay && Array.isArray(day.items));
    let sum = 0;
    for (const entry of day.items) {
      const item = row(entry, ['activity', 'subjectKey', 'canonicalTopicId', 'minutes', 'mock']);
      const activity = item.activity as StudyPlanActivity;
      ensure(studyPlanActivities.includes(activity));
      count(item.minutes, studyPlanLimits.maxMinutes);
      ensure(Number(item.minutes) >= 1);
      sum += Number(item.minutes);
      if (item.subjectKey === null) {
        ensure(!subjectActivities.includes(activity) && item.canonicalTopicId === null);
      } else {
        const subject = subjects.get(item.subjectKey as string);
        ensure(subject && activity !== 'MOCK_EXAM' && activity !== 'MOCK_REVIEW');
        ensure(item.canonicalTopicId === subject.canonicalTopicId);
      }
      if (activity === 'LESSON' || activity === 'PRACTICE') ensure(item.canonicalTopicId !== null);
      if (activity !== 'MOCK_EXAM') {
        ensure(item.mock === null);
        continue;
      }
      const mock = row(item.mock, ['roleId', 'topicIds', 'questionCount']);
      ensure(mock.roleId === null || roleIds.includes(mock.roleId as string));
      ensure(Array.isArray(mock.topicIds) && mock.topicIds.length <= 8);
      ensure(
        mock.topicIds.every((t) => canonical.has(t as string)) && new Set(mock.topicIds).size === mock.topicIds.length,
      );
      ensure(
        Number.isSafeInteger(mock.questionCount) &&
          Number(mock.questionCount) >= 10 &&
          Number(mock.questionCount) <= 40,
      );
    }
    ensure(sum === day.minutes);
  });
  return plan as unknown as StudyPlan;
}

/** Hoje no fuso do servidor (America/Sao_Paulo), base da faixa de datas aceita (D7). */
export function todayInSaoPaulo(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}
const isCalendarDate = (value: string) => {
  try {
    calendarDate(value);
    return true;
  } catch {
    return false;
  }
};
/**
 * Conferência local das entradas do plano, igual à do servidor: prova de amanhã até 180 dias depois de `today`
 * (America/Sao_Paulo) e de 30 a 720 minutos por dia, em blocos de 15. Devolve a mensagem ou `''`.
 */
export function studyPlanInputError(examDate: string, minutesPerDay: number, today: string) {
  if (!examDate || !isCalendarDate(examDate)) return 'Informe a data da prova (dia, mês e ano).';
  const horizon = daysBetween(today, examDate);
  if (horizon < 1) return 'A data da prova precisa ser a partir de amanhã.';
  if (horizon > studyPlanLimits.maxHorizon) return 'A data da prova pode estar a no máximo 180 dias de hoje.';
  const { minMinutes, maxMinutes, block } = studyPlanLimits;
  if (!Number.isSafeInteger(minutesPerDay) || minutesPerDay < minMinutes || minutesPerDay > maxMinutes)
    return 'O tempo de estudo por dia vai de 30 minutos a 12 horas.';
  if (minutesPerDay % block !== 0) return 'O tempo de estudo por dia vai em blocos de 15 minutos.';
  return '';
}

async function failure(response: Response): Promise<ExamApiError> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  const error =
    isObject(body) && typeof body.error === 'string' && /^[A-Z][A-Z0-9_]*$/.test(body.error) ? body.error : undefined;
  const reason =
    error === 'INVALID_PACKAGE' &&
    isObject(body) &&
    packageRejectionReasons.includes(body.reason as PackageRejectionReason)
      ? (body.reason as PackageRejectionReason)
      : undefined;
  const conflicts =
    error === 'CATALOG_CONFLICT' && isObject(body) && Array.isArray(body.conflicts)
      ? body.conflicts.filter((c): c is string => typeof c === 'string' && conflictPattern.test(c)).slice(0, 20)
      : [];
  const retry = Number(response.headers?.get('Retry-After'));
  return new ExamApiError(
    response.status,
    error,
    reason,
    conflicts,
    response.status === 429 && Number.isSafeInteger(retry) && retry > 0 ? Math.min(retry, 3600) : undefined,
  );
}

const readTimeout = 10000;
/** Até 12 MiB de pacote: o envio pode ser lento; o servidor responde idempotente se for repetido. */
const importTimeout = 120000;

function request<T>(
  path: string,
  signal: AbortSignal,
  timeout: number,
  read: (response: Response) => Promise<T>,
  method: 'GET' | 'POST' | 'DELETE' = 'GET',
  body?: string,
): Promise<T> {
  return withAbortScope(signal, timeout, 'Operação de Minhas provas interrompida', async (scope) => {
    const send = (url: string, init: RequestInit = {}) =>
      apiFetch(url, { ...init, credentials: 'include', cache: 'no-store', signal: scope });
    const headers: Record<string, string> = {};
    if (method !== 'GET') {
      const csrfResponse = await send('/api/v1/csrf');
      if (!csrfResponse.ok) throw await failure(csrfResponse);
      const csrf = row(await csrfResponse.json(), ['token', 'headerName']);
      text(csrf.token);
      ensure(csrf.headerName === 'X-CSRF-TOKEN');
      headers['X-CSRF-TOKEN'] = csrf.token;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
    }
    scope.throwIfAborted();
    const response = await send(path, { method, headers, ...(body === undefined ? {} : { body }) });
    if (!response.ok) throw await failure(response);
    const value = await read(response);
    scope.throwIfAborted();
    return value;
  });
}
const examPath = (id: string) => {
  ensure(uuidPattern.test(id));
  return `/api/v1/me/taken-exams/${id.toLowerCase()}`;
};

/** Envia o texto do arquivo como está (sem reserializar): o digest do servidor reconhece o mesmo pacote. */
export const importTakenExam = (packageText: string, signal: AbortSignal) =>
  request(
    '/api/v1/me/taken-exams',
    signal,
    importTimeout,
    async (response) => {
      ensure(response.status === 200 || response.status === 201);
      return imported(await response.json(), response.status === 201);
    },
    'POST',
    packageText,
  );
export const listTakenExams = (signal: AbortSignal) =>
  request('/api/v1/me/taken-exams', signal, readTimeout, async (response) => {
    ensure(response.status === 200);
    return examList(await response.json());
  });
export const readTakenExam = (id: string, signal: AbortSignal) =>
  request(examPath(id), signal, readTimeout, async (response) => {
    ensure(response.status === 200);
    return report(await response.json(), id.toLowerCase());
  });
export const deleteTakenExam = (id: string, signal: AbortSignal) =>
  request(
    examPath(id),
    signal,
    readTimeout,
    (response) => {
      ensure(response.status === 204);
      return Promise.resolve();
    },
    'DELETE',
  );

const questionPath = (id: string) => {
  ensure(uuidPattern.test(id));
  return `/api/v1/me/exam-questions/${id.toLowerCase()}`;
};
/** Tamanho padrão da página de questões (o servidor aceita de 1 a 50). */
export const examQuestionPageSize = 20;

/** Filtros conferidos antes de montar a URL: nada fora do formato do contrato chega ao servidor. */
export function listExamQuestions(filters: ExamQuestionFilters, signal: AbortSignal) {
  const page = filters.page ?? 0;
  const size = filters.size ?? examQuestionPageSize;
  ensure(Number.isSafeInteger(page) && page >= 0 && Number.isSafeInteger(size) && size >= 1 && size <= 50);
  const params = new URLSearchParams();
  if (filters.examId) {
    ensure(uuidPattern.test(filters.examId));
    params.set('examId', filters.examId.toLowerCase());
  }
  for (const name of ['disciplineKey', 'subjectKey'] as const)
    if (filters[name]) {
      key(filters[name]);
      params.set(name, filters[name]);
    }
  if (filters.topicId) {
    ensure(topicIds.includes(filters.topicId));
    params.set('topicId', filters.topicId);
  }
  if (filters.outcome) {
    ensure(questionOutcomes.includes(filters.outcome));
    params.set('outcome', filters.outcome);
  }
  if (filters.notebook) {
    ensure(notebookStatuses.includes(filters.notebook));
    params.set('notebook', filters.notebook);
  }
  if (page !== 0) params.set('page', String(page));
  if (size !== examQuestionPageSize) params.set('size', String(size));
  const query = params.size ? `?${params.toString()}` : '';
  return request(`/api/v1/me/exam-questions${query}`, signal, readTimeout, async (response) => {
    ensure(response.status === 200);
    return questionPage(await response.json(), filters, page, size);
  });
}
export function readExamQuestion(id: string, signal: AbortSignal) {
  const path = questionPath(id);
  return request(path, signal, readTimeout, async (response) => {
    ensure(response.status === 200);
    const question = questionView(await response.json());
    ensure(sameId(question.id, id));
    return question;
  });
}
export function readExamImage(questionId: string, sha256: string, signal: AbortSignal) {
  ensure(sha256Pattern.test(sha256));
  const path = `${questionPath(questionId)}/images/${sha256}`;
  return request(path, signal, readTimeout, async (response) => {
    ensure(response.status === 200);
    return imageContent(await response.json(), sha256);
  });
}
/**
 * Nova tentativa (D5). `operationId` é gerado pelo cliente com `crypto.randomUUID()` e reaproveitado ao reenviar a
 * mesma resposta: o servidor devolve a correção original (200, `replayed`) sem registrar outra tentativa.
 */
export function retryExamQuestion(questionId: string, operationId: string, chosenLetter: string, signal: AbortSignal) {
  const path = `${questionPath(questionId)}/retries`;
  ensure(uuidPattern.test(operationId));
  letter(chosenLetter);
  return request(
    path,
    signal,
    readTimeout,
    async (response) => {
      ensure(response.status === 200 || response.status === 201);
      return retryOutcome(await response.json(), questionId, operationId, chosenLetter, response.status === 201);
    },
    'POST',
    JSON.stringify({ operationId: operationId.toLowerCase(), chosenLetter }),
  );
}
export const readExamDiagnosisOverview = (signal: AbortSignal) =>
  request('/api/v1/me/exam-diagnosis', signal, readTimeout, async (response) => {
    ensure(response.status === 200);
    return validateDiagnosisOverview(await response.json());
  });
/**
 * Plano calculado a cada consulta (nada é gravado). As entradas são conferidas no formato antes de montar a URL; a
 * faixa depende do relógio do servidor, que decide (400 `INVALID_REQUEST`). Sem provas: 409 `NO_EXAM_DATA`.
 */
export function readStudyPlan(examDate: string, minutesPerDay: number, signal: AbortSignal) {
  calendarDate(examDate);
  const { minMinutes, maxMinutes, block } = studyPlanLimits;
  ensure(
    Number.isSafeInteger(minutesPerDay) &&
      minutesPerDay >= minMinutes &&
      minutesPerDay <= maxMinutes &&
      minutesPerDay % block === 0,
  );
  const query = new URLSearchParams({ examDate, minutesPerDay: String(minutesPerDay) });
  return request(`/api/v1/me/exam-study-plan?${query.toString()}`, signal, readTimeout, async (response) => {
    ensure(response.status === 200);
    return studyPlan(await response.json(), examDate, minutesPerDay);
  });
}

const reasonMessages: Record<PackageRejectionReason, string> = {
  TOO_LARGE: 'O pacote passa dos limites de tamanho.',
  MALFORMED_JSON:
    'O arquivo não é um JSON válido em UTF-8 (sem BOM, sem campos repetidos e com até 32 níveis de profundidade).',
  UNEXPECTED_STRUCTURE:
    'A estrutura do pacote não é a esperada: há campo extra, ausente, nulo ou de tipo errado, ou o formato não é taken-exam-package/v1.',
  INVALID_CONTENT: 'Algum conteúdo está fora das regras do pacote: limites, chaves, catálogo, letras, datas ou textos.',
  MARKUP: 'Algum texto do pacote contém marcação (HTML ou semelhante), o que não é aceito.',
  INVALID_IMAGE:
    'Alguma imagem é inválida: Base64, tipo PNG/JPEG, SHA-256, referência ou limite de tamanho das imagens.',
  OUTCOME_MISMATCH: 'O resultado declarado de alguma questão não confere com o gabarito e as marcações.',
};
const catalogKind = (conflict: string) => {
  const [kind, name] = conflict.split(':');
  return `${kind === 'discipline' ? 'disciplina' : 'assunto'} “${name}”`;
};

/** A falha permite reenviar o mesmo arquivo (idempotente pelo digest) sem trocar nada. */
export function examErrorRetryable(error: unknown) {
  if (!(error instanceof ExamApiError))
    return !(error instanceof Error && error.message === 'Contrato de provas inválido');
  return error.status === 429 || error.status >= 500;
}

/**
 * A resposta de Refazer erradas pode ser reenviada com o mesmo `operationId` (D5): rede, tempo esgotado, 429, 5xx e
 * até uma resposta fora do contrato, que pode ter sido gravada. O servidor devolve a correção original sem duplicar.
 */
export function examRetryResendable(error: unknown) {
  return !(error instanceof ExamApiError) || error.status === 429 || error.status >= 500;
}

/** Operações de Minhas provas, para escolher o texto de cada falha. */
export type ExamAction =
  'import' | 'list' | 'read' | 'delete' | 'questions' | 'question' | 'image' | 'retry' | 'overview' | 'plan';
const questionActions: readonly ExamAction[] = ['questions', 'question', 'image', 'retry'];
const seconds = (value = 1) => `${value} segundo${value > 1 ? 's' : ''}`;

/** Mensagem em português para a falha; `action` muda o texto genérico (importar, listar, abrir, excluir, responder). */
export function examErrorMessage(error: unknown, action: ExamAction = 'import'): string {
  if (!(error instanceof ExamApiError)) {
    if (error instanceof Error && error.message === 'Contrato de provas inválido')
      return action === 'retry'
        ? 'O servidor respondeu num formato inesperado e a correção não foi exibida. Reenvie a mesma resposta: se ela já tiver sido registrada, não conta duas vezes.'
        : 'O servidor respondeu num formato inesperado. Nada foi exibido; tente de novo mais tarde.';
    return action === 'import'
      ? 'Não foi possível confirmar a importação (rede ou tempo esgotado). Reenvie o mesmo arquivo: se a prova já tiver sido gravada, ela será reconhecida sem duplicar.'
      : action === 'delete'
        ? 'Não foi possível confirmar a exclusão (rede ou tempo esgotado). Confira a lista antes de tentar de novo.'
        : action === 'retry'
          ? 'Não foi possível confirmar a resposta (rede ou tempo esgotado). Reenvie a mesma resposta: se ela já tiver sido registrada, a correção volta sem contar duas vezes.'
          : action === 'image'
            ? 'Não foi possível carregar a imagem agora (rede ou tempo esgotado).'
            : action === 'plan'
              ? 'Não foi possível montar o plano agora (rede ou tempo esgotado). Tente de novo.'
              : 'Não foi possível consultar Minhas provas agora (rede ou tempo esgotado). Tente de novo.';
  }
  const { status, code } = error;
  if (status === 401)
    return 'Sua sessão terminou. Entre de novo para usar Minhas provas; o conteúdo privado saiu da tela.';
  if (status === 403 && code === 'PASSWORD_CHANGE_REQUIRED')
    return 'Troque a senha do acesso administrativo antes de usar Minhas provas.';
  if (status === 403)
    return 'A proteção da sessão recusou a operação. Atualize a sessão e tente de novo; o conteúdo privado saiu da tela.';
  if (status === 404)
    return questionActions.includes(action)
      ? 'Questão não encontrada nesta conta. O conteúdo privado saiu da tela; confira sua sessão.'
      : 'Prova não encontrada nesta conta. O conteúdo privado saiu da tela; confira sua sessão.';
  if (status === 400 && code === 'INVALID_PACKAGE')
    return `${error.reason ? reasonMessages[error.reason] : 'O pacote foi recusado.'} Nada foi gravado. Rode o validate da skill para ver o detalhe e gere o pacote de novo.`;
  if (status === 400 && action === 'retry')
    return 'O servidor recusou a resposta: a letra não está entre as alternativas ou o pedido é inválido. Nada foi gravado.';
  if (status === 400 && action === 'plan')
    return 'O servidor recusou a data ou o tempo por dia: a prova precisa ser de amanhã até 180 dias depois de hoje (horário de Brasília), com 30 minutos a 12 horas de estudo por dia, em blocos de 15 minutos. Confira e tente de novo.';
  if (status === 400 && action === 'questions')
    return 'O servidor recusou os filtros ou a página pedida. Limpe os filtros e tente de novo.';
  if (status === 400 && (action === 'question' || action === 'image' || action === 'overview'))
    return 'O servidor recusou a consulta. Atualize a página e tente de novo.';
  if (status === 400) return 'O servidor recusou o pedido. Nada foi gravado.';
  if (status === 409 && code === 'NO_EXAM_DATA')
    return 'Importe ao menos uma prova em “Provas” para montar o plano de ação: ele é calculado com as suas provas e o caderno de erros.';
  if (status === 409 && code === 'EXAM_ALREADY_IMPORTED')
    return 'Você já importou uma prova com a mesma chave e conteúdo diferente. Para substituí-la, exclua a prova anterior e importe de novo.';
  if (status === 409 && code === 'CATALOG_CONFLICT')
    return `O pacote usa chaves que já existem nas suas provas com outro significado${
      error.conflicts.length ? `: ${error.conflicts.map(catalogKind).join(', ')}` : ''
    }. Use as mesmas definições das provas anteriores ou chaves novas. Nada foi gravado.`;
  if (status === 409 && code === 'EXAM_QUOTA_EXCEEDED')
    return 'Sua conta já tem 30 provas, o limite. Exclua uma prova para importar outra. Nada foi gravado.';
  if (status === 409 && code === 'QUESTION_VOIDED')
    return 'A banca anulou esta questão: ela não aceita nova tentativa. Nada foi gravado; siga para a próxima.';
  if (status === 409 && code === 'CONFLICT' && action === 'retry')
    return 'Esta operação já tinha sido usada com outra resposta. Nada foi gravado; escolha a alternativa e responda de novo.';
  if (status === 409) return 'O servidor recusou a operação por conflito. Nada foi gravado.';
  if (status === 413) return 'O arquivo passa de 12 MiB, o limite da importação. Nada foi gravado.';
  if (status === 415 && action === 'retry')
    return 'O servidor recusou o tipo do envio da resposta. Nada foi gravado; tente de novo mais tarde.';
  if (status === 415)
    return 'O servidor recusou o tipo do envio: o pacote precisa ser JSON em UTF-8, sem compressão. Nada foi gravado.';
  if (status === 429 && action === 'import')
    return `Há muitas importações em andamento agora. Tente de novo em ${seconds(error.retryAfter)}; reenviar o mesmo arquivo não duplica a prova.`;
  if (status === 429 && action === 'retry')
    return `Muitas requisições agora. Reenvie a mesma resposta em ${seconds(error.retryAfter)}: ela não conta duas vezes.`;
  if (status === 429) return `Muitas requisições agora. Tente de novo em ${seconds(error.retryAfter)}.`;
  return action === 'import'
    ? 'Serviço indisponível agora. Tente de novo: reenviar o mesmo arquivo não duplica a prova.'
    : action === 'retry'
      ? 'Serviço indisponível agora. Reenvie a mesma resposta: ela não conta duas vezes.'
      : 'Serviço indisponível agora. Tente de novo em instantes.';
}
