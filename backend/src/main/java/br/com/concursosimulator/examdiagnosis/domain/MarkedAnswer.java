package br.com.concursosimulator.examdiagnosis.domain;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;

/** Marcações da pessoa na folha: nenhuma (branco), uma ou várias (dupla marcação). */
public record MarkedAnswer(List<Letter> letters) {
    public MarkedAnswer {
        letters = List.copyOf(Objects.requireNonNull(letters));
        if (new HashSet<>(letters).size() != letters.size()) throw new IllegalArgumentException("Marcação repetida");
    }

    public static MarkedAnswer blank() {
        return new MarkedAnswer(List.of());
    }

    public boolean isBlank() {
        return letters.isEmpty();
    }

    public boolean isMultiple() {
        return letters.size() > 1;
    }
}
