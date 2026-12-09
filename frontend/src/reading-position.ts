// Posição de leitura da aula (lesson-reading-outline, D3). Funções puras: recebem
// posições já medidas (topo de cada seção e de cada subtítulo, relativos à janela)
// e devolvem a seção e o subtítulo atuais. A medição fica no componente.

export interface ReadingPosition {
  /** Índice da seção atual no sumário. */
  section: number;
  /** Índice do subtítulo atual dentro da seção, ou -1 antes do primeiro. */
  subsection: number;
}

/** Linha de leitura: 30% da altura útil da janela, abaixo de qualquer faixa fixa no topo. */
export function readingLine(viewportHeight: number, topOffset = 0): number {
  return topOffset + (viewportHeight - topOffset) * 0.3;
}

function lastAtOrAbove(tops: readonly number[], line: number): number {
  let found = -1;
  tops.forEach((top, index) => {
    if (top <= line) found = index;
  });
  return found;
}

export function readingPosition(
  sectionTops: readonly number[],
  subsectionTops: readonly (readonly number[])[],
  line: number,
  atEnd: boolean,
): ReadingPosition {
  if (!sectionTops.length) return { section: -1, subsection: -1 };
  const section = atEnd ? sectionTops.length - 1 : Math.max(0, lastAtOrAbove(sectionTops, line));
  return { section, subsection: lastAtOrAbove(subsectionTops[section] ?? [], line) };
}
