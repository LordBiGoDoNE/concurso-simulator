package br.com.concursosimulator.examdiagnosis.domain;

import java.util.Optional;

/** Gabarito de uma questão: uma letra ou anulada pela banca. */
public record AnswerKey(Letter letter) {
    private static final AnswerKey VOIDED = new AnswerKey(null);

    public static AnswerKey of(Letter letter) {
        if (letter == null) throw new IllegalArgumentException("Gabarito sem letra");
        return new AnswerKey(letter);
    }

    public static AnswerKey voided() {
        return VOIDED;
    }

    public boolean isVoided() {
        return letter == null;
    }

    public Optional<Letter> correctLetter() {
        return Optional.ofNullable(letter);
    }
}
