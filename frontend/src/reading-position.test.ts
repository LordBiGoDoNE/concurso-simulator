import { expect, it } from 'vitest';
import { readingLine, readingPosition } from './reading-position';

const sections = [100, 900, 2000];
const subsections = [[], [1100, 1500], [2300]];

it('linha de leitura fica a 30% da altura útil da janela', () => {
  expect(readingLine(1000)).toBe(300);
  expect(readingLine(1000, 100)).toBe(370);
});

it('antes da primeira seção, a primeira fica marcada sem subtítulo', () => {
  expect(readingPosition(sections, subsections, 50, false)).toEqual({ section: 0, subsection: -1 });
});

it('marca a última seção cujo topo passou da linha, ao descer e ao subir', () => {
  expect(readingPosition(sections, subsections, 1000, false)).toEqual({ section: 1, subsection: -1 });
  expect(readingPosition(sections, subsections, 1600, false)).toEqual({ section: 1, subsection: 1 });
  expect(readingPosition(sections, subsections, 2400, false)).toEqual({ section: 2, subsection: 0 });
  expect(readingPosition(sections, subsections, 1200, false)).toEqual({ section: 1, subsection: 0 });
});

it('no fim da página marca a última seção mesmo antes de o título alcançar a linha', () => {
  expect(readingPosition(sections, subsections, 1600, true)).toEqual({ section: 2, subsection: -1 });
});

it('sumário vazio não aponta seção', () => {
  expect(readingPosition([], [], 300, false)).toEqual({ section: -1, subsection: -1 });
});
