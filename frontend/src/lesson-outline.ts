import type { ElementNode, LessonNode, NativeLessonDocument } from './native-lesson';

// Sumário da aula derivado do documento já validado (lesson-reading-outline, D1/D2).
// Não altera o documento: as âncoras que faltam ficam num mapa que o leitor aplica
// só na renderização, em espaço próprio (`leitura-<ID>-…`), fora dos IDs `lesson-<ID>-`
// que o validador reserva ao conteúdo.

export interface OutlineSubsection {
  id: string;
  title: string;
}
export interface OutlineSection {
  id: string;
  title: string;
  subsections: OutlineSubsection[];
}
export interface LessonOutline {
  sections: OutlineSection[];
  /** IDs que o leitor atribui a blocos e subtítulos que não têm ID próprio. */
  anchors: WeakMap<ElementNode, string>;
}

const element = (node: LessonNode): node is ElementNode =>
  typeof node !== 'string' && 'children' in node && !('svg' in node);

function text(node: LessonNode): string {
  return element(node) ? node.children.map(text).join('') : typeof node === 'string' ? node : '';
}
const clean = (value: string) => value.replace(/\s+/g, ' ').trim();

function headings(node: ElementNode, tag: 'h2' | 'h3', found: ElementNode[] = []): ElementNode[] {
  for (const child of node.children) {
    if (!element(child)) continue;
    if (child.tag === tag) found.push(child);
    else headings(child, tag, found);
  }
  return found;
}

export function lessonOutline(document: NativeLessonDocument): LessonOutline {
  const anchors = new WeakMap<ElementNode, string>();
  const sections: OutlineSection[] = [];
  for (const block of document.children) {
    if (!element(block)) continue;
    const [heading] = headings(block, 'h2');
    const title = heading ? clean(text(heading)) : '';
    if (!title) continue;
    const position = sections.length + 1;
    const own = block.attrs?.id;
    const id = own ?? `leitura-${document.topicId}-${position}`;
    if (!own) anchors.set(block, id);
    const subsections = headings(block, 'h3')
      .map((node) => ({ node, title: clean(text(node)) }))
      .filter((item) => item.title)
      .map(({ node, title: subtitle }, index) => {
        const subId = node.attrs?.id ?? `leitura-${document.topicId}-${position}-${index + 1}`;
        if (!node.attrs?.id) anchors.set(node, subId);
        return { id: subId, title: subtitle };
      });
    sections.push({ id, title, subsections });
  }
  return { sections, anchors };
}
