package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.domain.NotebookStatus;
import br.com.concursosimulator.examdiagnosis.domain.QuestionOutcome;
import br.com.concursosimulator.questionbank.domain.Topic;
import java.util.UUID;

/** Filtros opcionais da seção "Questões de provas"; nulo significa sem filtro. */
public record QuestionFilter(
        UUID examId,
        String disciplineKey,
        String subjectKey,
        Topic topic,
        QuestionOutcome outcome,
        NotebookStatus notebook) {
    public static final QuestionFilter NONE = new QuestionFilter(null, null, null, null, null, null);
}
