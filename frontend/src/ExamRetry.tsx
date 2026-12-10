import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ExamApiError,
  examErrorMessage,
  examRetryResendable,
  listExamQuestions,
  retryExamQuestion,
  type ExamQuestionView,
  type ExamRetryOutcome,
} from './exam-diagnosis-api';
import { AnswerKeyBadge, type ExamAccessLost } from './ExamDiagnosisView';
import { originalMark, questionContext } from './ExamQuestionCard';
import { ExamSelect } from './ExamQuestionList';
import { ExamSourcePhotos, ExamText } from './ExamImage';
import { useExamCatalog, type ExamCatalog } from './useExamCatalog';
import './styles/attempt.css';
import './styles/exam-questions.css';

/** Pendentes por rodada: a maior página que o servidor aceita. */
const roundSize = 50;
type Round = {
  key: string;
  items: ExamQuestionView[];
  /** Há pendentes depois das que já foram carregadas nesta rodada. */
  hasMore: boolean;
  index: number;
  /** Questões da rodada que saíram das pendentes (acertadas ou anuladas pela banca). */
  left: string[];
  tally: { correct: number; wrong: number; skipped: number };
};
type Phase =
  | { kind: 'choosing' }
  | { kind: 'sending' }
  | { kind: 'failed'; message: string; resendable: boolean; voided: boolean }
  | { kind: 'answered'; outcome: ExamRetryOutcome };
/** Resposta em andamento: `send` guarda o `operationId` e a letra enviados, reaproveitados ao reenviar. */
type Answer = {
  position: string;
  choice: string | null;
  send: { operationId: string; letter: string } | null;
  phase: Phase;
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function NotebookProgress({ catalog }: { catalog: ExamCatalog }) {
  const { diagnosis, notebook } = catalog.overview;
  const names = new Map(diagnosis.subjects.map((s) => [s.key, s]));
  return (
    <div className="exam-notebook-summary">
      <p>
        Caderno de erros de todas as suas provas: <strong>{notebook.pending}</strong>{' '}
        {notebook.pending === 1 ? 'pendente' : 'pendentes'} e <strong>{notebook.resolved}</strong>{' '}
        {notebook.resolved === 1 ? 'resolvida' : 'resolvidas'}. O diagnóstico consolidado completo, com acertos e erros
        por disciplina e assunto, fica em Provas.
      </p>
      {notebook.subjects.length > 0 && (
        <details className="exam-howto">
          <summary>Progresso por assunto</summary>
          <div className="exam-table" role="region" aria-label="Progresso do caderno por assunto" tabIndex={0}>
            <table className="exam-notebook-table">
              <caption>Caderno de erros por assunto, na ordem de prioridade do diagnóstico</caption>
              <thead>
                <tr>
                  <th scope="col">Assunto</th>
                  <th scope="col">Pendentes</th>
                  <th scope="col">Resolvidas</th>
                </tr>
              </thead>
              <tbody>
                {notebook.subjects.map((s) => {
                  const subject = names.get(s.key)!;
                  return (
                    <tr key={s.key}>
                      <th scope="row">
                        {subject.canonicalTopicId ? `${subject.canonicalTopicId} — ` : ''}
                        {subject.name}
                      </th>
                      <td>{s.pending}</td>
                      <td>{s.resolved}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * Seção "Refazer erradas" (exam-notebook): percorre as questões pendentes do caderno em sequência, com filtro
 * opcional de prova (parâmetro `prova` do endereço) e de assunto. A correção é do servidor e o gabarito só aparece
 * depois da resposta. O `operationId` (`crypto.randomUUID()`) é mantido ao reenviar a mesma resposta depois de falha
 * de rede, 429 ou 5xx (o servidor devolve a correção original) e renovado a cada nova tentativa.
 */
export default function ExamRetry({
  examId,
  initialSubjectKey = '',
  onExamChange,
  onAccessLost,
}: {
  examId?: string;
  /** Assunto do filtro ao abrir (link do caderno no plano de ação); depois o filtro é só da tela. */
  initialSubjectKey?: string;
  onExamChange: (examId: string | undefined) => void;
  onAccessLost: ExamAccessLost;
}) {
  const [refresh, setRefresh] = useState(0);
  const catalog = useExamCatalog(onAccessLost, refresh);
  const [subjectKey, setSubjectKey] = useState(initialSubjectKey);
  const [restart, setRestart] = useState(0);
  const roundKey = `${examId ?? ''}|${subjectKey}|${restart}`;
  const [round, setRound] = useState<Round | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ key: string; message: string } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;
  const request = useRef<AbortController | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const correctionHeading = useRef<HTMLHeadingElement>(null);
  const failure = useRef<HTMLParagraphElement>(null);
  const endHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const filters = () => ({
    notebook: 'PENDING' as const,
    size: roundSize,
    ...(examId ? { examId } : {}),
    ...(subjectKey ? { subjectKey } : {}),
  });

  useLayoutEffect(() => title.current?.focus(), []);
  useEffect(() => {
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setLoadingMore(false);
    listExamQuestions({ ...filters(), page: 0 }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setRound({
          key: roundKey,
          items: page.items,
          hasMore: page.items.length < page.total,
          index: 0,
          left: [],
          tally: { correct: 0, wrong: 0, skipped: 0 },
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || lost.current(error, 'questions')) return;
        setLoadFailure({ key: roundKey, message: examErrorMessage(error, 'questions') });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roundKey resume prova, assunto e recomeço da rodada.
  }, [roundKey]);
  useEffect(() => () => request.current?.abort(), []);

  const current = round?.key === roundKey ? round : null;
  const failed = !current && loadFailure?.key === roundKey ? loadFailure : null;
  const item = current && current.index < current.items.length ? current.items[current.index] : null;
  const position = current ? `${roundKey}:${current.index}` : '';
  const state: Answer =
    answer?.position === position ? answer : { position, choice: null, send: null, phase: { kind: 'choosing' } };

  useLayoutEffect(() => {
    if (!moved.current || !position) return;
    moved.current = false;
    (item ? questionHeading : endHeading).current?.focus();
  }, [position, item]);
  useLayoutEffect(() => {
    if (state.phase.kind === 'answered') correctionHeading.current?.focus();
    if (state.phase.kind === 'failed') failure.current?.focus();
  }, [state.phase.kind]);

  async function submit(resend: boolean) {
    if (!item || !current) return;
    const send = resend && state.send ? state.send : { operationId: crypto.randomUUID(), letter: state.choice ?? '' };
    if (!send.letter) return;
    const at = position;
    setAnswer({ ...state, send, phase: { kind: 'sending' } });
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    try {
      const outcome = await retryExamQuestion(item.id, send.operationId, send.letter, controller.signal);
      if (controller.signal.aborted) return;
      setAnswer({ position: at, choice: send.letter, send, phase: { kind: 'answered', outcome } });
      setRound((r) =>
        r && r.key === current.key
          ? {
              ...r,
              left: outcome.notebook === 'PENDING' ? r.left : [...r.left, item.id],
              tally: {
                ...r.tally,
                correct: r.tally.correct + (outcome.correct ? 1 : 0),
                wrong: r.tally.wrong + (outcome.correct ? 0 : 1),
              },
            }
          : r,
      );
      setRefresh((v) => v + 1);
    } catch (error) {
      if (controller.signal.aborted || lost.current(error, 'retry')) return;
      const resendable = examRetryResendable(error);
      const voided = error instanceof ExamApiError && error.code === 'QUESTION_VOIDED';
      if (voided) setRound((r) => (r && r.key === current.key ? { ...r, left: [...r.left, item.id] } : r));
      setAnswer({
        position: at,
        // Sem reenvio possível, a próxima resposta é uma nova tentativa, com novo operationId.
        choice: send.letter,
        send: resendable ? send : null,
        phase: { kind: 'failed', message: examErrorMessage(error, 'retry'), resendable, voided },
      });
    }
  }
  function advance(skipped: boolean) {
    request.current?.abort();
    moved.current = true;
    setRound((r) =>
      r
        ? {
            ...r,
            index: r.index + 1,
            tally: skipped ? { ...r.tally, skipped: r.tally.skipped + 1 } : r.tally,
          }
        : r,
    );
  }
  /**
   * Próximas pendentes: as acertadas saíram da lista do servidor e as que continuam pendentes vêm antes das ainda não
   * vistas (mesma ordem), então a busca começa na página delas e descarta as já vistas.
   */
  async function loadMore() {
    if (!current) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setLoadingMore(true);
    setLoadFailure(null);
    const seen = new Set(current.items.map((q) => q.id));
    const stillPending = current.items.length - current.left.length;
    try {
      let page = Math.floor(stillPending / roundSize);
      let fresh: ExamQuestionView[] = [];
      let hasMore = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        const result = await listExamQuestions({ ...filters(), page }, controller.signal);
        fresh = result.items.filter((q) => !seen.has(q.id));
        hasMore = (page + 1) * roundSize < result.total;
        if (fresh.length || !hasMore) break;
        page++;
      }
      if (controller.signal.aborted) return;
      moved.current = true;
      setRound((r) =>
        r && r.key === current.key ? { ...r, items: [...r.items, ...fresh], hasMore: hasMore && !!fresh.length } : r,
      );
    } catch (error) {
      if (controller.signal.aborted || lost.current(error, 'questions')) return;
      setLoadFailure({ key: `${roundKey}:more`, message: examErrorMessage(error, 'questions') });
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }

  const notebookSubjects = catalog.value?.overview.notebook.subjects ?? [];
  const subjectNames = new Map((catalog.value?.overview.diagnosis.subjects ?? []).map((s) => [s.key, s.name]));
  const filtered = !!examId || !!subjectKey;
  const phase = state.phase;
  const outcome = phase.kind === 'answered' ? phase.outcome : null;
  const locked =
    phase.kind === 'sending' ||
    phase.kind === 'answered' ||
    (phase.kind === 'failed' && (!!state.send || phase.voided));

  return (
    <section className="exam-retry" aria-labelledby="exam-retry-title">
      <h3 id="exam-retry-title" ref={title} tabIndex={-1}>
        Refazer erradas
      </h3>
      <p className="exam-meta">
        Responda de novo às questões pendentes do caderno de erros (erradas, em branco e com dupla marcação). O servidor
        corrige cada resposta; a questão sai das pendentes quando você acerta. O resultado original da prova não muda.
      </p>
      {catalog.value && <NotebookProgress catalog={catalog.value} />}
      {catalog.error && (
        <div className="exam-inline-failure">
          <p role="alert">{catalog.error} O progresso do caderno e os filtros ficam indisponíveis.</p>
          <button className="secondary" onClick={catalog.reload}>
            Carregar o progresso de novo
          </button>
        </div>
      )}
      <form className="exam-filters" aria-label="Filtros de Refazer erradas" onSubmit={(e) => e.preventDefault()}>
        <ExamSelect id="exam-retry-exam" examId={examId} catalog={catalog.value} onExamChange={onExamChange} />
        <div className="exam-filter">
          <label htmlFor="exam-retry-subject">Assunto da prova</label>
          <select
            id="exam-retry-subject"
            value={subjectKey}
            disabled={!catalog.value}
            onChange={(event) => setSubjectKey(event.target.value)}
          >
            <option value="">Todos os assuntos</option>
            {notebookSubjects.map((s) => (
              <option key={s.key} value={s.key}>
                {subjectNames.get(s.key)} ({plural(s.pending, 'pendente', 'pendentes')})
              </option>
            ))}
          </select>
        </div>
      </form>

      <p role="status" aria-live="polite" className="exam-meta">
        {!current && !failed
          ? 'Carregando as questões pendentes…'
          : phase.kind === 'sending'
            ? 'Enviando sua resposta…'
            : ''}
      </p>
      {failed && (
        <div className="exam-inline-failure">
          <p role="alert">{failed.message}</p>
          <button onClick={() => setRestart((v) => v + 1)}>Tentar de novo</button>
        </div>
      )}
      {current && current.items.length === 0 && (
        <div className="exam-retry-empty">
          <h4>
            {filtered ? 'Nenhuma questão pendente com estes filtros.' : 'Nenhuma questão pendente no caderno de erros.'}
          </h4>
          <p>
            {filtered
              ? 'Escolha outra prova ou outro assunto, ou limpe os filtros.'
              : 'Quando você importar uma prova com erros, brancos ou duplas marcações, elas aparecem aqui.'}
          </p>
          {filtered && (
            <button
              className="secondary"
              onClick={() => {
                setSubjectKey('');
                if (examId) onExamChange(undefined);
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
      )}

      {current && item && (
        <div className="question-card exam-retry-card">
          <div className="exam-retry-progress">
            <label htmlFor="exam-retry-progress">
              Questão {current.index + 1} de {current.items.length} nesta rodada
              {current.hasMore ? ' (há mais pendentes depois dela)' : ''}
            </label>
            <progress id="exam-retry-progress" value={current.index} max={current.items.length} />
          </div>
          <h4 ref={questionHeading} tabIndex={-1}>
            Questão {item.number} · {item.examTitle}
          </h4>
          <p className="exam-meta">{questionContext(item)}</p>
          <p className="exam-meta">{originalMark(item)}</p>
          <ExamText text={item.statement} />
          <fieldset className="attempt-options" disabled={locked}>
            <legend>Escolha uma alternativa</legend>
            {item.alternatives.map((alternative) => {
              const chosen = state.choice === alternative.letter;
              const correct = outcome?.correctLetter === alternative.letter;
              const className = outcome
                ? [correct && 'exam-retry-correct', chosen && !correct && 'exam-retry-wrong'].filter(Boolean).join(' ')
                : chosen
                  ? 'selected'
                  : undefined;
              return (
                <label key={alternative.letter} className={className || undefined}>
                  <input
                    type="radio"
                    name={`exam-retry-${item.id}`}
                    checked={chosen}
                    onChange={() => setAnswer({ ...state, choice: alternative.letter })}
                  />
                  <span className="option-letter" aria-hidden="true">
                    {alternative.letter}
                  </span>
                  <span>
                    <span className="sr-only">{alternative.letter}. </span>
                    <ExamText text={alternative.text} />
                    {outcome && (correct || chosen) && (
                      <span className="exam-alternative-tags">
                        {chosen && <span className="exam-tag">Sua resposta</span>}
                        {correct && <span className="exam-tag exam-tag-key">Resposta correta</span>}
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
          </fieldset>

          {phase.kind === 'failed' && (
            <div className="exam-inline-failure">
              <p role="alert" ref={failure} tabIndex={-1}>
                {phase.message}
              </p>
              {phase.resendable && (
                <button onClick={() => void submit(true)}>Reenviar a mesma resposta ({state.send?.letter})</button>
              )}
            </div>
          )}
          {outcome ? (
            <div className={`exam-correction exam-correction-${outcome.correct ? 'correct' : 'wrong'}`}>
              <h5 ref={correctionHeading} tabIndex={-1}>
                {outcome.correct ? 'Você acertou!' : 'Ainda não foi desta vez.'}
              </h5>
              <p>
                {outcome.correct
                  ? `A resposta correta é a letra ${outcome.correctLetter}. `
                  : `Você respondeu ${outcome.chosenLetter}; a resposta correta é a letra ${outcome.correctLetter}. `}
                {outcome.notebook === 'RESOLVED'
                  ? outcome.correct
                    ? 'A questão saiu das pendentes do caderno de erros.'
                    : 'A questão continua resolvida, porque você já tinha acertado antes.'
                  : outcome.notebook === 'PENDING'
                    ? 'A questão continua pendente no caderno de erros.'
                    : 'A questão está fora do caderno de erros.'}
              </p>
              {outcome.replayed && (
                <p className="exam-meta">Esta resposta já tinha sido registrada; esta é a correção original.</p>
              )}
              <AnswerKeyBadge source={item.answerKeySource} />
              <h5>Resolução</h5>
              {outcome.resolution ? (
                <ExamText text={outcome.resolution} />
              ) : (
                <p className="exam-meta">A prova importada não trouxe resolução para esta questão.</p>
              )}
              <h5>Sua prova</h5>
              <ExamSourcePhotos question={item} onAccessLost={onAccessLost} />
            </div>
          ) : (
            <p className="exam-hidden-key">
              O gabarito, a resolução e a foto da página da prova (com a sua marcação original) aparecem depois que você
              responder.
            </p>
          )}
          <div className="actions exam-actions">
            {outcome || (phase.kind === 'failed' && phase.voided) ? (
              <button onClick={() => advance(false)}>
                {current.index + 1 < current.items.length ? 'Próxima questão' : 'Ver o resumo da rodada'}
              </button>
            ) : (
              <>
                <button disabled={!state.choice || locked} onClick={() => void submit(false)}>
                  {phase.kind === 'sending' ? 'Enviando…' : 'Responder'}
                </button>
                <button className="secondary" disabled={phase.kind === 'sending'} onClick={() => advance(true)}>
                  Pular esta questão
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {current && current.items.length > 0 && !item && (
        <div className="exam-retry-end">
          <h4 ref={endHeading} tabIndex={-1}>
            Rodada concluída
          </h4>
          <p>
            {plural(current.tally.correct, 'acerto', 'acertos')}, {plural(current.tally.wrong, 'erro', 'erros')} e{' '}
            {plural(current.tally.skipped, 'questão pulada', 'questões puladas')} em{' '}
            {plural(current.items.length, 'questão', 'questões')}.
          </p>
          {loadFailure?.key === `${roundKey}:more` && !loadingMore && <p role="alert">{loadFailure.message}</p>}
          <div className="actions exam-actions">
            {current.hasMore && (
              <button disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore ? 'Carregando…' : 'Continuar com as próximas pendentes'}
              </button>
            )}
            <button
              className="secondary"
              disabled={loadingMore}
              onClick={() => {
                moved.current = true;
                setRestart((v) => v + 1);
              }}
            >
              Começar nova rodada
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
