import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  examErrorMessage,
  listExamQuestions,
  notebookStatuses,
  questionOutcomes,
  type ExamQuestionFilters,
  type ExamQuestionPage,
  type NotebookStatus,
  type QuestionOutcome,
} from './exam-diagnosis-api';
import type { ExamAccessLost } from './ExamDiagnosisView';
import ExamQuestionCard, { notebookLabels, outcomeLabels } from './ExamQuestionCard';
import { lessons } from './study-catalog';
import { useExamCatalog, type ExamCatalog } from './useExamCatalog';
import './styles/exam-questions.css';

type LocalFilters = Required<Pick<ExamQuestionFilters, 'disciplineKey' | 'subjectKey' | 'topicId'>> & {
  outcome: QuestionOutcome | '';
  notebook: NotebookStatus | '';
};
const noFilters: LocalFilters = { disciplineKey: '', subjectKey: '', topicId: '', outcome: '', notebook: '' };
type Results =
  { key: string; phase: 'ready'; page: ExamQuestionPage } | { key: string; phase: 'error'; message: string };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const topicTitle = (id: string) => lessons.find((t) => t.id === id)?.title;

/** Prova do filtro: vale o parâmetro `prova` do endereço; uma prova fora da lista ainda aparece como opção. */
export function ExamSelect({
  id,
  examId,
  catalog,
  onExamChange,
}: {
  id: string;
  examId?: string;
  catalog: ExamCatalog | null;
  onExamChange: (examId: string | undefined) => void;
}) {
  const exams = catalog?.exams ?? [];
  return (
    <div className="exam-filter">
      <label htmlFor={id}>Prova</label>
      <select
        id={id}
        value={examId ?? ''}
        disabled={!catalog}
        onChange={(event) => onExamChange(event.target.value || undefined)}
      >
        <option value="">Todas as provas</option>
        {exams.map((exam) => (
          <option key={exam.id} value={exam.id}>
            {exam.title} ({exam.year})
          </option>
        ))}
        {examId && !exams.some((exam) => exam.id === examId) && (
          <option value={examId}>Prova indicada no endereço</option>
        )}
      </select>
    </div>
  );
}

/**
 * Seção "Questões de provas" (exam-notebook): todas as questões importadas pela conta, com filtros e paginação de
 * 20 itens. A prova do filtro é o parâmetro `prova` do endereço (`#/provas?secao=questoes&prova=…`); os demais
 * filtros ficam só na tela. Trocar filtro ou página cancela a consulta anterior.
 */
export default function ExamQuestionList({
  examId,
  onExamChange,
  onAccessLost,
}: {
  examId?: string;
  onExamChange: (examId: string | undefined) => void;
  onAccessLost: ExamAccessLost;
}) {
  const catalog = useExamCatalog(onAccessLost);
  const [filters, setFilters] = useState<LocalFilters>(noFilters);
  const filterKey = JSON.stringify({ examId: examId ?? '', ...filters });
  const [pageState, setPageState] = useState({ key: filterKey, page: 0 });
  const page = pageState.key === filterKey ? pageState.page : 0;
  const [retry, setRetry] = useState(0);
  const [results, setResults] = useState<Results | null>(null);
  const requestKey = `${filterKey}:${page}:${retry}`;
  const title = useRef<HTMLHeadingElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const pageMoved = useRef(false);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;

  useLayoutEffect(() => title.current?.focus(), []);
  useEffect(() => {
    const controller = new AbortController();
    const request: ExamQuestionFilters = { page };
    if (examId) request.examId = examId;
    if (filters.disciplineKey) request.disciplineKey = filters.disciplineKey;
    if (filters.subjectKey) request.subjectKey = filters.subjectKey;
    if (filters.topicId) request.topicId = filters.topicId;
    if (filters.outcome) request.outcome = filters.outcome;
    if (filters.notebook) request.notebook = filters.notebook;
    listExamQuestions(request, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setResults({ key: requestKey, phase: 'ready', page: value });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || lost.current(error, 'questions')) return;
        setResults({ key: requestKey, phase: 'error', message: examErrorMessage(error, 'questions') });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- requestKey resume prova, filtros, página e nova tentativa.
  }, [requestKey]);
  const current = results?.key === requestKey ? results : null;
  useLayoutEffect(() => {
    if (current && pageMoved.current) {
      pageMoved.current = false;
      resultsHeading.current?.focus();
    }
  }, [current]);

  const overview = catalog.value?.overview.diagnosis;
  const disciplines = overview?.disciplines ?? [];
  const subjects = (overview?.subjects ?? []).filter(
    (s) => !filters.disciplineKey || s.disciplineKey === filters.disciplineKey,
  );
  const topics = [
    ...new Set((overview?.subjects ?? []).flatMap((s) => (s.canonicalTopicId ? [s.canonicalTopicId] : []))),
  ].sort();
  const update = (patch: Partial<LocalFilters>) => setFilters((previous) => ({ ...previous, ...patch }));
  const goTo = (next: number) => {
    pageMoved.current = true;
    setPageState({ key: filterKey, page: next });
  };
  const ready = current?.phase === 'ready' ? current.page : null;
  const pages = ready ? Math.max(1, Math.ceil(ready.total / ready.size)) : 1;
  const filtered = !!examId || Object.values(filters).some(Boolean);

  return (
    <section className="exam-questions" aria-labelledby="exam-questions-title">
      <h3 id="exam-questions-title" ref={title} tabIndex={-1}>
        Questões de provas
      </h3>
      <p className="exam-meta">
        Todas as questões das provas que você importou, da importação mais recente para a mais antiga. Nas questões
        pendentes do caderno de erros, o gabarito e a resolução aparecem só depois que você responde de novo em “Refazer
        erradas”.
      </p>
      <form className="exam-filters" aria-label="Filtros das questões" onSubmit={(e) => e.preventDefault()}>
        <ExamSelect id="exam-questions-exam" examId={examId} catalog={catalog.value} onExamChange={onExamChange} />
        <div className="exam-filter">
          <label htmlFor="exam-questions-discipline">Disciplina</label>
          <select
            id="exam-questions-discipline"
            value={filters.disciplineKey}
            disabled={!catalog.value}
            onChange={(event) => {
              const disciplineKey = event.target.value;
              const subject = overview?.subjects.find((s) => s.key === filters.subjectKey);
              update({
                disciplineKey,
                subjectKey:
                  subject && disciplineKey && subject.disciplineKey !== disciplineKey ? '' : filters.subjectKey,
              });
            }}
          >
            <option value="">Todas as disciplinas</option>
            {disciplines.map((d) => (
              <option key={d.key} value={d.key}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="exam-filter">
          <label htmlFor="exam-questions-subject">Assunto da prova</label>
          <select
            id="exam-questions-subject"
            value={filters.subjectKey}
            disabled={!catalog.value}
            onChange={(event) => update({ subjectKey: event.target.value })}
          >
            <option value="">Todos os assuntos</option>
            {subjects.map((s) => (
              <option key={s.key} value={s.key}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="exam-filter">
          <label htmlFor="exam-questions-topic">Assunto do app</label>
          <select
            id="exam-questions-topic"
            value={filters.topicId}
            disabled={!catalog.value}
            onChange={(event) => update({ topicId: event.target.value })}
          >
            <option value="">Todos os assuntos do app</option>
            {topics.map((id) => (
              <option key={id} value={id}>
                {id}
                {topicTitle(id) ? ` — ${topicTitle(id)}` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="exam-filter">
          <label htmlFor="exam-questions-outcome">Resultado na prova</label>
          <select
            id="exam-questions-outcome"
            value={filters.outcome}
            onChange={(event) => update({ outcome: event.target.value as QuestionOutcome | '' })}
          >
            <option value="">Todos os resultados</option>
            {questionOutcomes.map((o) => (
              <option key={o} value={o}>
                {outcomeLabels[o]}
              </option>
            ))}
          </select>
        </div>
        <div className="exam-filter">
          <label htmlFor="exam-questions-notebook">Caderno de erros</label>
          <select
            id="exam-questions-notebook"
            value={filters.notebook}
            onChange={(event) => update({ notebook: event.target.value as NotebookStatus | '' })}
          >
            <option value="">Todas as situações</option>
            {notebookStatuses.map((n) => (
              <option key={n} value={n}>
                {notebookLabels[n]}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="secondary"
          disabled={!filtered}
          onClick={() => {
            setFilters(noFilters);
            if (examId) onExamChange(undefined);
          }}
        >
          Limpar filtros
        </button>
      </form>
      {catalog.error && (
        <div className="exam-inline-failure">
          <p role="alert">{catalog.error} As opções de prova, disciplina e assunto ficam indisponíveis.</p>
          <button className="secondary" onClick={catalog.reload}>
            Carregar as opções de novo
          </button>
        </div>
      )}

      <p role="status" aria-live="polite" className="exam-meta">
        {!current ? 'Carregando questões…' : ''}
      </p>
      {current?.phase === 'error' && (
        <div className="exam-inline-failure">
          <p role="alert">{current.message}</p>
          <button onClick={() => setRetry((v) => v + 1)}>Tentar de novo</button>
        </div>
      )}
      {ready && (
        <>
          <h4 id="exam-questions-results" ref={resultsHeading} tabIndex={-1} className="exam-results-title">
            {ready.total === 0
              ? filtered
                ? 'Nenhuma questão com estes filtros.'
                : 'Nenhuma questão importada ainda.'
              : `${plural(ready.total, 'questão encontrada', 'questões encontradas')} · página ${ready.page + 1} de ${pages}`}
          </h4>
          {ready.total === 0 && !filtered && <p>Importe uma prova na aba “Provas” para ver as questões aqui.</p>}
          {ready.items.length > 0 && (
            <ul className="exam-question-list">
              {ready.items.map((question) => (
                <li key={question.id}>
                  <ExamQuestionCard question={question} onAccessLost={onAccessLost} />
                </li>
              ))}
            </ul>
          )}
          {(pages > 1 || ready.page > 0) && (
            <nav className="exam-pagination" aria-label="Páginas das questões">
              <button className="secondary" disabled={page === 0} onClick={() => goTo(page - 1)}>
                Página anterior
              </button>
              <span>
                Página {ready.page + 1} de {pages}
              </span>
              <button className="secondary" disabled={page + 1 >= pages} onClick={() => goTo(page + 1)}>
                Próxima página
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
