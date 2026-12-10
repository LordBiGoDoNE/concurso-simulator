import { useEffect, useRef, useState } from 'react';
import type { TopicShortcuts } from './AttemptResult';
import {
  examErrorMessage,
  readExamDiagnosisOverview,
  type ExamDiagnosisOverview,
  type TakenExamSummary,
} from './exam-diagnosis-api';
import { CountsLegend, ExamDiagnosisDetails, formatPercentage, type ExamAccessLost } from './ExamDiagnosisView';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
type State = { key: string; overview: ExamDiagnosisOverview } | { key: string; error: string };

/**
 * Diagnóstico consolidado de todas as provas da conta (exam-notebook, D6): totais, assuntos prioritários e tabelas
 * por disciplina e por assunto, com pendentes e resolvidas do caderno. Some quando a conta não tem provas. `exams` é
 * a lista já lida por "Provas importadas" (não há nova consulta): avisa quando alguma prova usa gabarito preliminar
 * ou não oficial, porque os totais herdam essa incerteza.
 */
export default function ExamOverview({
  refresh,
  exams,
  onAccessLost,
  shortcuts,
}: {
  refresh: number;
  exams: TakenExamSummary[] | null;
  onAccessLost: ExamAccessLost;
  shortcuts?: TopicShortcuts;
}) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;
  const key = `${refresh}:${retry}`;
  useEffect(() => {
    const controller = new AbortController();
    readExamDiagnosisOverview(controller.signal)
      .then((overview) => {
        if (!controller.signal.aborted) setState({ key, overview });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || lost.current(error, 'overview')) return;
        setState({ key, error: examErrorMessage(error, 'overview') });
      });
    return () => controller.abort();
  }, [key]);
  const current = state?.key === key ? state : null;
  if (!current)
    return (
      <section className="exam-overview" aria-label="Diagnóstico consolidado">
        <p role="status">Carregando o diagnóstico consolidado…</p>
      </section>
    );
  if ('error' in current)
    return (
      <section className="exam-overview" aria-label="Diagnóstico consolidado">
        <p role="alert">{current.error} O diagnóstico consolidado não foi carregado.</p>
        <button className="secondary" onClick={() => setRetry((v) => v + 1)}>
          Carregar o consolidado de novo
        </button>
      </section>
    );
  const { diagnosis, notebook } = current.overview;
  if (diagnosis.examCount === 0) return null;
  const unofficial = exams?.filter((e) => e.answerKeySource === 'UNOFFICIAL').length ?? 0;
  const preliminary = exams?.filter((e) => e.answerKeySource === 'OFFICIAL_PRELIMINARY').length ?? 0;
  const totals = diagnosis.totals;
  return (
    <section className="exam-overview" aria-labelledby="exam-overview-title">
      <h3 id="exam-overview-title">Diagnóstico consolidado</h3>
      <p className="exam-meta">Soma de {plural(diagnosis.examCount, 'prova sua', 'provas suas')}, só desta conta.</p>
      {unofficial > 0 && (
        <p className="exam-badge exam-badge-unofficial">
          Inclui {plural(unofficial, 'prova com gabarito não oficial', 'provas com gabarito não oficial')}: confira com
          o gabarito da banca.
        </p>
      )}
      {preliminary > 0 && (
        <p className="exam-badge exam-badge-preliminary">
          Inclui{' '}
          {plural(preliminary, 'prova com gabarito oficial preliminar', 'provas com gabarito oficial preliminar')}: pode
          mudar depois dos recursos.
        </p>
      )}
      <div className="exam-summary">
        <p className="exam-score">
          {totals.percentage === null
            ? 'Nenhuma questão avaliada: todas foram anuladas pela banca.'
            : `${formatPercentage(totals.percentage)} de acerto: ${totals.correct} de ${plural(totals.assessed, 'questão avaliada', 'questões avaliadas')}.`}
        </p>
        <CountsLegend counts={totals} />
        <p className="exam-meta">
          O percentual não conta as questões anuladas pela banca. Caderno de erros:{' '}
          {plural(notebook.pending, 'pendente', 'pendentes')} e {plural(notebook.resolved, 'resolvida', 'resolvidas')}.
        </p>
      </div>
      <ExamDiagnosisDetails
        diagnosis={diagnosis}
        notebook={notebook}
        shortcuts={shortcuts}
        label="de todas as provas"
      />
    </section>
  );
}
