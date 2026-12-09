package br.com.concursosimulator.examdiagnosis.domain;

import java.util.Objects;

/** Alternativa da questão, identificada pela letra impressa na prova. */
public record Alternative(Letter letter, ExamText content) {
    public Alternative {
        Objects.requireNonNull(letter);
        Objects.requireNonNull(content).requireAtMost(ExamText.ALTERNATIVE_MAX, "Alternativa");
    }
}
