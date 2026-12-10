// Public selection only; no attempt, account, result or command is kept here.
export interface DirectedPractice {
  roleId: string;
  disciplineId: string;
  topicId: string;
}
/**
 * Simulado de reforço do plano de ação (exam-study-plan): vários assuntos canônicos, na ordem de prioridade, e a
 * quantidade de questões sugerida. `roleId` vazio: nenhuma prova indica cargo do app e a pessoa escolhe no composer.
 */
export interface ReinforcementMock {
  roleId: string;
  topicIds: string[];
  questionCount: number;
}
/** Preenchimento inicial do composer: prática de um assunto ou simulado de reforço com vários. */
export type ComposerPrefill = DirectedPractice | ReinforcementMock;
export const isReinforcement = (prefill: ComposerPrefill): prefill is ReinforcementMock => 'topicIds' in prefill;

/**
 * Distribui `questionCount` entre os assuntos (partes iguais; a sobra vai para os primeiros, os mais prioritários) e
 * soma por disciplina, na ordem do primeiro assunto de cada uma. `null` se algum assunto não está no catálogo.
 */
export function reinforcementPortions(
  mock: ReinforcementMock,
  topics: readonly { id: string; disciplineId: string }[],
) {
  const count = mock.topicIds.length;
  if (!count) return null;
  const portions = new Map<string, { quantity: number; topicIds: string[] }>();
  for (const [index, topicId] of mock.topicIds.entries()) {
    const topic = topics.find((t) => t.id === topicId);
    if (!topic) return null;
    const quantity = Math.floor(mock.questionCount / count) + (index < mock.questionCount % count ? 1 : 0);
    const portion = portions.get(topic.disciplineId) ?? { quantity: 0, topicIds: [] };
    portions.set(topic.disciplineId, {
      quantity: portion.quantity + quantity,
      topicIds: [...portion.topicIds, topicId],
    });
  }
  return [...portions].map(([disciplineId, portion]) => ({ disciplineId, ...portion }));
}
