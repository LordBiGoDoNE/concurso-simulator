import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  examErrorMessage,
  readStudyPlan,
  studyPlanInputError,
  studyPlanLimits,
  todayInSaoPaulo,
  addDays,
  type StudyPlan,
  type StudyPlanActivity,
  type StudyPlanDayKind,
  type StudyPlanItem,
  type StudyPlanSubject,
} from './exam-diagnosis-api';
import type { ExamAccessLost } from './ExamDiagnosisView';
import type { ReinforcementMock } from './directed-practice';
import { lessons } from './study-catalog';
import './styles/exams.css';
import './styles/exam-questions.css';
import './styles/exam-plan.css';

/** Entradas do plano: ficam só em memória na área (nada em storage nem no endereço). */
export interface StudyPlanInputs {
  examDate: string;
  minutesPerDay: number;
}
/** Destinos dos links do plano; um link só aparece quando o destino existe e o assunto tem canônico. */
export interface StudyPlanLinks {
  /** Abre a aula do assunto (`updateRoute({ area: 'lessons', topicId })`). */
  review?: (topicId: string) => void;
  /** Abre a prática do assunto (`shortcuts.practice`). */
  practice?: (topicId: string) => void;
  /** Refazer erradas, com o filtro de assunto quando houver. */
  notebook: (subjectKey?: string) => void;
  /** Composer de Simulados com o simulado de reforço; `false` quando não foi aberto. */
  mock?: (mock: ReinforcementMock) => boolean;
}

const defaultMinutes = 120;
const minuteOptions = Array.from(
  { length: (studyPlanLimits.maxMinutes - studyPlanLimits.minMinutes) / studyPlanLimits.block + 1 },
  (_, i) => studyPlanLimits.minMinutes + i * studyPlanLimits.block,
);
export function formatMinutes(total: number) {
  const hours = Math.floor(total / 60),
    minutes = total % 60;
  if (!hours) return `${minutes} min`;
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
}
const fullDate = (value: string) => value.split('-').reverse().join('/');
const dayLabel = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)))
    .replace(/^./, (c) => c.toUpperCase());
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const dayKinds: Record<StudyPlanDayKind, string> = {
  STUDY: 'Estudo',
  MOCK_EXAM: 'Simulado de reforço',
  MOCK_REVIEW: 'Correção do simulado',
  LIGHT_REVIEW: 'Revisão leve, véspera da prova',
};
const activities: Record<StudyPlanActivity, string> = {
  LESSON: 'Aula',
  PRACTICE: 'Prática',
  NOTEBOOK: 'Caderno de erros',
  STUDY: 'Estudo por conta própria',
  MOCK_EXAM: 'Simulado de reforço',
  MOCK_REVIEW: 'Correção do simulado',
  LIGHT_REVIEW: 'Revisão leve, sem questão nova',
};
const hasLesson = (topicId: string | null): topicId is string => !!topicId && lessons.some((t) => t.id === topicId);
const subjectLabel = (subject: StudyPlanSubject) =>
  subject.canonicalTopicId ? `${subject.name} (${subject.canonicalTopicId})` : subject.name;

function PlanItem({
  item,
  subjects,
  links,
  onMockRefused,
}: {
  item: StudyPlanItem;
  subjects: Map<string, StudyPlanSubject>;
  links: StudyPlanLinks;
  onMockRefused: () => void;
}) {
  const subject = item.subjectKey ? subjects.get(item.subjectKey) : undefined;
  const topicId = item.canonicalTopicId;
  let detail: ReactNode = subject ? <span>{subjectLabel(subject)}</span> : null;
  let action: ReactNode = null;
  switch (item.activity) {
    case 'LESSON':
    case 'LIGHT_REVIEW':
      // Assunto sem canônico nunca recebe link: a revisão leve dele fica só no texto.
      if (subject && links.review && hasLesson(topicId))
        action = (
          <button className="secondary" onClick={() => links.review!(topicId)}>
            {item.activity === 'LESSON' ? 'Abrir a aula' : 'Rever a aula'} de {subject.name} ({topicId})
          </button>
        );
      break;
    case 'PRACTICE':
      if (subject && links.practice && hasLesson(topicId))
        action = (
          <button className="secondary" onClick={() => links.practice!(topicId)}>
            Praticar {subject.name} ({topicId})
          </button>
        );
      break;
    case 'NOTEBOOK':
      action = (
        <button className="secondary" onClick={() => links.notebook(subject?.key)}>
          {subject ? `Refazer as pendentes de ${subject.name}` : 'Refazer as pendentes do caderno'}
        </button>
      );
      if (!subject) detail = <span>todas as provas</span>;
      break;
    case 'STUDY':
      detail = subject && <span>{subject.name}: sem aula ou prática no app; estude pelo seu material.</span>;
      break;
    case 'MOCK_EXAM': {
      const mock = item.mock!;
      const names = mock.topicIds.map((id) => {
        const found = [...subjects.values()].find((s) => s.canonicalTopicId === id);
        return found ? `${found.name} (${id})` : id;
      });
      detail = mock.topicIds.length ? (
        <span>
          {mock.questionCount} questões de {names.join(', ')}
        </span>
      ) : (
        <span>Nenhum assunto prioritário tem correspondência no app: monte um simulado geral em Simulados.</span>
      );
      if (mock.topicIds.length && links.mock)
        action = (
          <button
            className="secondary"
            onClick={() => {
              const opened = links.mock!({
                roleId: mock.roleId ?? '',
                topicIds: mock.topicIds,
                questionCount: mock.questionCount,
              });
              if (!opened) onMockRefused();
            }}
          >
            Abrir o simulado de reforço ({mock.questionCount} questões)
          </button>
        );
      break;
    }
    case 'MOCK_REVIEW':
      detail = <span>revise as questões erradas no resultado do simulado de reforço, em Simulados</span>;
      break;
  }
  return (
    <li>
      <span className="exam-plan-activity">{activities[item.activity]}</span>
      {detail}
      <span className="exam-plan-minutes">{formatMinutes(item.minutes)}</span>
      {action}
    </li>
  );
}

function PlanResult({ plan, links }: { plan: StudyPlan; links: StudyPlanLinks }) {
  const [mockNotice, setMockNotice] = useState('');
  const subjects = new Map(plan.subjects.map((s) => [s.key, s]));
  const last = plan.days[plan.days.length - 1].date;
  return (
    <>
      <div className="exam-plan-summary">
        <p>
          Prova em <strong>{fullDate(plan.examDate)}</strong>: {plural(plan.horizon, 'dia', 'dias')} de estudo, de{' '}
          {fullDate(plan.today)} a {fullDate(last)} (véspera), com até {formatMinutes(plan.minutesPerDay)} por dia.
        </p>
        <p className="exam-meta">
          Calculado agora com todas as suas provas e a situação atual do caderno de erros; nada é gravado. O plano
          organiza o estudo pelos seus erros: não indica domínio do conteúdo nem prevê aprovação.
        </p>
      </div>
      <p role="status" aria-live="polite" className="exam-meta">
        {mockNotice}
      </p>
      <h4>Prioridade dos assuntos</h4>
      <p className="exam-meta">
        Prioridade = frequência × taxa de erro × presença nas provas; pendentes do caderno pesam mais que erros já
        resolvidos. Foco: assuntos com erro; manutenção: sem erro.
      </p>
      <div className="exam-table" role="region" aria-label="Prioridade dos assuntos" tabIndex={0}>
        <table>
          <caption>Assuntos na ordem de prioridade</caption>
          <thead>
            <tr>
              <th scope="col">Posição</th>
              <th scope="col">Assunto</th>
              <th scope="col">Questões</th>
              <th scope="col">Erros</th>
              <th scope="col">Pendentes</th>
              <th scope="col">Provas</th>
              <th scope="col">Prioridade</th>
              <th scope="col">Classe</th>
              <th scope="col">Tempo no plano</th>
            </tr>
          </thead>
          <tbody>
            {plan.subjects.map((s) => (
              <tr key={s.key}>
                <td>{s.rank}º</td>
                <th scope="row">
                  {s.name}
                  <br />
                  <span className="exam-meta">
                    {s.canonicalTopicId ? `Assunto ${s.canonicalTopicId} do app` : 'Sem correspondência no app'}
                  </span>
                </th>
                <td>{s.q}</td>
                <td>{s.m}</td>
                <td>{s.p}</td>
                <td>{s.r}</td>
                <td>{s.priority.replace('.', ',')}</td>
                <td>{s.class === 'FOCUS' ? 'Foco' : 'Manutenção'}</td>
                <td>{s.minutes ? formatMinutes(s.minutes) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h4>Cronograma</h4>
      <ol className="exam-plan-days" aria-label="Cronograma até a véspera da prova">
        {plan.days.map((day, index) => (
          <li
            key={day.date}
            className={`exam-plan-day${
              day.kind === 'MOCK_EXAM' || day.kind === 'MOCK_REVIEW'
                ? ' exam-plan-day-mock'
                : day.kind === 'LIGHT_REVIEW'
                  ? ' exam-plan-day-review'
                  : ''
            }`}
          >
            <h5>
              Dia {index + 1} · {dayLabel(day.date)} · {dayKinds[day.kind]} · {formatMinutes(day.minutes)}
            </h5>
            {day.items.length ? (
              <ul className="exam-plan-items">
                {day.items.map((item, position) => (
                  <PlanItem
                    key={position}
                    item={item}
                    subjects={subjects}
                    links={links}
                    onMockRefused={() =>
                      setMockNotice(
                        'O simulado de reforço não foi aberto: há um simulado ou uma operação em andamento em Simulados. Confira por lá e tente de novo.',
                      )
                    }
                  />
                ))}
              </ul>
            ) : (
              <p className="exam-meta">Sem atividade neste dia.</p>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

type Result = { key: string; plan: StudyPlan } | { key: string; error: string };

/**
 * Seção "Plano" (exam-study-plan): data da próxima prova e tempo de estudo por dia, conferidos como no servidor; o
 * plano é recalculado a cada consulta com todas as provas e o caderno atual. Os links só levam a recursos que
 * existem: aula e prática de assunto com canônico, Refazer erradas com o filtro do assunto e o composer de Simulados
 * com o cargo e os assuntos canônicos do simulado de reforço.
 */
export default function StudyPlanView({
  inputs,
  onInputsChange,
  links,
  onAccessLost,
}: {
  inputs: StudyPlanInputs | null;
  onInputsChange: (inputs: StudyPlanInputs) => void;
  links: StudyPlanLinks;
  onAccessLost: ExamAccessLost;
}) {
  const [examDate, setExamDate] = useState(inputs?.examDate ?? '');
  const [minutes, setMinutes] = useState(inputs?.minutesPerDay ?? defaultMinutes);
  const [inputError, setInputError] = useState('');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const today = todayInSaoPaulo();
  const requestKey = inputs ? `${inputs.examDate}|${inputs.minutesPerDay}|${retry}` : '';
  const title = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;

  useLayoutEffect(() => title.current?.focus(), []);
  useEffect(() => {
    if (!inputs) return;
    const controller = new AbortController();
    readStudyPlan(inputs.examDate, inputs.minutesPerDay, controller.signal)
      .then((plan) => {
        if (!controller.signal.aborted) setResult({ key: requestKey, plan });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || lost.current(error, 'plan')) return;
        setResult({ key: requestKey, error: examErrorMessage(error, 'plan') });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- requestKey resume data, minutos e nova tentativa.
  }, [requestKey]);
  const current = result?.key === requestKey ? result : null;
  useLayoutEffect(() => {
    if (current && moved.current) {
      moved.current = false;
      resultHeading.current?.focus();
    }
  }, [current]);

  function submit() {
    const error = studyPlanInputError(examDate, minutes, today);
    setInputError(error);
    if (error) return;
    moved.current = true;
    if (inputs?.examDate === examDate && inputs.minutesPerDay === minutes) setRetry((v) => v + 1);
    else onInputsChange({ examDate, minutesPerDay: minutes });
  }

  return (
    <section className="exam-plan" aria-labelledby="exam-plan-title">
      <h3 id="exam-plan-title" ref={title} tabIndex={-1}>
        Plano de ação
      </h3>
      <p className="exam-meta">
        Informe a data da próxima prova e quanto tempo você tem por dia. O plano distribui aulas, práticas, caderno de
        erros e um simulado de reforço até a véspera, começando pelos assuntos em que você mais errou nas provas
        importadas.
      </p>
      <form
        className="exam-plan-form"
        aria-label="Dados do plano"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="exam-filter">
          <label htmlFor="exam-plan-date">Data da próxima prova</label>
          <input
            id="exam-plan-date"
            type="date"
            value={examDate}
            min={addDays(today, 1)}
            max={addDays(today, studyPlanLimits.maxHorizon)}
            aria-describedby="exam-plan-date-help"
            onChange={(event) => setExamDate(event.target.value)}
          />
          <span id="exam-plan-date-help" className="exam-meta">
            De amanhã até 180 dias depois de hoje.
          </span>
        </div>
        <div className="exam-filter">
          <label htmlFor="exam-plan-minutes">Tempo de estudo por dia</label>
          <select id="exam-plan-minutes" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
            {minuteOptions.map((value) => (
              <option key={value} value={value}>
                {formatMinutes(value)}
              </option>
            ))}
          </select>
        </div>
        <button type="submit">{inputs ? 'Atualizar o plano' : 'Montar o plano'}</button>
      </form>
      {inputError && <p role="alert">{inputError}</p>}
      <p role="status" aria-live="polite" className="exam-meta">
        {inputs && !current ? 'Montando o plano…' : ''}
      </p>
      {current && 'error' in current && (
        <div className="exam-inline-failure">
          <h4 ref={resultHeading} tabIndex={-1}>
            Plano indisponível
          </h4>
          <p role="alert">{current.error}</p>
          <button onClick={() => setRetry((v) => v + 1)}>Tentar de novo</button>
        </div>
      )}
      {current && 'plan' in current && (
        <>
          <h4 ref={resultHeading} tabIndex={-1}>
            Seu plano até a prova
          </h4>
          <PlanResult key={requestKey} plan={current.plan} links={links} />
        </>
      )}
    </section>
  );
}
