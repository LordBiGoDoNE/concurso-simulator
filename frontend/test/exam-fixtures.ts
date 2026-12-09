// Dados sintéticos de Minhas provas, espelhando skills/taken-exam-extraction/examples/taken-exam-package.json:
// Q1 crase errada, Q2 porcentagem correta, Q3 gráficos com dupla marcação, Q4 lei orgânica em branco e Q5
// porcentagem anulada pela banca. Nenhuma prova real.
export const examId = '70000000-0000-4000-8000-000000000001';
export const otherExamId = '70000000-0000-4000-8000-000000000002';

const tally = (correct: number, wrong: number, blank: number, annulled: number, voided: number) => {
  const assessed = correct + wrong + blank + annulled;
  return {
    correct,
    wrong,
    blank,
    annulled,
    voided,
    assessed,
    percentage: assessed === 0 ? null : Math.round((correct * 10000) / assessed) / 100,
  };
};

export function examSummary(overrides: Record<string, unknown> = {}) {
  return {
    id: examId,
    key: 'exemplo-prefeitura-2026-auxiliar',
    title: 'Prova objetiva sintética de exemplo',
    contest: 'Concurso Exemplo 01/2026',
    board: 'Banca Fictícia',
    year: 2026,
    role: 'Auxiliar Administrativo',
    appliedOn: '2026-11-29',
    canonicalRoleId: 'assistente-administrativo',
    answerKeySource: 'UNOFFICIAL',
    answerKeyNote: 'Exemplo sintético: gabarito resolvido sem fonte oficial. Confira com o gabarito da banca.',
    importedAt: '2026-12-09T12:00:00Z',
    questionCount: 5,
    counts: tally(1, 1, 1, 1, 1),
    pending: 3,
    ...overrides,
  };
}

export function examDiagnosis(overrides: Record<string, unknown> = {}) {
  return {
    exam: examSummary(overrides),
    diagnosis: {
      totals: tally(1, 1, 1, 1, 1),
      examCount: 1,
      pending: 3,
      disciplines: [
        {
          key: 'legislacao-municipal',
          name: 'Legislação Municipal',
          canonicalDisciplineId: null,
          counts: tally(0, 0, 1, 0, 0),
        },
        {
          key: 'matematica',
          name: 'Matemática',
          canonicalDisciplineId: 'matematica-raciocinio',
          counts: tally(1, 0, 0, 1, 1),
        },
        {
          key: 'portugues',
          name: 'Língua Portuguesa',
          canonicalDisciplineId: 'portugues',
          counts: tally(0, 1, 0, 0, 0),
        },
      ],
      subjects: [
        {
          key: 'lei-organica',
          disciplineKey: 'legislacao-municipal',
          name: 'Lei Orgânica do Município',
          canonicalTopicId: null,
          counts: tally(0, 0, 1, 0, 0),
          pending: 1,
          examCount: 1,
        },
        {
          key: 'graficos',
          disciplineKey: 'matematica',
          name: 'Leitura de gráficos',
          canonicalTopicId: 'M07',
          counts: tally(0, 0, 0, 1, 0),
          pending: 1,
          examCount: 1,
        },
        {
          key: 'porcentagem',
          disciplineKey: 'matematica',
          name: 'Porcentagem',
          canonicalTopicId: 'M04',
          counts: tally(1, 0, 0, 0, 1),
          pending: 0,
          examCount: 1,
        },
        {
          key: 'crase',
          disciplineKey: 'portugues',
          name: 'Crase',
          canonicalTopicId: 'P10',
          counts: tally(0, 1, 0, 0, 0),
          pending: 1,
          examCount: 1,
        },
      ],
      prioritySubjectKeys: ['crase', 'graficos', 'lei-organica'],
    },
  };
}

/** Pacote mínimo válido para a leitura local (o servidor é quem valida tudo). */
export function packageText(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    format: 'taken-exam-package/v1',
    exam: {
      key: 'exemplo-prefeitura-2026-auxiliar',
      title: 'Prova objetiva sintética de exemplo',
      contest: 'Concurso Exemplo 01/2026',
      board: 'Banca Fictícia',
      year: 2026,
      role: 'Auxiliar Administrativo',
      answerKeySource: 'UNOFFICIAL',
      answerKeyNote: 'Exemplo sintético.',
      ...overrides,
    },
    disciplines: [{ key: 'portugues', name: 'Língua Portuguesa', canonicalDisciplineId: 'portugues' }],
    subjects: [{ key: 'crase', disciplineKey: 'portugues', name: 'Crase', canonicalTopicId: 'P10' }],
    questions: [1, 2, 3, 4, 5].map((number) => ({
      number,
      subjectKey: 'crase',
      statement: { text: `Enunciado sintético ${number}.`, images: [] },
      alternatives: ['A', 'B'].map((letter) => ({ letter, text: `Alternativa ${letter}.`, images: [] })),
      answer: { letter: 'A' },
      marked: ['A'],
    })),
    images: [],
  });
}

export const jsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
