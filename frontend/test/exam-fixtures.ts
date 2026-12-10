// Dados sintéticos de Minhas provas, espelhando skills/taken-exam-extraction/examples/taken-exam-package.json:
// Q1 crase errada, Q2 porcentagem correta, Q3 gráficos com dupla marcação, Q4 lei orgânica em branco e Q5
// porcentagem anulada pela banca. Nenhuma prova real. Na Q3 a letra certa (B) está entre as marcadas.
export const examId = '70000000-0000-4000-8000-000000000001';
export const otherExamId = '70000000-0000-4000-8000-000000000002';

export const tally = (
  correct: number,
  wrong: number,
  blank: number,
  annulled: number,
  voided: number,
  annulledIncludingKey = annulled,
) => {
  const assessed = correct + wrong + blank + annulled;
  return {
    correct,
    wrong,
    blank,
    annulled,
    annulledIncludingKey,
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
      statement: `Enunciado sintético ${number}.`,
      alternatives: ['A', 'B'].map((letter) => ({ letter, text: `Alternativa ${letter}.` })),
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

// --- Questões de provas, imagens, novas tentativas e consolidado (grupo 9) ---------------------------------------
/** Foto sintética da página 3 do exemplo da skill (questões 2 e 3). */
export const imageSha = 'f0e33ab2ba55d38e134dbdafeeb7747d8b63ac3ec034ac4b20ce52be7fe27f48';
/** Foto sintética da página 2 do exemplo da skill (questão 1). */
export const page2Sha = 'b06f221e25c370ea819f9d10f9b29a9c4e0638b41cff2428c68e9600ec955af2';
export const imageBase64 =
  'iVBORw0KGgoAAAANSUhEUgAAALQAAADwCAAAAACMbxGUAAABc0lEQVR42u3cQQ6CMBAF0B7bk3hdjEZZqBCJoZ3pvFkQNCzeov3TloR2SVgtKXpJVtDQ0NHQ7VXrz6//LxvPQ0+P3rluFXQd9DpG3+6/4sJNROjzx/T++A46EaGHoqN3RGjraWhoaGhoaOgd9HVcQUOfgpYe0NCVmgs0dCe09ICGnqe5QEOHQUsPaOgpdy7Q0GPR0gMaesLmAg09Gi09oKFrv9A/EDzQ0NIDGrpqc4GGDoGWHtDQtXYu0NBd0NIDGtrOBRraRISG1lxGLV+hoX9HSw9o6ImbCzT0KLT0gIauvHOBhj4JLT2goSs0F2jozmjpAT0fuo36qPQ/6dHu7oc9boZAQx+ciM/ZmCs9EqLX4QEN/bk0vV+6H4CkPMuDToG2noaGnuRYDBo6Elp6QENDQ0NDe2N76voFGlp6QEPXbC7Q0EHQ0gMaeprmAg0dBy09oKELHItBQ/dGSw9oaGhoaGhoaGhoaGhoaOhNdL5Kib4BJcBlBYNCoUMAAAAASUVORK5CYII=';
export const page2Base64 =
  'iVBORw0KGgoAAAANSUhEUgAAALQAAADwCAAAAACMbxGUAAABdklEQVR42u3dQQ6CMBAFUI7tSbguKtEuDBCj0M60rwuixsVblD+dRup0SzimpOgl2YCGho6Gnt6jvN38fNn5PnT36IPr3oAeB13m6MfrTVy4GxH6+jl9PL/bzmbomOjoFRHaehoaGhoaGhr6AD1HGNDQJ6KlBzR018UFGroNWnpAQ4/RuUBDV0VLD2jokbbFoKEroaUHNHSfxQUauilaekBD9965QEM3QEsPaOgeiws0dGO09ICGzl9coKHDoaUHNPTwz7lAQ5+Plh7Q0NDQ0NCWppc2wNDQ0gMaWnE5PWSgob9HSw9o6H6LCzR0M7T0gIYepXOBXtHlTOkpE/p5FvZ6HnYa9ENb0InSA7oa+kWGvrq4VEiPv8MFuhl6fl6a7o9ZmkJDQ0NDQ9v3iNXhQkNLD2hoxcVRztAOzYaGVlzi/1gdGlp6QEOPU1ygoQOipQc09AidCzR0ZbT0gIb2L9jQ0G5EaGhoaGhoaGhoaOhf0PlGSvQd+pc5i/sNJDUAAAAASUVORK5CYII=';
export const imageDescription = 'Foto da página 3 da prova';
export const photo = (page: number) => ({
  page,
  sha256: page === 2 ? page2Sha : imageSha,
  description: `Foto da página ${page} da prova`,
});
export const questionId = (n: number) => `71000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const alternatives = (texts: string[]) => texts.map((text, i) => ({ letter: String.fromCharCode(65 + i), text }));
const disciplines = {
  portugues: { key: 'portugues', name: 'Língua Portuguesa', canonicalDisciplineId: 'portugues' },
  matematica: { key: 'matematica', name: 'Matemática', canonicalDisciplineId: 'matematica-raciocinio' },
  legislacao: { key: 'legislacao-municipal', name: 'Legislação Municipal', canonicalDisciplineId: null },
};
const subjects = {
  crase: { key: 'crase', name: 'Crase', canonicalTopicId: 'P10' },
  porcentagem: { key: 'porcentagem', name: 'Porcentagem', canonicalTopicId: 'M04' },
  graficos: { key: 'graficos', name: 'Leitura de gráficos', canonicalTopicId: 'M07' },
  leiOrganica: { key: 'lei-organica', name: 'Lei Orgânica do Município', canonicalTopicId: null },
};
const base = (number: number) => ({
  id: questionId(number),
  examId,
  examTitle: 'Prova objetiva sintética de exemplo',
  answerKeySource: 'UNOFFICIAL',
  number,
  theme: null as string | null,
  page: [2, 3, 3, 4, 4][number - 1] as number | null,
  sourcePages: [[2], [3], [3, 4], [4], [4]][number - 1],
  photos: [[photo(2)], [photo(3)], [photo(3)], [], []][number - 1] as unknown[],
  retryCount: 0,
  resolution: null as unknown,
  markedIncludesKey: null as boolean | null,
});
/** As cinco questões do pacote de exemplo, como o servidor as devolve (pendentes sem gabarito nem resolução). */
export const examQuestions = (): Record<number, Record<string, unknown>> => ({
  1: {
    ...base(1),
    theme: 'Crase antes de palavra feminina',
    discipline: disciplines.portugues,
    subject: subjects.crase,
    statement: 'Assinale a frase em que o acento indicativo de crase está empregado corretamente.',
    alternatives: alternatives([
      'Entreguei o ofício à diretora da escola.',
      'Começou à chover durante a reunião.',
      'Fiquei frente à frente com o problema.',
      'Refiro-me à você, servidor recém-chegado.',
    ]),
    marked: ['B'],
    outcome: 'WRONG',
    notebook: 'PENDING',
    answer: null,
  },
  2: {
    ...base(2),
    discipline: disciplines.matematica,
    subject: subjects.porcentagem,
    statement: 'Um material de escritório custava R$ 80,00 e teve aumento de 15%. Qual é o novo preço?',
    alternatives: alternatives(['R$ 90,00', 'R$ 92,00', 'R$ 95,00', 'R$ 96,00']),
    marked: ['B'],
    outcome: 'CORRECT',
    notebook: 'NOT_IN_NOTEBOOK',
    answer: { letter: 'B', voided: false },
  },
  3: {
    ...base(3),
    discipline: disciplines.matematica,
    subject: subjects.graficos,
    statement:
      'O gráfico mostra o número de atendimentos por dia em uma semana. Em quantos dias houve mais atendimentos que no dia anterior?\n[Figura: gráfico de barras com cinco dias úteis.]',
    alternatives: alternatives(['1', '2', '3', '4']),
    marked: ['A', 'B'],
    outcome: 'ANNULLED_MULTIPLE_MARK',
    markedIncludesKey: true,
    notebook: 'PENDING',
    answer: null,
  },
  4: {
    ...base(4),
    discipline: disciplines.legislacao,
    subject: subjects.leiOrganica,
    statement: 'Segundo a Lei Orgânica fictícia deste exemplo, quem promulga as emendas à Lei Orgânica?',
    alternatives: alternatives([
      'O Prefeito.',
      'A Mesa da Câmara Municipal.',
      'O Tribunal de Contas.',
      'O Secretário de Governo.',
    ]),
    marked: [],
    outcome: 'BLANK',
    notebook: 'PENDING',
    answer: null,
  },
  5: {
    ...base(5),
    discipline: disciplines.matematica,
    subject: subjects.porcentagem,
    statement: 'Questão que a banca anulou neste exemplo sintético.',
    alternatives: alternatives(['10%', '20%', '30%', '40%']),
    marked: ['C'],
    outcome: 'VOIDED_BY_BOARD',
    notebook: 'NOT_IN_NOTEBOOK',
    answer: { letter: null, voided: true },
  },
});
export const correctLetters: Record<number, string> = { 1: 'A', 3: 'B', 4: 'B' };
export const resolutionText: Record<number, string> = {
  1: 'Resolução sintética: há crase em “à diretora” porque entregar pede a preposição a e diretora admite o artigo a.',
  3: 'Resolução sintética: as barras sobem de segunda para terça e de terça para quarta.',
};
export function examQuestion(number: number, overrides: Record<string, unknown> = {}) {
  return { ...examQuestions()[number], ...overrides };
}
/** A pendente depois de resolvida: gabarito e resolução passam a vir na leitura. */
export function resolvedQuestion(number: number, overrides: Record<string, unknown> = {}) {
  return examQuestion(number, {
    notebook: 'RESOLVED',
    retryCount: 1,
    answer: { letter: correctLetters[number], voided: false },
    resolution: resolutionText[number] ?? null,
    ...overrides,
  });
}
export function questionPage(items: unknown[], page = 0, size = 20, total = items.length) {
  return { items, page, size, total };
}
export function imageContent(overrides: Record<string, unknown> = {}) {
  return { sha256: imageSha, mediaType: 'image/png', description: imageDescription, base64: imageBase64, ...overrides };
}
/** Resposta da rota de foto conforme o SHA-256 pedido na URL (páginas 2 e 3 do exemplo). */
export function imageContentFor(url: URL) {
  const sha256 = url.pathname.split('/').pop() ?? '';
  return imageContent(
    sha256 === page2Sha
      ? { sha256, description: 'Foto da página 2 da prova', base64: page2Base64 }
      : sha256 === imageSha
        ? {}
        : { sha256 },
  );
}
export function retryOutcome(number: number, chosenLetter: string, operationId: string, replayed = false) {
  const correct = chosenLetter === correctLetters[number];
  return {
    questionId: questionId(number),
    operationId,
    chosenLetter,
    correct,
    correctLetter: correctLetters[number],
    resolution: resolutionText[number] ?? null,
    notebook: correct ? 'RESOLVED' : 'PENDING',
    answeredAt: '2026-12-09T13:00:00Z',
    replayed,
  };
}
/** Consolidado da conta com a prova sintética: três pendentes (crase, gráficos e lei orgânica). */
export function examOverview() {
  const { diagnosis } = examDiagnosis();
  return {
    diagnosis,
    notebook: {
      pending: 3,
      resolved: 0,
      subjects: [
        { key: 'crase', pending: 1, resolved: 0 },
        { key: 'graficos', pending: 1, resolved: 0 },
        { key: 'lei-organica', pending: 1, resolved: 0 },
      ],
    },
  };
}

const planItem = (
  activity: string,
  subjectKey: string | null,
  canonicalTopicId: string | null,
  minutes: number,
  mock: Record<string, unknown> | null = null,
) => ({ activity, subjectKey, canonicalTopicId, minutes, mock });
/**
 * Plano exam-study-plan/v1 da prova sintética: hoje 09/12/2026, prova em 12/12 (3 dias) e 3 h por dia. Gráficos
 * (M07) e crase (P10) são FOCO, lei orgânica não tem canônico (só caderno e estudo sem link) e porcentagem é
 * MANUTENÇÃO. Dia 1 de estudo, dia 2 de simulado de reforço e dia 3 de revisão leve.
 */
export function studyPlan(overrides: Record<string, unknown> = {}) {
  return {
    policy: 'exam-study-plan/v1',
    today: '2026-12-09',
    examDate: '2026-12-12',
    minutesPerDay: 180,
    horizon: 3,
    subjects: [
      ['graficos', 'Leitura de gráficos', 'matematica', 'M07', 1, 'FOCUS', 60],
      ['crase', 'Crase', 'portugues', 'P10', 1, 'FOCUS', 60],
      ['lei-organica', 'Lei Orgânica do Município', 'legislacao-municipal', null, 1, 'FOCUS', 60],
      ['porcentagem', 'Porcentagem', 'matematica', 'M04', 0, 'MAINTENANCE', 0],
    ].map(([key, name, disciplineKey, canonicalTopicId, m, cls, minutes], index) => ({
      rank: index + 1,
      key,
      name,
      disciplineKey,
      canonicalTopicId,
      q: 1,
      m,
      p: m,
      r: 1,
      priority: m ? '0.500' : '0.167',
      class: cls,
      minutes,
    })),
    days: [
      {
        date: '2026-12-09',
        kind: 'STUDY',
        minutes: 180,
        items: [
          planItem('NOTEBOOK', 'graficos', 'M07', 15),
          planItem('LESSON', 'crase', 'P10', 45),
          planItem('PRACTICE', 'graficos', 'M07', 45),
          planItem('NOTEBOOK', 'crase', 'P10', 15),
          planItem('NOTEBOOK', 'lei-organica', null, 15),
          planItem('STUDY', 'lei-organica', null, 45),
        ],
      },
      {
        date: '2026-12-10',
        kind: 'MOCK_EXAM',
        minutes: 180,
        items: [
          planItem('MOCK_EXAM', null, null, 180, {
            roleId: 'assistente-administrativo',
            topicIds: ['M07', 'P10'],
            questionCount: 40,
          }),
        ],
      },
      {
        date: '2026-12-11',
        kind: 'LIGHT_REVIEW',
        minutes: 60,
        items: [
          planItem('LIGHT_REVIEW', 'graficos', 'M07', 15),
          planItem('LIGHT_REVIEW', 'crase', 'P10', 15),
          planItem('LIGHT_REVIEW', 'lei-organica', null, 15),
          planItem('LIGHT_REVIEW', 'porcentagem', 'M04', 15),
        ],
      },
    ],
    ...overrides,
  };
}

/** Consolidado de uma conta sem provas. */
export function emptyExamOverview() {
  return {
    diagnosis: {
      totals: tally(0, 0, 0, 0, 0),
      examCount: 0,
      pending: 0,
      disciplines: [],
      subjects: [],
      prioritySubjectKeys: [],
    },
    notebook: { pending: 0, resolved: 0, subjects: [] },
  };
}
