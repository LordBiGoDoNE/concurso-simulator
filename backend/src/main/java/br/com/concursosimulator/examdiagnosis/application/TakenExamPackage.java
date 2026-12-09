package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.domain.*;
import java.time.Instant;
import java.util.*;
import java.util.function.IntFunction;

/**
 * Pacote {@code taken-exam-package/v1} já validado: digest canônico, metadados, catálogo, questões sem
 * identificador e imagens. {@link #toExam} é determinístico e só falha se o pacote não tiver sido validado.
 */
public record TakenExamPackage(
        PackageDigest digest,
        ExamMetadata metadata,
        ExamCatalog catalog,
        List<QuestionDraft> questions,
        List<ExamImage> images) {
    public TakenExamPackage {
        Objects.requireNonNull(digest);
        Objects.requireNonNull(metadata);
        Objects.requireNonNull(catalog);
        questions = List.copyOf(questions);
        images = List.copyOf(images);
    }

    /** Questão do pacote antes de receber identificador. */
    public record QuestionDraft(
            int number,
            String subjectKey,
            String theme,
            Integer page,
            ExamText statement,
            List<Alternative> alternatives,
            AnswerKey answerKey,
            MarkedAnswer marked,
            ExamText resolution,
            QuestionOutcome declaredOutcome) {
        public QuestionDraft {
            alternatives = List.copyOf(alternatives);
        }

        public ExamQuestion toQuestion(UUID id) {
            return ExamQuestion.create(
                    id,
                    number,
                    subjectKey,
                    theme,
                    page,
                    statement,
                    alternatives,
                    answerKey,
                    marked,
                    resolution,
                    declaredOutcome);
        }
    }

    public TakenExam toExam(UUID examId, UUID owner, Instant importedAt, IntFunction<UUID> questionIds) {
        var built = questions.stream()
                .map(q -> q.toQuestion(questionIds.apply(q.number())))
                .toList();
        return TakenExam.create(examId, owner, metadata, digest, importedAt, catalog, built, images);
    }
}
