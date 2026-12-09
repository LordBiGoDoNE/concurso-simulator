import { useEffect, useId, useRef, useState } from 'react';
import type { OutlineSection } from './lesson-outline';
import { readingLine, readingPosition, type ReadingPosition } from './reading-position';

// Sumário lateral da aula (lesson-reading-outline, D3/D4/D6). Acompanha a rolagem
// pela linha de leitura; nada é guardado: a posição vive só enquanto a aula está aberta.

const same = (a: ReadingPosition, b: ReadingPosition) => a.section === b.section && a.subsection === b.subsection;

export function useReadingPosition(sections: readonly OutlineSection[]): ReadingPosition {
  const [position, setPosition] = useState<ReadingPosition>({ section: sections.length ? 0 : -1, subsection: -1 });
  useEffect(() => {
    if (!sections.length) return;
    let frame = 0;
    const top = (id: string) => document.getElementById(id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;
    const measure = () => {
      frame = 0;
      const root = document.documentElement;
      const atEnd =
        root.scrollHeight > window.innerHeight && window.innerHeight + window.scrollY >= root.scrollHeight - 2;
      const next = readingPosition(
        sections.map((section) => top(section.id)),
        sections.map((section) => section.subsections.map((item) => top(item.id))),
        readingLine(window.innerHeight),
        atEnd,
      );
      setPosition((previous) => (same(previous, next) ? previous : next));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [sections]);
  return position;
}

/** Leva ao destino e põe o foco nele sem mudar a rota, como o índice local da aula. */
export function goToLessonAnchor(id: string): void {
  const element = document.getElementById(id);
  if (!element) return;
  element.tabIndex = -1;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: 'start' });
}

export default function LessonOutlineNav({ sections }: { sections: readonly OutlineSection[] }) {
  const position = useReadingPosition(sections);
  const [open, setOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useEffect(() => {
    // Mantém a entrada atual visível no próprio sumário, sem rolar a página (D4/D5).
    const box = nav.current;
    if (!box || box.scrollHeight <= box.clientHeight) return;
    const marked = box.querySelectorAll<HTMLElement>('[aria-current="location"]');
    const current = marked[marked.length - 1];
    if (!current) return;
    const item = current.getBoundingClientRect();
    const area = box.getBoundingClientRect();
    if (item.top < area.top + 32 || item.bottom > area.bottom - 32)
      box.scrollTop += item.top - area.top - box.clientHeight / 3;
  }, [position, open]);
  useEffect(() => {
    // Painel das telas estreitas (D5): fecha com Esc (foco volta ao botão) ou clique fora.
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!shell.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);
  if (!sections.length) return null;
  const go = (id: string) => {
    setOpen(false);
    goToLessonAnchor(id);
  };
  const here = sections[position.section]?.title ?? sections[0].title;
  return (
    <div className="lesson-outline-shell" ref={shell}>
      <button
        type="button"
        className="lesson-outline-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        ref={toggle}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="lesson-outline-toggle-label">Sumário da aula</span>
        <span className="lesson-outline-here">{here}</span>
      </button>
      <nav id={panelId} className={'lesson-outline' + (open ? ' open' : '')} aria-label="Sumário da aula" ref={nav}>
        <p className="lesson-outline-title">Nesta aula</p>
        <ol>
          {sections.map((section, index) => {
            const current = index === position.section;
            return (
              <li key={section.id} className={current ? 'current' : undefined}>
                <button type="button" aria-current={current ? 'location' : undefined} onClick={() => go(section.id)}>
                  {section.title}
                </button>
                {current && section.subsections.length > 0 && (
                  <ol>
                    {section.subsections.map((item, subIndex) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          aria-current={subIndex === position.subsection ? 'location' : undefined}
                          onClick={() => go(item.id)}
                        >
                          {item.title}
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
