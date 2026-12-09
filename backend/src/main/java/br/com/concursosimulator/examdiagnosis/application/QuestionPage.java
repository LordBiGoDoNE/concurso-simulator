package br.com.concursosimulator.examdiagnosis.application;

import java.util.List;

/** Página de questões ordenadas pela prova mais recente e pelo número. */
public record QuestionPage(List<QuestionRecord> items, int page, int size, long total) {
    public static final int MAX_SIZE = 50;

    public QuestionPage {
        items = List.copyOf(items);
        if (page < 0 || size < 1 || size > MAX_SIZE || total < 0) throw new IllegalArgumentException("Página inválida");
    }
}
