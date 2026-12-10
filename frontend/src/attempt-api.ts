import { uuidPattern as uuid } from './contract';
import { apiFetch, withAbortScope } from './http-client';
import { rejectionCode } from './password-change';
import type { Content, Detail } from './question-api';

export interface AttemptItem extends Detail {
  id: string;
  selectedAlternativeId: string | null;
}
export interface RunView {
  id: string;
  createdAt: string;
  finishedAt: string | null;
  version: number;
  items: AttemptItem[];
}
export interface AttemptView extends RunView {
  roleId: string;
}
export interface Composition {
  roleId: string;
  disciplines: { disciplineId: string; quantity: number; topicIds: string[] }[];
  useParameterizedQuestions?: boolean;
}
export interface Answer {
  commandId: string;
  expectedVersion: number;
  alternativeId: string | null;
}
// O desfecho é derivado no validador tardio (attempt-result-api): o bundle inicial não conhece o campo corretivo.
export type Outcome = 'correct' | 'wrong' | 'blank';
export interface Result {
  total: number;
  points: number;
  correct: number;
  wrong: number;
  blank: number;
  percentage: number;
  items: { item: AttemptItem; outcome: Outcome; correctAnswer: Content; explanation: Content }[];
}
export interface RunFinished {
  attempt: RunView;
  result: Result;
}
export interface Finished extends RunFinished {
  attempt: AttemptView;
}
export interface HistoryItem {
  id: string;
  roleId: string;
  createdAt: string;
  finishedAt: string | null;
  total: number;
  percentage: number | null;
}
export interface HistoryPage {
  items: HistoryItem[];
  page: number;
  size: number;
}
export class AttemptApiError extends Error {
  constructor(
    public status: number,
    public available: { disciplineId: string; available: number }[] = [],
    public code?: string,
  ) {
    super('Não foi possível confirmar a operação.');
  }
}
type Row = Record<string, unknown>;
export function ensure(ok: unknown): asserts ok {
  if (!ok) throw new Error('Contrato de tentativa inválido');
}
export function row(value: unknown, keys: string[]): Row {
  ensure(value && typeof value === 'object' && !Array.isArray(value));
  const r = value as Row;
  ensure(Object.keys(r).length === keys.length && keys.every((k) => k in r));
  return r;
}
function text(v: unknown): asserts v is string {
  ensure(typeof v === 'string' && !!v.trim());
}
export function id(v: unknown) {
  text(v);
  ensure(uuid.test(v));
}
function date(v: unknown) {
  text(v);
  ensure(Number.isFinite(Date.parse(v)));
}
export function number(v: unknown) {
  ensure(Number.isSafeInteger(v) && Number(v) >= 0);
}
export function list(v: unknown): asserts v is unknown[] {
  ensure(Array.isArray(v));
}
export function content(v: unknown) {
  const r = row(v, ['text', 'resources']);
  text(r.text);
  list(r.resources);
  r.resources.forEach((resource) => {
    const a = row(resource, ['path', 'mediaType', 'sha256', 'description']);
    Object.values(a).forEach(text);
    ensure(String(a.path).startsWith('assets/'));
  });
}
export function item(v: unknown) {
  const r = row(v, [
    'id',
    'questionId',
    'revisionId',
    'classification',
    'statement',
    'alternatives',
    'references',
    'selectedAlternativeId',
  ]);
  id(r.id);
  id(r.questionId);
  id(r.revisionId);
  content(r.statement);
  const c = row(r.classification, ['disciplineId', 'topicId', 'roleIds']);
  text(c.disciplineId);
  text(c.topicId);
  list(c.roleIds);
  c.roleIds.forEach(text);
  list(r.alternatives);
  ensure(r.alternatives.length >= 2);
  const ids: unknown[] = [];
  r.alternatives.forEach((o) => {
    const a = row(o, ['id', 'content']);
    id(a.id);
    content(a.content);
    ids.push(a.id);
  });
  ensure(
    new Set(ids).size === ids.length && (r.selectedAlternativeId === null || ids.includes(r.selectedAlternativeId)),
  );
  list(r.references);
  r.references.forEach((v) => {
    const a = row(v, ['name', 'url']);
    text(a.name);
    text(a.url);
    const u = new URL(a.url);
    ensure(['http:', 'https:'].includes(u.protocol) && !u.username && !u.password);
  });
}
export function validateRun(v: unknown, context: 'roleId' | 'topicId'): asserts v is RunView {
  const r = row(v, ['id', context, 'createdAt', 'finishedAt', 'version', 'items']);
  id(r.id);
  text(r[context]);
  date(r.createdAt);
  if (r.finishedAt !== null) date(r.finishedAt);
  number(r.version);
  list(r.items);
  ensure(r.items.length >= 1 && r.items.length <= 100);
  r.items.forEach(item);
  ensure(
    new Set(r.items.map((i) => (i as AttemptItem).id)).size === r.items.length &&
      new Set(r.items.map((i) => (i as AttemptItem).questionId)).size === r.items.length,
  );
}
export function validateAttempt(v: unknown): asserts v is AttemptView {
  validateRun(v, 'roleId');
}

function history(v: unknown): asserts v is HistoryPage {
  const r = row(v, ['items', 'page', 'size']);
  number(r.page);
  number(r.size);
  ensure(Number(r.size) >= 1 && Number(r.size) <= 100);
  list(r.items);
  r.items.forEach((v) => {
    const e = row(v, ['id', 'roleId', 'createdAt', 'finishedAt', 'total', 'percentage']);
    id(e.id);
    text(e.roleId);
    date(e.createdAt);
    number(e.total);
    if (e.finishedAt === null) ensure(e.percentage === null);
    else {
      date(e.finishedAt);
      ensure(typeof e.percentage === 'number' && e.percentage >= 0 && e.percentage <= 100);
    }
  });
}
function request<T>(
  path: string,
  signal: AbortSignal,
  validate: (v: unknown) => void | T | Promise<void | T>,
  method = 'GET',
  payload?: unknown,
): Promise<T> {
  return withAbortScope(signal, 5000, 'Operação interrompida', async (scope) => {
    const fetchJson = async (url: string, options: RequestInit = {}) => {
      scope.throwIfAborted();
      const response = await apiFetch(url, { ...options, credentials: 'include', cache: 'no-store', signal: scope });
      // Access is already denied by the headers; a missing/broken body must not retain private state.
      // Only a 403 reads a bounded body, to tell a pending ADM password change from a lost session.
      if (response.status === 403) throw new AttemptApiError(403, [], await rejectionCode(response));
      if ([401, 404].includes(response.status)) throw new AttemptApiError(response.status);
      const body: unknown = await response.json();
      scope.throwIfAborted();
      if (!response.ok) {
        const available =
          typeof body === 'object' && body && 'available' in body && Array.isArray(body.available)
            ? (body.available as unknown[]).filter(
                (a): a is { disciplineId: string; available: number } =>
                  typeof a === 'object' &&
                  a !== null &&
                  'disciplineId' in a &&
                  typeof a.disciplineId === 'string' &&
                  'available' in a &&
                  Number.isSafeInteger(a.available) &&
                  (a.available as number) >= 0,
              )
            : [];
        const code =
          typeof body === 'object' &&
          body &&
          'error' in body &&
          typeof body.error === 'string' &&
          /^[A-Z][A-Z0-9_]*$/.test(body.error)
            ? body.error
            : undefined;
        throw new AttemptApiError(response.status, available, code);
      }
      return body;
    };
    const headers: Record<string, string> = {};
    if (method !== 'GET') {
      const csrf = row(await fetchJson('/api/v1/csrf'), ['token', 'headerName']);
      text(csrf.token);
      ensure(csrf.headerName === 'X-CSRF-TOKEN');
      headers[csrf.headerName] = csrf.token;
      headers['Content-Type'] = 'application/json';
    }
    const body = await fetchJson(path, {
      method,
      headers,
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const projected = await validate(body);
    scope.throwIfAborted();
    return (projected === undefined ? body : projected) as T;
  });
}
const attemptPath = (id: string) => {
  ensure(uuid.test(id));
  return `/api/v1/attempts/${id}`;
};
export const createAttempt = (composition: Composition, commandId: string, signal: AbortSignal) =>
  request<AttemptView>('/api/v1/attempts', signal, validateAttempt, 'POST', { ...composition, commandId });
export const readAttempt = (id: string, signal: AbortSignal) =>
  request<AttemptView>(attemptPath(id), signal, (v) => {
    validateAttempt(v);
    ensure(v.id === id);
  });
export const saveAnswer = (id: string, itemId: string, answer: Answer, signal: AbortSignal) =>
  request<AttemptView>(
    `${attemptPath(id)}/answers/${encodeURIComponent(itemId)}`,
    signal,
    (v) => {
      validateAttempt(v);
      ensure(
        v.id === id &&
          v.version === answer.expectedVersion + 1 &&
          v.finishedAt === null &&
          v.items.some((i) => i.id === itemId && i.selectedAlternativeId === answer.alternativeId),
      );
    },
    'PUT',
    answer,
  );
export const finishAttempt = (id: string, commandId: string, expectedVersion: number, signal: AbortSignal) =>
  request<Finished>(
    `${attemptPath(id)}/finish`,
    signal,
    async (v) => {
      const validator: typeof import('./attempt-result-api') = await import('./attempt-result-api');
      return validator.finished(v, id, expectedVersion);
    },
    'POST',
    { commandId, expectedVersion },
  );
export const attemptResult = (id: string, signal: AbortSignal) =>
  request<Result>(`${attemptPath(id)}/result`, signal, async (v) => {
    const validator: typeof import('./attempt-result-api') = await import('./attempt-result-api');
    return validator.result(v);
  });
export const attemptHistory = (page: number, signal: AbortSignal) =>
  request<HistoryPage>(`/api/v1/me/attempts?page=${page}&size=20`, signal, (v) => {
    history(v);
    ensure(v.page === page && v.size === 20);
  });

// Transporte substituível: mesma fila/invariantes, recursos HTTP próprios por modalidade.
export interface RunTransport {
  read: (id: string, signal: AbortSignal) => Promise<RunView>;
  save: (id: string, itemId: string, answer: Answer, signal: AbortSignal) => Promise<RunView>;
  finish: (id: string, commandId: string, expectedVersion: number, signal: AbortSignal) => Promise<RunFinished>;
  result: (id: string, signal: AbortSignal) => Promise<Result>;
}
export interface AttemptTransport extends RunTransport {
  read: typeof readAttempt;
  save: typeof saveAnswer;
  finish: typeof finishAttempt;
  result: typeof attemptResult;
}
export { request as attemptRequest };
