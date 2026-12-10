package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.application.port.ExamQuestionStore;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamStore;
import br.com.concursosimulator.examdiagnosis.domain.ExamDiagnosis;
import br.com.concursosimulator.examdiagnosis.domain.ExamQuestion;
import br.com.concursosimulator.examdiagnosis.domain.Letter;
import br.com.concursosimulator.examdiagnosis.domain.Retry;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Questões de provas da conta, imagens, novas tentativas do caderno de erros e diagnóstico consolidado (D5, D6). Toda
 * leitura é do dono; questão ou imagem de outra conta é indistinguível de inexistente.
 */
public final class ExamNotebookUseCases {
    private final ExamQuestionStore questions;
    private final TakenExamStore exams;
    private final Clock clock;
    private final Supplier<UUID> ids;

    public ExamNotebookUseCases(ExamQuestionStore questions, TakenExamStore exams, Clock clock) {
        this(questions, exams, clock, UUID::randomUUID);
    }

    public ExamNotebookUseCases(ExamQuestionStore questions, TakenExamStore exams, Clock clock, Supplier<UUID> ids) {
        this.questions = Objects.requireNonNull(questions);
        this.exams = Objects.requireNonNull(exams);
        this.clock = Objects.requireNonNull(clock);
        this.ids = Objects.requireNonNull(ids);
    }

    /** Tentativa registrada (ou a original, no replay) com a questão e a situação atual no caderno. */
    public record RetryResult(QuestionRecord record, Retry retry, boolean replayed) {
        public RetryResult {
            Objects.requireNonNull(record);
            Objects.requireNonNull(retry);
            if (!retry.questionId().equals(record.question().id()))
                throw new IllegalArgumentException("Tentativa de outra questão");
        }
    }

    public QuestionPage questions(UUID owner, QuestionFilter filter, QuestionPage.Request page) {
        return questions.questions(
                Objects.requireNonNull(owner), Objects.requireNonNull(filter), page.page(), page.size());
    }

    public Optional<QuestionRecord> question(UUID owner, UUID questionId) {
        return questions.question(Objects.requireNonNull(owner), Objects.requireNonNull(questionId));
    }

    /** Imagem só quando uma questão do dono a referencia. */
    public Optional<ImageContent> image(UUID owner, UUID questionId, String sha256) {
        return questions.image(
                Objects.requireNonNull(owner), Objects.requireNonNull(questionId), Objects.requireNonNull(sha256));
    }

    /**
     * Nova tentativa, idempotente por {@code (dono, operationId)}: a mesma operação devolve a tentativa original sem
     * gravar outra; o mesmo ID com outra questão ou letra é recusado. A corrida pelo mesmo ID (só a violação de
     * {@code ed_retry_owner_operation_key}) é relida uma vez numa nova transação, depois do rollback.
     */
    public RetryResult retry(UUID owner, UUID questionId, UUID operationId, Letter chosen) {
        Objects.requireNonNull(owner);
        Objects.requireNonNull(questionId);
        Objects.requireNonNull(operationId);
        Objects.requireNonNull(chosen);
        try {
            return retryOnce(owner, questionId, operationId, chosen);
        } catch (ExamQuestionStore.Collision collision) {
            return retryOnce(owner, questionId, operationId, chosen);
        }
    }

    private RetryResult retryOnce(UUID owner, UUID questionId, UUID operationId, Letter chosen) {
        return questions.retryTransaction(s -> {
            var record = s.question(owner, questionId)
                    .orElseThrow(() -> new ExamNotebookFailure(ExamNotebookFailure.Code.NOT_FOUND));
            var previous = s.byOperation(owner, operationId);
            if (previous.isPresent()) {
                if (!previous.get().replays(questionId, chosen))
                    throw new ExamNotebookFailure(ExamNotebookFailure.Code.OPERATION_CONFLICT);
                return new RetryResult(record, previous.get(), true);
            }
            Retry retry;
            try {
                retry = record.question()
                        .retry(
                                ids.get(),
                                owner,
                                operationId,
                                chosen,
                                clock.instant().truncatedTo(ChronoUnit.MICROS));
            } catch (ExamQuestion.RetryRefused refused) {
                throw new ExamNotebookFailure(
                        switch (refused.reason()) {
                            case VOIDED_BY_BOARD -> ExamNotebookFailure.Code.QUESTION_VOIDED;
                            case LETTER_NOT_IN_ALTERNATIVES -> ExamNotebookFailure.Code.INVALID_ANSWER;
                        });
            }
            s.add(retry);
            return new RetryResult(record.withRetry(retry), retry, false);
        });
    }

    /** Diagnóstico de todas as provas da conta, com a situação atual do caderno. Sem provas, tudo zerado. */
    public ExamDiagnosis overview(UUID owner) {
        return exams.allEvidence(Objects.requireNonNull(owner)).diagnosis();
    }
}
