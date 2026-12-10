import { useEffect, useRef, useState, type Ref } from 'react';
import { examErrorMessage, listTakenExams, type TakenExamSummary } from './exam-diagnosis-api';
import { AnswerKeyBadge, formatPercentage, type ExamAccessLost } from './ExamDiagnosisView';

type State =
  { key: string; phase: 'ready'; exams: TakenExamSummary[] } | { key: string; phase: 'error'; message: string };

export default function TakenExamList({
  refresh,
  onOpen,
  onAccessLost,
  headingRef,
  onLoaded,
}: {
  refresh: number;
  onOpen: (id: string) => void;
  onAccessLost: ExamAccessLost;
  headingRef?: Ref<HTMLHeadingElement>;
  /** Lista confirmada, repassada ao diagnóstico consolidado (selos de gabarito) sem nova consulta. */
  onLoaded?: (exams: TakenExamSummary[]) => void;
}) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  const key = `${refresh}:${retry}`;
  useEffect(() => {
    const controller = new AbortController();
    listTakenExams(controller.signal)
      .then((exams) => {
        if (controller.signal.aborted) return;
        setState({ key, phase: 'ready', exams });
        loaded.current?.(exams);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || lost.current(error, 'list')) return;
        setState({ key, phase: 'error', message: examErrorMessage(error, 'list') });
      });
    return () => controller.abort();
  }, [key]);
  const current = state?.key === key ? state : null;
  return (
    <section className="exam-list-panel" aria-labelledby="taken-exam-list-title">
      <header className="history-head">
        <div>
          <h3 id="taken-exam-list-title" ref={headingRef} tabIndex={-1}>
            Provas importadas
          </h3>
          <p>Visíveis só para a sua conta, da importação mais recente para a mais antiga. Até 30 provas.</p>
        </div>
        <button className="secondary" disabled={!current} onClick={() => setRetry((v) => v + 1)}>
          Atualizar lista
        </button>
      </header>
      {!current && <p role="status">Carregando suas provas…</p>}
      {current?.phase === 'error' && (
        <p role="alert">{current.message} A lista não foi confirmada; não significa que você não tem provas.</p>
      )}
      {current?.phase === 'ready' &&
        (current.exams.length ? (
          <ul className="attempt-history exam-list">
            {current.exams.map((exam) => (
              <li key={exam.id}>
                <p className="history-entry-title">{exam.title}</p>
                <p className="exam-meta">
                  {exam.contest} · {exam.board} · {exam.year} · {exam.role}
                </p>
                <AnswerKeyBadge source={exam.answerKeySource} />
                <p className="history-entry-status">
                  {exam.questionCount} questões · {exam.counts.correct} corretas ·{' '}
                  {formatPercentage(exam.counts.percentage)} de acerto · {exam.pending} pendentes no caderno
                </p>
                <button className="secondary" onClick={() => onOpen(exam.id)}>
                  Ver diagnóstico de {exam.title}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>Nenhuma prova importada ainda. Use “Importar prova” para trazer a primeira.</p>
        ))}
    </section>
  );
}
