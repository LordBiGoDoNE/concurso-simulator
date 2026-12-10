package br.com.concursosimulator.examdiagnosis.domain;

import java.util.Objects;

/**
 * Texto transcrito da prova: texto puro e não vazio, sem imagens (a figura aparece na foto da página, D3). O construtor
 * canônico aplica as regras de texto de D3 (sem controles exceto quebra de linha e tabulação, sem UTF-16 malformado,
 * não vazio) e o teto geral {@link #STATEMENT_MAX}; o máximo por papel é conferido por quem usa o texto
 * ({@link Alternative}, {@link ExamQuestion}).
 */
public record ExamText(String text) {
    public static final int STATEMENT_MAX = 20_000, ALTERNATIVE_MAX = 10_000;

    public ExamText {
        TextRules.required(Objects.requireNonNull(text), STATEMENT_MAX, "Texto");
    }

    /** Recusa o texto quando passa do máximo do papel em que é usado. */
    ExamText requireAtMost(int maximum, String field) {
        if (text.length() > maximum) throw new IllegalArgumentException(field + " inválido");
        return this;
    }

    public static ExamText of(String text, int maximum, String field) {
        return new ExamText(TextRules.required(text, maximum, field));
    }
}
