import { fetchLessonAsset, type LessonNode, type NativeLessonDocument } from './native-lesson';
import { lessonOutline } from './lesson-outline';

// Visão geral da aula (lesson-overview, D1–D3): resumo em texto puro, um trecho por
// seção do sumário, guardado à parte dos documentos nativos.

export interface SummarySection {
  sectionId: string;
  title: string;
  paragraphs: string[];
  points: string[];
}
export interface LessonSummary {
  format: 'lesson-summary/v1';
  topicId: string;
  lessonDigest: string;
  sections: SummarySection[];
}

export const WORDS_PER_MINUTE = 200;
export const MAX_SUMMARY_WORDS = 15 * WORDS_PER_MINUTE;

/** Todo o texto de leitura da aula, inclusive legendas, figuras e animações. */
export function lessonText(document: NativeLessonDocument): string {
  const parts: string[] = [];
  const visit = (node: LessonNode | undefined): void => {
    if (node === undefined) return;
    if (typeof node === 'string') {
      parts.push(node);
      return;
    }
    if (node.tag === 'animation' && 'svg' in node) {
      parts.push(node.title, node.description, ...(node.steps ?? []).map((step) => step.caption));
      visit(node.svg);
      return;
    }
    if (node.tag === 'percentage-grid' && 'label' in node) parts.push(node.label);
    if (node.tag === 'percentage-bar' && 'labels' in node) parts.push(...node.labels);
    if ('children' in node) node.children.forEach(visit);
  };
  document.children.forEach(visit);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export const countWords = (value: string): number => value.split(/\s+/).filter(Boolean).length;

export function summaryWords(summary: LessonSummary): number {
  return summary.sections.reduce(
    (total, section) =>
      total +
      [section.title, ...section.paragraphs, ...section.points].reduce((sum, text) => sum + countWords(text), 0),
    0,
  );
}

export const readingMinutes = (words: number): number => Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));

/** Termos que a visão geral só pode citar se existirem no texto da aula (D2). */
export const numericTerms = (value: string): string[] => value.match(/\d+(?:[.,/]\d+)*[ºª°]?/g) ?? [];

/**
 * Termos numéricos de `text` que não existem como termo inteiro em `lesson` (D2).
 * Compara tokens, não substrings: "5" não é aceito só porque a aula tem "15" ou "2025".
 */
export function missingNumericTerms(text: string, lesson: string): string[] {
  const known = new Set(numericTerms(lesson));
  return numericTerms(text).filter((term) => !known.has(term));
}

const titleWords = (value: string): string[] => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const titleMarks = (value: string): string[] => value.match(/[^\p{L}\p{N}\s]/gu) ?? [];
const finalMark = (value: string): string => /[?!.:]$/.exec(value.trim())?.[0] ?? '';

/**
 * O título do trecho é o título da seção no sumário ou uma redução dele (D1): só palavras
 * desse título, na mesma ordem, sem pontuação que ele não tenha e com a mesma pontuação final.
 */
export function titleMatchesOutline(title: string, outlineTitle: string): boolean {
  if (title === outlineTitle) return true;
  const wanted = titleWords(title);
  let found = 0;
  for (const word of titleWords(outlineTitle)) if (found < wanted.length && wanted[found] === word) found++;
  return (
    wanted.length > 0 &&
    found === wanted.length &&
    titleMarks(title).every((mark) => outlineTitle.includes(mark)) &&
    finalMark(title) === finalMark(outlineTitle)
  );
}

const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const texts = (value: unknown): value is string[] => Array.isArray(value) && value.every(text);

function invalid(reason: string): never {
  throw new Error('Visão geral inválida: ' + reason);
}

export function parseLessonSummary(value: unknown, document: NativeLessonDocument): LessonSummary {
  if (typeof value !== 'object' || value === null) invalid('formato');
  const data = value as Record<string, unknown>;
  if (data.format !== 'lesson-summary/v1') invalid('formato');
  if (data.topicId !== document.topicId) invalid('aula');
  if (!text(data.lessonDigest)) invalid('versão da aula');
  if (!Array.isArray(data.sections) || data.sections.length === 0) invalid('seções');
  const order = lessonOutline(document).sections.map((section) => section.id);
  let last = -1;
  const sections = data.sections.map((item: unknown): SummarySection => {
    if (typeof item !== 'object' || item === null) invalid('seção');
    const section = item as Record<string, unknown>;
    const index = typeof section.sectionId === 'string' ? order.indexOf(section.sectionId) : -1;
    if (index < 0) invalid('seção desconhecida');
    if (index <= last) invalid('seções fora de ordem');
    last = index;
    if (!text(section.title)) invalid('título');
    const paragraphs = section.paragraphs ?? [];
    const points = section.points ?? [];
    if (!texts(paragraphs) || !texts(points)) invalid('texto');
    if (paragraphs.length + points.length === 0) invalid('seção vazia');
    return { sectionId: section.sectionId as string, title: section.title, paragraphs, points };
  });
  return { format: 'lesson-summary/v1', topicId: document.topicId, lessonDigest: data.lessonDigest, sections };
}

const assets = import.meta.glob<string>('./lesson-summaries/[A-Z][0-9][0-9].json', {
  eager: true,
  query: '?url',
  import: 'default',
});
export const hasLessonSummary = (topicId: string): boolean => './lesson-summaries/' + topicId + '.json' in assets;

/** Carrega a visão geral; `null` quando a aula não tem uma. Falhas viram exceção (D3). */
export async function loadLessonSummary(
  document: NativeLessonDocument,
  signal: AbortSignal,
): Promise<LessonSummary | null> {
  const url = assets['./lesson-summaries/' + document.topicId + '.json'];
  if (!url) return null;
  return parseLessonSummary(await fetchLessonAsset(url, signal), document);
}
