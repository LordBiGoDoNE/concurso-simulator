package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.domain.*;
import java.time.Instant;
import java.util.*;
import java.util.function.IntFunction;

/**
 * Pacote {@code taken-exam-package/v1} já validado: digest canônico, metadados, catálogo, questões sem
 * identificador e fotos das páginas. {@link #toExam} é determinístico e só falha se o pacote não tiver sido validado.
 */
public record TakenExamPackage(
        PackageDigest digest,
        ExamMetadata metadata,
        ExamCatalog catalog,
        List<QuestionDraft> questions,
        List<PagePhoto> photos) {
    public TakenExamPackage {
        Objects.requireNonNull(digest);
        Objects.requireNonNull(metadata);
        Objects.requireNonNull(catalog);
        questions = List.copyOf(questions);
        photos = List.copyOf(photos);
    }

    /** Questão do pacote antes de receber identificador. */
    public record QuestionDraft(
            int number,
            String subjectKey,
            String theme,
            Integer page,
            List<Integer> sourcePages,
            ExamText statement,
            List<Alternative> alternatives,
            AnswerKey answerKey,
            MarkedAnswer marked,
            ExamText resolution,
            QuestionOutcome declaredOutcome) {
        public QuestionDraft {
            alternatives = List.copyOf(alternatives);
            sourcePages = sourcePages == null ? null : List.copyOf(sourcePages);
        }

        /** Páginas de origem como o domínio as entende: {@code sourcePages} ou {@code [page]}. */
        public List<Integer> effectivePages() {
            return sourcePages != null ? sourcePages : page == null ? List.of() : List.of(page);
        }

        /** A questão ligada às fotos do pacote das suas páginas de origem. */
        public ExamQuestion toQuestion(UUID id, Map<Integer, SourcePhoto> photosByPage) {
            return ExamQuestion.create(
                    id,
                    number,
                    subjectKey,
                    theme,
                    page,
                    sourcePages,
                    statement,
                    alternatives,
                    answerKey,
                    marked,
                    resolution,
                    effectivePages().stream()
                            .map(photosByPage::get)
                            .filter(Objects::nonNull)
                            .toList(),
                    declaredOutcome);
        }
    }

    public TakenExam toExam(UUID examId, UUID owner, Instant importedAt, IntFunction<UUID> questionIds) {
        var byPage = new HashMap<Integer, SourcePhoto>();
        photos.forEach(p -> byPage.putIfAbsent(p.page(), p.source()));
        var built = questions.stream()
                .map(q -> q.toQuestion(questionIds.apply(q.number()), byPage))
                .toList();
        return TakenExam.create(examId, owner, metadata, digest, importedAt, catalog, built, photos);
    }
}
