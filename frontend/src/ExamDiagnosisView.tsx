import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  deleteTakenExam,
  examErrorMessage,
  readTakenExam,
  type AnswerKeySource,
  type ExamAction,
  type ExamDiagnosisMetrics,
  type ExamDiagnosisSubject,
  type ExamNotebookProgress,
  type TakenExamCounts,
  type TakenExamDiagnosis,
} from './exam-diagnosis-api';
import type { TopicShortcuts } from './AttemptResult';
import { lessons } from './study-catalog';
import './styles/exams.css';

export type { ExamAction };
/** Devolve `true` quando a falha tirou o acesso (401/403/404) e a área já foi limpa. */
export type ExamAccessLost = (error: unknown, action: ExamAction) => boolean;

const answerKeyLabels: Record<AnswerKeySource, { text: string; tone: string }> = {
  OFFICIAL_FINAL: { text: 'Gabarito oficial definitivo', tone: 'final' },
  OFFICIAL_PRELIMINARY: { text: 'Gabarito oficial preliminar: pode mudar depois dos recursos', tone: 'preliminary' },
  UNOFFICIAL: { text: 'Gabarito não oficial: confira com o gabarito da banca', tone: 'unofficial' },
};
/** Selo da origem do gabarito, sempre visível na lista, no resumo da importação e no diagnóstico (D6). */
export function AnswerKeyBadge({ source }: { source: AnswerKeySource }) {
  const label = answerKeyLabels[source];
  return <p className={`exam-badge exam-badge-${label.tone}`}>{label.text}</p>;
}
export const formatPercentage = (value: number | null) =>
  value === null ? '—' : `${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
export const missedCount = (c: TakenExamCounts) => c.wrong + c.blank + c.annulled;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const day = (value: string) => value.split('-').reverse().join('/');

/** Das duplas marcações, em quantas a letra certa estava entre as marcadas (D5); nulo sem dupla marcação. */
export function annulledKeyNote(counts: TakenExamCounts) {
  if (counts.annulled === 0) return null;
  const n = counts.annulledIncludingKey;
  if (counts.annulled === 1)
    return n === 1 ? 'a letra certa estava entre as marcadas' : 'a letra certa não estava entre as marcadas';
  if (n === 0) return 'em nenhuma delas a letra certa estava entre as marcadas';
  if (n === counts.annulled) return 'em todas elas a letra certa estava entre as marcadas';
  return `em ${n} delas a letra certa estava entre as marcadas`;
}

export function CountsLegend({ counts }: { counts: TakenExamCounts }) {
  const items: [string, number, string | null][] = [
    ['Corretas', counts.correct, null],
    ['Erradas', counts.wrong, null],
    ['Em branco', counts.blank, null],
    ['Anuladas por dupla marcação', counts.annulled, annulledKeyNote(counts)],
    ['Anuladas pela banca', counts.voided, null],
  ];
  return (
    <ul className="exam-counts">
      {items.map(([label, value, note]) => (
        <li key={label}>
          <strong>{value}</strong> {label}
          {note && `; ${note}`}
        </li>
      ))}
    </ul>
  );
}

const countColumns = ['Corretas', 'Erradas', 'Em branco', 'Dupla marcação', 'Anuladas pela banca', 'Acerto (%)'];
function CountCells({ counts }: { counts: TakenExamCounts }) {
  return (
    <>
      <td>{counts.correct}</td>
      <td>{counts.wrong}</td>
      <td>{counts.blank}</td>
      <td>
        {counts.annulled}
        {counts.annulled > 0 && (
          <span className="exam-meta"> ({counts.annulledIncludingKey} com a letra certa entre as marcadas)</span>
        )}
      </td>
      <td>{counts.voided}</td>
      <td>{formatPercentage(counts.percentage)}</td>
    </>
  );
}

function StudyLinks({ subject, shortcuts }: { subject: ExamDiagnosisSubject; shortcuts?: TopicShortcuts }) {
  const topicId = subject.canonicalTopicId;
  if (topicId === null) return <>Sem correspondência no catálogo do app: sem aula ou prática vinculada.</>;
  if (!shortcuts || !lessons.some((t) => t.id === topicId)) return <>Assunto {topicId} do catálogo do app.</>;
  return (
    <span className="exam-study-links">
      <button className="secondary" onClick={() => shortcuts.review(topicId)}>
        Rever aula de {subject.name} ({topicId})
      </button>
      <button className="secondary" onClick={() => shortcuts.practice(topicId)}>
        Praticar {subject.name} ({topicId})
      </button>
    </span>
  );
}

/**
 * Assuntos prioritários e tabelas por disciplina e por assunto, comuns ao diagnóstico de uma prova e ao consolidado
 * (D6). Com `notebook` (consolidado), a tabela de assuntos segue a ordem de prioridade, depois os demais na ordem
 * estável, e mostra pendentes e resolvidas do caderno; `label` distingue as regiões quando há mais de um diagnóstico.
 */
export function ExamDiagnosisDetails({
  diagnosis,
  shortcuts,
  notebook,
  label = '',
}: {
  diagnosis: ExamDiagnosisMetrics;
  shortcuts?: TopicShortcuts;
  notebook?: ExamNotebookProgress;
  label?: string;
}) {
  const subjects = new Map(diagnosis.subjects.map((s) => [s.key, s]));
  const disciplineName = new Map(diagnosis.disciplines.map((d) => [d.key, d.name]));
  const priority = new Map(diagnosis.prioritySubjectKeys.map((key, index) => [key, index]));
  const rows = notebook
    ? diagnosis.subjects
        .map((s, index) => ({ s, index }))
        .sort((a, b) => (priority.get(a.s.key) ?? Infinity) - (priority.get(b.s.key) ?? Infinity) || a.index - b.index)
        .map(({ s }) => s)
    : diagnosis.subjects;
  const progress = new Map(notebook?.subjects.map((s) => [s.key, s]));
  const suffix = label ? ` ${label}` : '';
  return (
    <>
      <h4>Assuntos prioritários</h4>
      <p className="exam-meta">
        Ordem pela proporção de erros, brancos e duplas marcações, depois pela quantidade. É uma ajuda para revisar: não
        indica domínio do conteúdo nem prevê aprovação.
      </p>
      {diagnosis.prioritySubjectKeys.length ? (
        <ol className="exam-priorities">
          {diagnosis.prioritySubjectKeys.map((key) => {
            const s = subjects.get(key)!;
            return (
              <li key={key}>
                <strong>{s.name}</strong> ({disciplineName.get(s.disciplineKey)}):{' '}
                {plural(missedCount(s.counts), 'erro, branco ou dupla marcação', 'erros, brancos ou duplas marcações')}{' '}
                em {plural(s.counts.assessed, 'questão avaliada', 'questões avaliadas')}.
                <br />
                <StudyLinks subject={s} shortcuts={shortcuts} />
              </li>
            );
          })}
        </ol>
      ) : (
        <p>Nenhum assunto com erro, branco ou dupla marcação {notebook ? 'nas suas provas' : 'nesta prova'}.</p>
      )}

      <p className="exam-meta">As tabelas podem ser percorridas horizontalmente; com foco nelas, use as setas.</p>
      <div
        className="exam-table"
        role="region"
        aria-label={`Tabela de desempenho por disciplina${suffix}`}
        tabIndex={0}
      >
        <table>
          <caption>Desempenho por disciplina{suffix}</caption>
          <thead>
            <tr>
              {['Disciplina', ...countColumns].map((title) => (
                <th key={title} scope="col">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {diagnosis.disciplines.map((d) => (
              <tr key={d.key}>
                <th scope="row">{d.name}</th>
                <CountCells counts={d.counts} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="exam-table" role="region" aria-label={`Tabela de desempenho por assunto${suffix}`} tabIndex={0}>
        <table>
          <caption>
            Desempenho por assunto{suffix}
            {notebook && ', na ordem de prioridade do diagnóstico'}
          </caption>
          <thead>
            <tr>
              {[
                'Disciplina e assunto',
                ...countColumns,
                'Pendentes no caderno',
                ...(notebook ? ['Resolvidas no caderno'] : []),
              ].map((title) => (
                <th key={title} scope="col">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.key}>
                <th scope="row">
                  {disciplineName.get(s.disciplineKey)}
                  <br />
                  {s.canonicalTopicId ? `${s.canonicalTopicId} — ` : ''}
                  {s.name}
                </th>
                <CountCells counts={s.counts} />
                <td>{notebook ? (progress.get(s.key)?.pending ?? 0) : s.pending}</td>
                {notebook && <td>{progress.get(s.key)?.resolved ?? 0}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ConfirmExamDelete({
  title,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element?.showModal) element.showModal();
    else element?.setAttribute('open', '');
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="exam-delete-title"
      aria-describedby="exam-delete-warning"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h3 id="exam-delete-title">Excluir esta prova definitivamente?</h3>
      <p id="exam-delete-warning">
        A exclusão é definitiva e não pode ser desfeita: apaga “{title}”, as questões, as imagens e as novas tentativas
        dela, além das disciplinas e assuntos que nenhuma outra prova sua usa. Para ter a prova de volta, será preciso
        importar o pacote de novo.
      </p>
      <button autoFocus disabled={busy} onClick={onCancel}>
        Manter a prova
      </button>
      <button className="secondary" disabled={busy} onClick={onConfirm}>
        {busy ? 'Excluindo…' : 'Excluir definitivamente'}
      </button>
    </dialog>
  );
}

type State = { phase: 'loading' } | { phase: 'ready'; value: TakenExamDiagnosis } | { phase: 'error'; message: string };

export default function ExamDiagnosisView({
  examId,
  onBack,
  onDeleted,
  onAccessLost,
  shortcuts,
}: {
  examId: string;
  onBack: () => void;
  onDeleted: (title: string) => void;
  onAccessLost: ExamAccessLost;
  shortcuts?: TopicShortcuts;
}) {
  const [state, setState] = useState<State>({ phase: 'loading' });
  const [retry, setRetry] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;
  const deletion = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setState({ phase: 'loading' });
    readTakenExam(examId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setState({ phase: 'ready', value });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || lost.current(error, 'read')) return;
        setState({ phase: 'error', message: examErrorMessage(error, 'read') });
      });
    return () => controller.abort();
  }, [examId, retry]);
  useEffect(() => () => deletion.current?.abort(), []);
  useLayoutEffect(() => {
    if (state.phase === 'ready') heading.current?.focus();
  }, [state.phase]);
  // O diálogo modal deixa o resto da página inerte: o foco volta ao botão só depois que ele sai do DOM.
  const wasConfirming = useRef(false);
  useLayoutEffect(() => {
    if (wasConfirming.current && !confirming) deleteButton.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming, deleteError]);

  async function remove(title: string) {
    const controller = new AbortController();
    deletion.current = controller;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteTakenExam(examId, controller.signal);
      if (!controller.signal.aborted) onDeleted(title);
    } catch (error) {
      if (controller.signal.aborted || lost.current(error, 'delete')) return;
      setConfirming(false);
      setDeleteError(examErrorMessage(error, 'delete'));
    } finally {
      if (!controller.signal.aborted) setDeleting(false);
    }
  }

  if (state.phase !== 'ready')
    return (
      <section className="exam-diagnosis" aria-label="Diagnóstico da prova">
        {state.phase === 'loading' ? (
          <p role="status">Carregando o diagnóstico da prova…</p>
        ) : (
          <>
            <p role="alert">{state.message}</p>
            <button onClick={() => setRetry((v) => v + 1)}>Tentar de novo</button>
          </>
        )}
        <button className="secondary" onClick={onBack}>
          Voltar para Minhas provas
        </button>
      </section>
    );
  const { exam, diagnosis } = state.value;
  return (
    <section className="exam-diagnosis" aria-labelledby="exam-diagnosis-title">
      <h3 id="exam-diagnosis-title" ref={heading} tabIndex={-1}>
        {exam.title}
      </h3>
      <p className="exam-meta">
        {exam.contest} · {exam.board} · {exam.year} · {exam.role}
        {exam.appliedOn && <> · aplicada em {day(exam.appliedOn)}</>}
      </p>
      <p className="exam-meta">
        Importada em <time dateTime={exam.importedAt}>{new Date(exam.importedAt).toLocaleString('pt-BR')}</time>.
      </p>
      <AnswerKeyBadge source={exam.answerKeySource} />
      {exam.answerKeyNote && <p className="exam-meta">Observação do gabarito: {exam.answerKeyNote}</p>}

      <div className="exam-summary">
        <p className="exam-score">
          {exam.counts.percentage === null
            ? 'Nenhuma questão avaliada: todas foram anuladas pela banca.'
            : `${formatPercentage(exam.counts.percentage)} de acerto: ${exam.counts.correct} de ${plural(exam.counts.assessed, 'questão avaliada', 'questões avaliadas')}.`}
        </p>
        <CountsLegend counts={exam.counts} />
        <p className="exam-meta">
          O percentual não conta as questões anuladas pela banca. Dupla marcação conta como questão avaliada sem acerto.
          {exam.pending > 0 &&
            ` ${plural(exam.pending, 'questão está pendente', 'questões estão pendentes')} no caderno de erros.`}
        </p>
      </div>

      <ExamDiagnosisDetails diagnosis={diagnosis} shortcuts={shortcuts} />

      {deleteError && <p role="alert">{deleteError}</p>}
      <div className="actions exam-actions">
        <button className="secondary" onClick={onBack} disabled={deleting}>
          Voltar para Minhas provas
        </button>
        <button ref={deleteButton} className="secondary" onClick={() => setConfirming(true)} disabled={deleting}>
          Excluir prova
        </button>
      </div>
      {confirming && (
        <ConfirmExamDelete
          title={exam.title}
          busy={deleting}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void remove(exam.title)}
        />
      )}
    </section>
  );
}
