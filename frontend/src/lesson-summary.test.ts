import { describe, expect, it } from 'vitest';
import type { NativeLessonDocument } from './native-lesson';
import { lessonOutline } from './lesson-outline';
import {
  MAX_SUMMARY_WORDS,
  countWords,
  lessonText,
  missingNumericTerms,
  numericTerms,
  parseLessonSummary,
  readingMinutes,
  summaryWords,
  titleMatchesOutline,
} from './lesson-summary';

const documents = import.meta.glob<NativeLessonDocument>('./lesson-documents/[A-Z][0-9][0-9].json', {
  eager: true,
  import: 'default',
});
const summaries = import.meta.glob<unknown>('./lesson-summaries/*.json', { eager: true, import: 'default' });
const manifest = import.meta.glob<{ documents: Record<string, string> }>('./lesson-documents/manifest.json', {
  eager: true,
  import: 'default',
})['./lesson-documents/manifest.json'];
const documentFor = (id: string) => documents['./lesson-documents/' + id + '.json'];

function synthetic(topicId = 'A07') {
  const sections = lessonOutline(documentFor(topicId)).sections;
  return {
    format: 'lesson-summary/v1',
    topicId,
    lessonDigest: manifest.documents[topicId + '.json'],
    sections: [
      { sectionId: sections[3].id, title: sections[3].title, paragraphs: ['Ideia central.'], points: ['Ponto.'] },
      { sectionId: sections[5].id, title: sections[5].title, paragraphs: ['Outra ideia.'] },
    ],
  };
}

describe('parseLessonSummary', () => {
  it('aceita um resumo com seções do sumário, em ordem, e completa pontos ausentes', () => {
    const summary = parseLessonSummary(synthetic(), documentFor('A07'));
    expect(summary.sections.map((section) => section.points)).toEqual([['Ponto.'], []]);
    expect(summaryWords(summary)).toBe(countWords(summary.sections.map((s) => s.title).join(' ')) + 5);
  });

  it.each([
    ['formato errado', (value: ReturnType<typeof synthetic>) => ({ ...value, format: 'outro' })],
    ['outra aula', (value: ReturnType<typeof synthetic>) => ({ ...value, topicId: 'A01' })],
    ['sem seções', (value: ReturnType<typeof synthetic>) => ({ ...value, sections: [] })],
    [
      'seção inexistente',
      (value: ReturnType<typeof synthetic>) => ({
        ...value,
        sections: [{ ...value.sections[0], sectionId: 'lesson-A07-s99' }],
      }),
    ],
    [
      'seções fora de ordem',
      (value: ReturnType<typeof synthetic>) => ({ ...value, sections: [value.sections[1], value.sections[0]] }),
    ],
    [
      'seção repetida',
      (value: ReturnType<typeof synthetic>) => ({ ...value, sections: [value.sections[0], value.sections[0]] }),
    ],
    [
      'seção vazia',
      (value: ReturnType<typeof synthetic>) => ({
        ...value,
        sections: [{ ...value.sections[0], paragraphs: [], points: [] }],
      }),
    ],
    [
      'texto vazio',
      (value: ReturnType<typeof synthetic>) => ({
        ...value,
        sections: [{ ...value.sections[0], paragraphs: ['  '] }],
      }),
    ],
  ])('rejeita %s', (_, change) => {
    expect(() => parseLessonSummary(change(synthetic()), documentFor('A07'))).toThrow(/Visão geral inválida/);
  });

  it('calcula o tempo de leitura a 200 palavras por minuto, arredondando para cima', () => {
    expect(readingMinutes(1)).toBe(1);
    expect(readingMinutes(200)).toBe(1);
    expect(readingMinutes(201)).toBe(2);
    expect(readingMinutes(MAX_SUMMARY_WORDS)).toBe(15);
  });

  it('encontra termos numéricos, ordinais e referências legais', () => {
    expect(numericTerms('art. 5º, § 2º da Lei 9.784/1999, prazo de 10 dias e 2,5%')).toEqual([
      '5º',
      '2º',
      '9.784/1999',
      '10',
      '2,5',
    ]);
  });

  it('compara termos numéricos inteiros, não trechos de outros números', () => {
    expect(missingNumericTerms('prazo de 5 dias', 'prazo de 15 dias em 2025')).toEqual(['5']);
    expect(missingNumericTerms('art. 5º', 'art. 15º')).toEqual(['5º']);
    expect(missingNumericTerms('Lei 9.784', 'Lei 9.784/1999')).toEqual(['9.784']);
    expect(missingNumericTerms('prazo de 5 dias', 'prazo de 5 dias')).toEqual([]);
    expect(missingNumericTerms('art. 5º e Lei 9.784/1999', 'Lei 9.784/1999, art. 5º.')).toEqual([]);
  });

  it.each([
    ['igual', '4. Distribuição e registro', '4. Distribuição e registro', true],
    ['redução', 'Exemplos resolvidos', 'Exemplos resolvidos passo a passo', true],
    ['redução com dois-pontos', '6. Explorador: navegação', '6. Explorador de Arquivos: navegação e exibição', true],
    ['palavra nova', '4. Distribuição, carga e registro', '4. Distribuição e registro', false],
    ['palavra trocada', '10. Forma e intimação', '10. Forma e comunicação dos atos', false],
    ['ordem trocada', '4. Registro e distribuição', '4. Distribuição e registro', false],
    ['troca de pontuação', '1. Art. 205: direito', '1. Art. 205 - direito', false],
    ['perda do "?"', '2. Quanto fica no final', '2. Quanto fica no final?', false],
    ['título vazio', ' ', '2. Quanto fica no final?', false],
  ])('título do trecho: %s', (_, title, outlineTitle, expected) => {
    expect(titleMatchesOutline(title, outlineTitle)).toBe(expected);
  });
});

// Verificação do acervo (D2): todo resumo versionado tem de passar aqui.
const entries = Object.entries(summaries).map(([path, value]) => ({
  id: path.replace('./lesson-summaries/', '').replace('.json', ''),
  value,
}));

it('existe a visão geral piloto da A07', () => {
  expect(entries.map((entry) => entry.id)).toContain('A07');
});

describe.each(entries)('visão geral $id', ({ id, value }) => {
  const document = documentFor(id);
  const summary = () => parseLessonSummary(value, document);

  it('é de uma aula existente e válida', () => {
    expect(document).toBeDefined();
    expect(summary().topicId).toBe(id);
  });

  it('corresponde à versão atual da aula', () => {
    expect(summary().lessonDigest).toBe(manifest.documents[id + '.json']);
  });

  it('tem entre 15% e 35% das palavras da aula e no máximo 15 minutos', () => {
    const words = summaryWords(summary());
    const lesson = countWords(lessonText(document));
    expect(words).toBeLessThanOrEqual(Math.min(MAX_SUMMARY_WORDS, Math.floor(lesson * 0.35)));
    expect(words).toBeGreaterThanOrEqual(Math.round(lesson * 0.15));
    expect(readingMinutes(words)).toBeLessThanOrEqual(15);
  });

  it('usa o título da seção no sumário ou uma redução dele', () => {
    const titles = new Map(lessonOutline(document).sections.map((section) => [section.id, section.title]));
    const wrong = summary()
      .sections.filter((section) => !titleMatchesOutline(section.title, titles.get(section.sectionId) ?? ''))
      .map((section) => section.sectionId + ': ' + section.title + ' ≠ ' + titles.get(section.sectionId));
    expect(wrong).toEqual([]);
  });

  it('só cita números, artigos, leis e prazos que estão no texto da aula', () => {
    const lesson = lessonText(document);
    const missing = summary().sections.flatMap((section) =>
      [section.title, ...section.paragraphs, ...section.points]
        .flatMap((text) => missingNumericTerms(text, lesson))
        .map((term) => section.sectionId + ': ' + term),
    );
    expect(missing).toEqual([]);
  });
});
