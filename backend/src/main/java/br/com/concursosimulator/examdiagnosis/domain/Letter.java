package br.com.concursosimulator.examdiagnosis.domain;

/** Letra de alternativa: uma única maiúscula A–Z. */
public record Letter(char value) implements Comparable<Letter> {
    public Letter {
        if (value < 'A' || value > 'Z') throw new IllegalArgumentException("Letra inválida");
    }

    public static Letter of(String value) {
        if (value == null || value.length() != 1) throw new IllegalArgumentException("Letra inválida");
        return new Letter(value.charAt(0));
    }

    @Override
    public int compareTo(Letter other) {
        return Character.compare(value, other.value);
    }

    @Override
    public String toString() {
        return String.valueOf(value);
    }
}
