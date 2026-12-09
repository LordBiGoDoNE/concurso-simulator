package br.com.concursosimulator.examdiagnosis.domain;

import java.util.Collection;

/** Situação da questão no caderno de erros, derivada do resultado e das novas tentativas (D5). */
public enum NotebookStatus {
    PENDING,
    RESOLVED,
    NOT_IN_NOTEBOOK;

    public static NotebookStatus of(QuestionOutcome outcome, Collection<Retry> retries) {
        if (!outcome.inNotebook()) return NOT_IN_NOTEBOOK;
        return retries.stream().anyMatch(Retry::correct) ? RESOLVED : PENDING;
    }

    /** Gabarito e resolução ficam ocultos enquanto pendente. */
    public boolean revealsAnswer() {
        return this != PENDING;
    }
}
