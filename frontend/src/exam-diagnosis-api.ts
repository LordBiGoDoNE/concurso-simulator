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
const keyPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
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
function instant(v: unknown) {
  ensure(typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v)));
}

function counts(v: unknown): TakenExamCounts {
  const c = row(v, ['correct', 'wrong', 'blank', 'annulled', 'voided', 'assessed', 'percentage']);
  ['correct', 'wrong', 'blank', 'annulled', 'voided', 'assessed'].forEach((k) => count(c[k]));
  const value = c as unknown as TakenExamCounts;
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
type Tally = Pick<TakenExamCounts, 'correct' | 'wrong' | 'blank' | 'annulled' | 'voided'>;
const sameCounts = (a: Tally, b: Tally) =>
  (['correct', 'wrong', 'blank', 'annulled', 'voided'] as const).every((k) => a[k] === b[k]);
function sumCounts(list: TakenExamCounts[]): Tally {
  return list.reduce(
    (s, c) => ({
      correct: s.correct + c.correct,
      wrong: s.wrong + c.wrong,
      blank: s.blank + c.blank,
      annulled: s.annulled + c.annulled,
      voided: s.voided + c.voided,
    }),
    { correct: 0, wrong: 0, blank: 0, annulled: 0, voided: 0 },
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

/** Mensagem em português para a falha; `action` muda o texto genérico (importar, listar, abrir, excluir). */
export function examErrorMessage(error: unknown, action: 'import' | 'list' | 'read' | 'delete' = 'import'): string {
  if (!(error instanceof ExamApiError)) {
    if (error instanceof Error && error.message === 'Contrato de provas inválido')
      return 'O servidor respondeu num formato inesperado. Nada foi exibido; tente de novo mais tarde.';
    return action === 'import'
      ? 'Não foi possível confirmar a importação (rede ou tempo esgotado). Reenvie o mesmo arquivo: se a prova já tiver sido gravada, ela será reconhecida sem duplicar.'
      : action === 'delete'
        ? 'Não foi possível confirmar a exclusão (rede ou tempo esgotado). Confira a lista antes de tentar de novo.'
        : 'Não foi possível consultar Minhas provas agora (rede ou tempo esgotado). Tente de novo.';
  }
  const { status, code } = error;
  if (status === 401)
    return 'Sua sessão terminou. Entre de novo para usar Minhas provas; o conteúdo privado saiu da tela.';
  if (status === 403 && code === 'PASSWORD_CHANGE_REQUIRED')
    return 'Troque a senha do acesso administrativo antes de usar Minhas provas.';
  if (status === 403)
    return 'A proteção da sessão recusou a operação. Atualize a sessão e tente de novo; o conteúdo privado saiu da tela.';
  if (status === 404) return 'Prova não encontrada nesta conta. O conteúdo privado saiu da tela; confira sua sessão.';
  if (status === 400 && code === 'INVALID_PACKAGE')
    return `${error.reason ? reasonMessages[error.reason] : 'O pacote foi recusado.'} Nada foi gravado. Rode o validate da skill para ver o detalhe e gere o pacote de novo.`;
  if (status === 400) return 'O servidor recusou o pedido. Nada foi gravado.';
  if (status === 409 && code === 'EXAM_ALREADY_IMPORTED')
    return 'Você já importou uma prova com a mesma chave e conteúdo diferente. Para substituí-la, exclua a prova anterior e importe de novo.';
  if (status === 409 && code === 'CATALOG_CONFLICT')
    return `O pacote usa chaves que já existem nas suas provas com outro significado${
      error.conflicts.length ? `: ${error.conflicts.map(catalogKind).join(', ')}` : ''
    }. Use as mesmas definições das provas anteriores ou chaves novas. Nada foi gravado.`;
  if (status === 409 && code === 'EXAM_QUOTA_EXCEEDED')
    return 'Sua conta já tem 30 provas, o limite. Exclua uma prova para importar outra. Nada foi gravado.';
  if (status === 409) return 'O servidor recusou a operação por conflito. Nada foi gravado.';
  if (status === 413) return 'O arquivo passa de 12 MiB, o limite da importação. Nada foi gravado.';
  if (status === 415)
    return 'O servidor recusou o tipo do envio: o pacote precisa ser JSON em UTF-8, sem compressão. Nada foi gravado.';
  if (status === 429)
    return `Há muitas importações em andamento agora. Tente de novo em ${error.retryAfter ?? 1} segundo${
      (error.retryAfter ?? 1) > 1 ? 's' : ''
    }; reenviar o mesmo arquivo não duplica a prova.`;
  return action === 'import'
    ? 'Serviço indisponível agora. Tente de novo: reenviar o mesmo arquivo não duplica a prova.'
    : 'Serviço indisponível agora. Tente de novo em instantes.';
}
