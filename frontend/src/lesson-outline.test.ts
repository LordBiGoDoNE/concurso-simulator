import { expect, it } from 'vitest';
import catalog from './lesson-catalog.json';
import { lessonOutline } from './lesson-outline';
import type { ElementNode, LessonNode, NativeLessonDocument } from './native-lesson';

const documents = import.meta.glob<NativeLessonDocument>('./lesson-documents/[A-Z][0-9][0-9].json', {
  eager: true,
  import: 'default',
});
const documentFor = (id: string) => documents['./lesson-documents/' + id + '.json'];
const isElement = (node: LessonNode): node is ElementNode =>
  typeof node !== 'string' && 'children' in node && !('svg' in node);
const text = (node: LessonNode): string =>
  typeof node === 'string' ? node : isElement(node) ? node.children.map(text).join('') : '';
const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
function all(node: ElementNode, tag: string): ElementNode[] {
  return node.children.flatMap((child) =>
    isElement(child) ? (child.tag === tag ? [child] : []).concat(all(child, tag)) : [],
  );
}
function ids(children: LessonNode[]): string[] {
  return children.flatMap((node) =>
    isElement(node) ? (node.attrs?.id ? [node.attrs.id] : []).concat(ids(node.children)) : [],
  );
}

it('as 51 aulas geram uma entrada por bloco, com o h2 do bloco e os h3 na ordem do texto', () => {
  expect(catalog.topics).toHaveLength(51);
  for (const topic of catalog.topics) {
    const document = documentFor(topic.id);
    const original = JSON.stringify(document);
    const blocks = document.children.filter(isElement);
    const { sections, anchors } = lessonOutline(document);
    expect(JSON.stringify(document), topic.id).toBe(original);
    expect(sections, topic.id).toHaveLength(blocks.length);
    blocks.forEach((block, index) => {
      const section = sections[index];
      const [heading] = all(block, 'h2');
      expect(section.title, topic.id).toBe(clean(text(heading)));
      expect(section.title, topic.id).not.toBe('');
      expect(section.id, topic.id).toBe(block.attrs?.id ?? `leitura-${topic.id}-${index + 1}`);
      expect(anchors.get(block), topic.id).toBe(block.attrs?.id ? undefined : section.id);
      const subtitles = all(block, 'h3');
      expect(section.subsections.map((item) => item.title)).toEqual(subtitles.map((node) => clean(text(node))));
      section.subsections.forEach((item, position) => {
        expect(item.id).toBe(`leitura-${topic.id}-${index + 1}-${position + 1}`);
        expect(anchors.get(subtitles[position])).toBe(item.id);
      });
    });
    const generated = sections.flatMap((section) => [section.id, ...section.subsections.map((item) => item.id)]);
    const content = ids(document.children);
    expect(new Set(generated).size, topic.id).toBe(generated.length);
    for (const id of generated.filter((value) => !content.includes(value))) {
      expect(id, topic.id).toMatch(new RegExp(`^leitura-${topic.id}-\\d+(?:-\\d+)?$`));
    }
    expect(
      content.every((id) => id.startsWith(`lesson-${topic.id}-`)),
      topic.id,
    ).toBe(true);
  }
});

it('A07 expõe as 14 seções numeradas e os subtítulos sob a seção certa', () => {
  const { sections } = lessonOutline(documentFor('A07'));
  const numbered = sections.filter((section) => /^\d+\. /.test(section.title));
  expect(numbered.map((section) => section.title.split('.')[0])).toEqual(
    Array.from({ length: 14 }, (_, index) => String(index + 1)),
  );
  const lgpd = sections.find((section) => section.title === '9. LGPD: alcance e conceitos do art. 5º');
  expect(lgpd?.id).toBe('lesson-A07-s9');
  expect(lgpd?.subsections.map((item) => item.title)).toContain('Anonimização e pseudonimização');
  expect(sections.at(-1)?.title).toBe('Referências e conteúdos auxiliares');
});

it('ignora texto solto e blocos sem título de seção', () => {
  const document: NativeLessonDocument = {
    format: 'native-lesson/v1',
    topicId: 'P01',
    title: 'Aula',
    children: [
      '\n',
      { tag: 'div', children: [{ tag: 'p', children: ['sem título'] }] },
      {
        tag: 'section',
        children: [
          { tag: 'h2', children: ['  Primeira   seção '] },
          { tag: 'h3', children: [' '] },
        ],
      },
    ],
  };
  const { sections } = lessonOutline(document);
  expect(sections).toEqual([{ id: 'leitura-P01-1', title: 'Primeira seção', subsections: [] }]);
});
