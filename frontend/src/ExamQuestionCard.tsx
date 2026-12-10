import type { ExamQuestionView, NotebookStatus, QuestionOutcome } from './exam-diagnosis-api';
import { AnswerKeyBadge, type ExamAccessLost } from './ExamDiagnosisView';
import { ExamSourcePhotos, ExamText } from './ExamImage';
import './styles/exam-questions.css';

export const outcomeLabels: Record<QuestionOutcome, string> = {
  CORRECT: 'Correta',
  WRONG: 'Errada',
  BLANK: 'Em branco',
  ANNULLED_MULTIPLE_MARK: 'Dupla marcação',
  VOIDED_BY_BOARD: 'Anulada pela banca',
};
export const notebookLabels: Record<NotebookStatus, string> = {
  PENDING: 'Pendente no caderno de erros',
  RESOLVED: 'Resolvida no caderno de erros',
  NOT_IN_NOTEBOOK: 'Fora do caderno de erros',
};
const outcomeTone: Record<QuestionOutcome, 'correct' | 'wrong' | 'blank'> = {
  CORRECT: 'correct',
  WRONG: 'wrong',
  BLANK: 'blank',
  ANNULLED_MULTIPLE_MARK: 'wrong',
  VOIDED_BY_BOARD: 'blank',
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const lettersText = (letters: string[]) =>
  letters.length > 1 ? `${letters.slice(0, -1).join(', ')} e ${letters[letters.length - 1]}` : letters[0];

/** Marcação feita na prova, em texto (a cor nunca é o único sinal). */
export function originalMark(question: Pick<ExamQuestionView, 'marked'>) {
  const { marked } = question;
  if (marked.length === 0) return 'Na prova, você deixou esta questão em branco.';
  if (marked.length > 1)
    return `Na prova, você marcou ${lettersText(marked)}: a dupla marcação anulou a questão para você.`;
  return `Na prova, você marcou ${marked[0]}.`;
}

/**
 * Em dupla marcação, se a letra certa estava entre as marcadas (`markedIncludesKey`, D5). Vem também na pendente e
 * nunca diz qual é a letra; nulo nos demais resultados.
 */
export function markedKeyNote(question: Pick<ExamQuestionView, 'markedIncludesKey'>) {
  if (question.markedIncludesKey === null) return null;
  return question.markedIncludesKey
    ? 'A letra certa estava entre as marcadas.'
    : 'A letra certa não estava entre as marcadas.';
}

/** Disciplina, assunto (com o assunto do app quando houver), tema e página da prova. */
export function questionContext(question: ExamQuestionView) {
  const { discipline, subject, theme, page } = question;
  return [
    discipline.name,
    `${subject.canonicalTopicId ? `${subject.canonicalTopicId} — ` : ''}${subject.name}`,
    theme,
    page === null ? null : `página ${page}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Questão de prova importada: enunciado, alternativas, marcação original, resultado e a foto da página de origem
 * (fonte da verdade, também na pendente: é a prova com as marcações, não o gabarito). Gabarito e resolução só
 * aparecem quando o contrato os traz (questão resolvida ou fora do caderno); a pendente nunca os infere (D5).
 */
export default function ExamQuestionCard({
  question,
  onAccessLost,
}: {
  question: ExamQuestionView;
  onAccessLost: ExamAccessLost;
}) {
  const { answer, outcome, notebook, marked } = question;
  const tone = outcomeTone[outcome];
  const titleId = `exam-question-${question.id}`;
  const keyLetter = answer && !answer.voided ? answer.letter : null;
  return (
    <article className={`exam-question exam-question-${tone}`} aria-labelledby={titleId}>
      <header className="exam-question-head">
        <h4 id={titleId}>
          Questão {question.number} · {question.examTitle}
        </h4>
        <p className={`exam-outcome exam-outcome-${tone}`}>{outcomeLabels[outcome]}</p>
      </header>
      <p className="exam-meta">{questionContext(question)}</p>
      <p className="exam-meta">
        {notebookLabels[notebook]}
        {question.retryCount > 0 &&
          ` · ${plural(question.retryCount, 'nova tentativa', 'novas tentativas')} em Refazer erradas`}
      </p>
      <ExamText text={question.statement} />
      <ol className="exam-alternatives" aria-label={`Alternativas da questão ${question.number}`}>
        {question.alternatives.map((alternative) => {
          const isMarked = marked.includes(alternative.letter);
          const isKey = keyLetter === alternative.letter;
          return (
            <li
              key={alternative.letter}
              className={[isMarked && 'exam-alternative-marked', isKey && 'exam-alternative-key']
                .filter(Boolean)
                .join(' ')}
            >
              <span className="option-letter" aria-hidden="true">
                {alternative.letter}
              </span>
              <div>
                <span className="sr-only">{alternative.letter}. </span>
                <ExamText text={alternative.text} />
                {(isMarked || isKey) && (
                  <p className="exam-alternative-tags">
                    {isMarked && <span className="exam-tag">Sua marcação</span>}
                    {isKey && <span className="exam-tag exam-tag-key">Gabarito</span>}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p>
        {originalMark(question)}
        {markedKeyNote(question) && ` ${markedKeyNote(question)}`}
      </p>
      <ExamSourcePhotos question={question} onAccessLost={onAccessLost} />
      {answer === null ? (
        <p className="exam-hidden-key">
          Gabarito e resolução ficam ocultos enquanto a questão está pendente: eles aparecem depois que você responder
          de novo em “Refazer erradas”.
        </p>
      ) : (
        <div className="exam-answer">
          <AnswerKeyBadge source={question.answerKeySource} />
          <p>
            <strong>
              {answer.voided ? 'Gabarito: questão anulada pela banca.' : `Gabarito: letra ${answer.letter}.`}
            </strong>
          </p>
          <h5>Resolução</h5>
          {question.resolution ? (
            <ExamText text={question.resolution} />
          ) : (
            <p className="exam-meta">A prova importada não trouxe resolução para esta questão.</p>
          )}
        </div>
      )}
    </article>
  );
}
