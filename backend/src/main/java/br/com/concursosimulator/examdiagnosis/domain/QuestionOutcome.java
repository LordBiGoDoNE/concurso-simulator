package br.com.concursosimulator.examdiagnosis.domain;

import java.util.Objects;

/** Resultado de uma questão da prova, sempre calculado (D5). */
public enum QuestionOutcome {
    CORRECT,
    WRONG,
    BLANK,
    ANNULLED_MULTIPLE_MARK,
    VOIDED_BY_BOARD;

    public static QuestionOutcome of(AnswerKey key, MarkedAnswer marked) {
        Objects.requireNonNull(key);
        Objects.requireNonNull(marked);
        if (key.isVoided()) return VOIDED_BY_BOARD;
        if (marked.isBlank()) return BLANK;
        if (marked.isMultiple()) return ANNULLED_MULTIPLE_MARK;
        return marked.letters().getFirst().equals(key.letter()) ? CORRECT : WRONG;
    }

    /** Entra no caderno de erros. */
    public boolean inNotebook() {
        return this == WRONG || this == BLANK || this == ANNULLED_MULTIPLE_MARK;
    }

    /** Entra no denominador da porcentagem. */
    public boolean counted() {
        return this != VOIDED_BY_BOARD;
    }
}
