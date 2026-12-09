package br.com.concursosimulator.examdiagnosis.domain;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** Nova tentativa numa questão de prova. Só inserção; criada por {@link ExamQuestion#retry}. */
public record Retry(
        UUID id, UUID owner, UUID questionId, UUID operationId, Letter chosen, boolean correct, Instant answeredAt) {
    public Retry {
        Objects.requireNonNull(id);
        Objects.requireNonNull(owner);
        Objects.requireNonNull(questionId);
        Objects.requireNonNull(operationId);
        Objects.requireNonNull(chosen);
        Objects.requireNonNull(answeredAt);
    }

    /** Mesma operação repetida: mesma questão e mesma letra. Outra combinação com o mesmo ID é conflito. */
    public boolean replays(UUID questionId, Letter chosen) {
        return this.questionId.equals(questionId) && this.chosen.equals(chosen);
    }
}
