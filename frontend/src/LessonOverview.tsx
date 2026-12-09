import { useId, useState } from 'react';
import { goToLessonAnchor } from './LessonOutlineNav';
import { readingMinutes, summaryWords, type LessonSummary } from './lesson-summary';

// Visão geral no início da aula (lesson-overview, D4): fora do <article>, para não
// mudar o sumário derivado nem a posição de leitura. Nada é gravado.

export const LESSON_TEXT_ID = 'texto-da-aula';

export default function LessonOverview({ summary }: { summary: LessonSummary }) {
  const [open, setOpen] = useState(true);
  const headingId = useId();
  const bodyId = useId();
  const minutes = readingMinutes(summaryWords(summary));
  return (
    <section className="lesson-overview" aria-labelledby={headingId}>
      <header className="lesson-overview-header">
        <div>
          <h2 id={headingId}>Visão geral da aula</h2>
          <p className="lesson-overview-time">Cerca de {minutes} min de leitura</p>
        </div>
        <div className="lesson-overview-actions">
          <button
            type="button"
            className="secondary"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? 'Recolher visão geral' : 'Mostrar visão geral'}
          </button>
          <button type="button" className="secondary" onClick={() => goToLessonAnchor(LESSON_TEXT_ID)}>
            Ir para a aula completa
          </button>
        </div>
      </header>
      <div id={bodyId} className="lesson-overview-body" hidden={!open}>
        {summary.sections.map((section) => (
          <section key={section.sectionId} className="lesson-overview-section">
            <h3>{section.title}</h3>
            {section.paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
            {section.points.length > 0 && (
              <ul>
                {section.points.map((point, index) => (
                  <li key={index}>{point}</li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="lesson-overview-go"
              aria-label={'Ler a seção completa: ' + section.title}
              onClick={() => goToLessonAnchor(section.sectionId)}
            >
              Ler a seção completa
            </button>
          </section>
        ))}
      </div>
    </section>
  );
}
