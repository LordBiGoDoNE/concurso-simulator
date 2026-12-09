import { createElement, useEffect, useMemo, useState, type ReactNode } from 'react';
import LessonAnimation from './LessonAnimation';
import {
  loadNativeLesson,
  type AnimationNode,
  type ElementNode,
  type LessonNode,
  type NativeLessonDocument,
} from './native-lesson';
import { lessonOutline } from './lesson-outline';
import LessonOutlineNav, { goToLessonAnchor } from './LessonOutlineNav';
import LessonOverview, { LESSON_TEXT_ID } from './LessonOverview';
import { loadLessonSummary, type LessonSummary } from './lesson-summary';

const reactAttributes: Record<string, string> = {
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  'stroke-width': 'strokeWidth',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'fill-rule': 'fillRule',
  'fill-opacity': 'fillOpacity',
  'stroke-opacity': 'strokeOpacity',
  'font-family': 'fontFamily',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'font-style': 'fontStyle',
  'text-anchor': 'textAnchor',
  'dominant-baseline': 'dominantBaseline',
  'marker-end': 'markerEnd',
  'stroke-dashoffset': 'strokeDashoffset',
};
type Anchors = WeakMap<ElementNode, string>;
const noAnchors: Anchors = new WeakMap();
function props(node: ElementNode, key: number, anchors: Anchors): Record<string, unknown> {
  const result: Record<string, unknown> = { key };
  const anchor = anchors.get(node);
  // Âncora do sumário só quando o documento não deu ID ao bloco ou subtítulo.
  if (anchor) result.id = anchor;
  for (const [attr, value] of Object.entries(node.attrs ?? {})) result[reactAttributes[attr] ?? attr] = value;
  if (node.tone) result.className = 'native-' + node.tone;
  return result;
}
function renderAnimation(node: AnimationNode, key: number): ReactNode {
  return (
    <LessonAnimation
      key={key}
      node={node}
      svg={(ref, labelledBy) =>
        createElement(
          'svg',
          { ...props(node.svg, 0, noAnchors), ref, role: 'img', 'aria-labelledby': labelledBy, focusable: 'false' },
          node.svg.children.map((child, index) => renderNode(child, index, noAnchors)),
        )
      }
    />
  );
}
function renderNode(node: LessonNode, key: number, anchors: Anchors): ReactNode {
  if (typeof node === 'string') return node;
  if ('svg' in node) return renderAnimation(node, key);
  if ('value' in node) {
    if (node.tag === 'percentage-grid')
      return (
        <div key={key} className="native-percentage-grid" role="img" aria-label={node.label}>
          {Array.from({ length: 100 }, (_, i) => (
            <span key={i} className={i < node.value ? 'filled' : undefined} />
          ))}
        </div>
      );
    return (
      <div key={key} className="native-percentage-bar" role="img" aria-label={node.labels.join('; ')}>
        <div aria-hidden="true" style={{ gridTemplateColumns: `${node.value}fr ${100 - node.value}fr` }}>
          <span />
          <span />
        </div>
        <p>{node.labels.join(' · ')}</p>
      </div>
    );
  }
  const attrs = props(node, key, anchors);
  const children = node.children.map((child, index) => renderNode(child, index, anchors));
  if (node.tag === 'a' && String(attrs.href).startsWith('#')) {
    const target = String(attrs.href).slice(1);
    return (
      <button key={key} type="button" className="native-anchor" onClick={() => goToLessonAnchor(target)}>
        {children}
      </button>
    );
  }
  if (node.tag === 'a')
    Object.assign(attrs, { target: '_blank', rel: 'noopener noreferrer', referrerPolicy: 'no-referrer' });
  if (node.tag === 'svg')
    return (
      <div key={key}>
        <p className="native-diagram-help">Percorra o esquema na horizontal para ver os detalhes.</p>
        <div className="native-diagram-view" role="region" aria-label="Esquema da aula" tabIndex={0}>
          {createElement('svg', attrs, children)}
        </div>
      </div>
    );
  if (node.tag === 'table')
    return (
      <div key={key} className="native-table" role="region" aria-label="Tabela da aula" tabIndex={0}>
        {createElement('table', attrs, children)}
      </div>
    );
  return createElement(node.tag, attrs, ...(node.tag === 'br' ? [] : children));
}

// A visão geral carrega depois da aula e nunca a bloqueia: sem resumo ou com falha,
// a aula completa aparece sozinha (lesson-overview, D3).
function useLessonSummary(lesson: NativeLessonDocument | null): LessonSummary | null {
  const [loaded, setLoaded] = useState<{ lesson: NativeLessonDocument; summary: LessonSummary | null } | null>(null);
  useEffect(() => {
    if (!lesson) return;
    const controller = new AbortController();
    void loadLessonSummary(lesson, controller.signal)
      .then((summary) => {
        if (!controller.signal.aborted) setLoaded({ lesson, summary });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ lesson, summary: null });
      });
    return () => controller.abort();
  }, [lesson]);
  return loaded && loaded.lesson === lesson ? loaded.summary : null;
}

export default function NativeLesson({ topicId }: { topicId: string }) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<
    | { topicId: string; phase: 'loading' | 'error' }
    | { topicId: string; phase: 'ready'; document: NativeLessonDocument }
  >({ topicId, phase: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState({ topicId, phase: 'loading' });
    const timer = window.setTimeout(() => {
      controller.abort();
      if (active) setState({ topicId, phase: 'error' });
    }, 12000);
    void loadNativeLesson(topicId, controller.signal)
      .then((document) => {
        if (active && !controller.signal.aborted) setState({ topicId, phase: 'ready', document });
      })
      .catch(() => {
        if (active) setState({ topicId, phase: 'error' });
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [topicId, retry]);
  const current = state.topicId === topicId ? state : { phase: 'loading' as const };
  const lesson = current.phase === 'ready' ? current.document : null;
  const outline = useMemo(() => (lesson ? lessonOutline(lesson) : null), [lesson]);
  const summary = useLessonSummary(lesson);
  if (current.phase === 'loading') return <p role="status">Carregando aula…</p>;
  if (current.phase === 'error')
    return (
      <div className="native-load-error">
        <p role="alert">Não foi possível carregar esta aula.</p>
        <button className="secondary" onClick={() => setRetry((value) => value + 1)}>
          Tentar carregar aula novamente
        </button>
      </div>
    );
  if (current.phase !== 'ready') return null;
  return (
    <>
      {outline && <LessonOutlineNav key={current.document.topicId} sections={outline.sections} />}
      <div className="lesson-column">
        {summary && <LessonOverview key={summary.topicId} summary={summary} />}
        <article
          id={LESSON_TEXT_ID}
          className="native-lesson"
          aria-label={'Conteúdo da aula: ' + current.document.title}
        >
          {current.document.children.map((node, index) => renderNode(node, index, outline?.anchors ?? noAnchors))}
        </article>
      </div>
    </>
  );
}
