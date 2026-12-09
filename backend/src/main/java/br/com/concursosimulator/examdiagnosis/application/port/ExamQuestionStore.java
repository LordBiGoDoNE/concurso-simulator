package br.com.concursosimulator.examdiagnosis.application.port;

import br.com.concursosimulator.examdiagnosis.application.ImageContent;
import br.com.concursosimulator.examdiagnosis.application.QuestionFilter;
import br.com.concursosimulator.examdiagnosis.application.QuestionPage;
import br.com.concursosimulator.examdiagnosis.application.QuestionRecord;
import br.com.concursosimulator.examdiagnosis.domain.Retry;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

/** Questões de provas da conta, imagens e novas tentativas. Toda leitura é filtrada pelo dono. */
public interface ExamQuestionStore {
    QuestionPage questions(UUID owner, QuestionFilter filter, int page, int size);

    Optional<QuestionRecord> question(UUID owner, UUID questionId);

    /** Imagem somente se a questão do dono a referencia. */
    Optional<ImageContent> image(UUID owner, UUID questionId, String sha256);

    <T> T retryTransaction(Function<RetrySession, T> operation);

    interface RetrySession {
        Optional<QuestionRecord> question(UUID owner, UUID questionId);

        Optional<Retry> byOperation(UUID owner, UUID operationId);

        void add(Retry retry);
    }

    /** Corrida na nova tentativa: violação de {@code ed_retry_owner_operation_key}. */
    final class Collision extends RuntimeException {
        public Collision(Throwable cause) {
            super("Colisão de tentativa", cause);
        }
    }
}
